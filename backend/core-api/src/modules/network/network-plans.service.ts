import type { Pool } from 'pg';
import { validate as validateUuid } from 'uuid';
import type { Tx } from '../../infra/db.js';
import { disruptionsService } from '../disruptions/disruptions.service.js';
import { getCivilDayBounds } from './network-calendar.js';
import { createNetworkMaterialization, type NetworkPlan } from './network-materialization.js';
import { hasTripRow, listLinePlanKeys, listStopPlanKeys } from './network-plans.repository.js';
import { networkReader } from './network.reader.js';

/** Checks whether a concrete trip exists inside the caller's transaction without managing COMMIT/ROLLBACK. */
export async function tripExists(tx: Tx, tripId: string): Promise<boolean> {
  if (!validateUuid(tripId)) return false;
  return hasTripRow(tx, tripId);
}
export function createNetworkPlansService(pool: Pool, now: () => Date) {
  async function resolveCollection(
    keys: Awaited<ReturnType<typeof listLinePlanKeys>>, includes?: (plan: NetworkPlan) => boolean,
  ) {
    const requestedAt = now();
    const materialization = createNetworkMaterialization({ pool, now: () => requestedAt });
    const plans: NetworkPlan[] = [];
    // Bound concurrent resolution even for full operational timetables.
    const batchSize = 8;
    for (let offset = 0; offset < keys.length; offset += batchSize) {
      const results = await Promise.all(keys.slice(offset, offset + batchSize).map(({ scheduleId, serviceDate }) =>
        materialization.resolvePlan(scheduleId, serviceDate, includes)));
      plans.push(...results.filter((plan) => plan !== null));
    }
    return plans;
  }

  const materialization = createNetworkMaterialization({ pool, now });

  async function withEffectiveView(plan: NetworkPlan | null) {
    if (!plan) return null;

    const { scheduleId, tripId, lineId, serviceDate, departureAt, stopTimes } = plan;
    const views = await disruptionsService.effectiveFor(pool, [{
      scheduleId, tripId, lineId, serviceDate, departureAt,
      stopIds: stopTimes.map(({ stopId }) => stopId),
    }]);
    const effectiveView = views.get(`${scheduleId}|${serviceDate}`);
    if (!effectiveView) throw new Error('Missing effective view for an applicable network plan');
    if (effectiveView.status !== 'delayed') return { ...plan, effectiveView };

    const { delayMinutes } = effectiveView;
    if (delayMinutes === null) throw new Error('Delayed effective view has no delay');
    return {
      ...plan,
      effectiveView,
      stopTimes: stopTimes.map((passage) => ({
        ...passage,
        expectedAt: new Date(Date.parse(passage.plannedAt) + delayMinutes * 60_000).toISOString().replace('.000Z', 'Z'),
      })),
    };
  }

  return {
    async listLineTrips(lineId: string, serviceDate: string) {
      if ((await networkReader.findLines(pool, [lineId])).length === 0) return null;
      const plans = await resolveCollection(await listLinePlanKeys(pool, lineId, serviceDate));
      return plans.sort((a, b) => a.departureAt.localeCompare(b.departureAt) || a.scheduleId.localeCompare(b.scheduleId));
    },

    async listStopPassages(stopId: string, civilDate: string) {
      if ((await networkReader.findStops(pool, [stopId])).length === 0) return null;
      const { startInclusive, endExclusive } = getCivilDayBounds(civilDate);
      const isRequestedPassage = (passage: NetworkPlan['stopTimes'][number]) =>
        passage.stopId === stopId && passage.plannedAt >= startInclusive && passage.plannedAt < endExclusive;
      const keys = await listStopPlanKeys(pool, stopId, civilDate, startInclusive, endExclusive);
      const plans = await resolveCollection(keys, (plan) => plan.stopTimes.some(isRequestedPassage));
      const passages = plans.flatMap(({ id, tripId, scheduleId, lineId, serviceDate, departureAt, materialized, stopTimes }) =>
        stopTimes.filter(isRequestedPassage).map((passage) => ({
          id, tripId, scheduleId, lineId, serviceDate, departureAt, materialized, ...passage,
        })));
      return passages.sort((a, b) => a.plannedAt.localeCompare(b.plannedAt)
        || a.scheduleId.localeCompare(b.scheduleId) || a.serviceDate.localeCompare(b.serviceDate) || a.position - b.position);
    },

    async getTrip(tripId: string) {
      return withEffectiveView(await materialization.readPersistedPlan(tripId));
    },

    async getScheduleOccurrence(scheduleId: string, serviceDate: string) {
      return withEffectiveView(await materialization.resolvePlan(scheduleId, serviceDate));
    },
  };
}
