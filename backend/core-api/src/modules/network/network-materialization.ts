import type { Pool } from 'pg';
import { DomainError } from '../../domain-error.js';
import { addCivilDays, getDayVariant, getLisbonCivilDate, resolvePassageTime } from './network-calendar.js';
import {
  findPersistedPlan, findPublishedSchedule, insertInitialPlan, lockNetworkSchedule, withMaterializationTransaction,
} from './network-materialization.repository.js';

type Passage = {
  position: number;
  stopId: string;
  plannedAt: string;
  passageLocalDate: string;
};

export type NetworkPlan = {
  id: string | null;
  tripId: string | null;
  materialized: boolean;
  scheduleId: string;
  serviceDate: string;
  lineId: string;
  direction: 'P-S' | 'S-P';
  finalDestination: string;
  departureAt: string;
  stopTimes: Passage[];
};

function makePlan(
  id: string | null,
  { scheduleId, serviceDate, lineId, direction, finalDestination }:
    Pick<NetworkPlan, 'scheduleId' | 'serviceDate' | 'lineId' | 'direction' | 'finalDestination'>,
  stopTimes: Passage[],
): NetworkPlan {
  const first = stopTimes[0];
  if (!first) throw new Error('Network plan has no passages');
  return {
    id, tripId: id, materialized: id !== null, scheduleId, serviceDate, lineId,
    direction, finalDestination, departureAt: first.plannedAt, stopTimes,
  };
}

function fromPersisted(row: Awaited<ReturnType<typeof findPersistedPlan>> | undefined): NetworkPlan | null {
  if (!row) return null;
  if (!row.tripVersionId) throw new Error('Network occurrence has no current revision');
  return makePlan(row.id, row, row.stopTimes.map(({ position, stopId, plannedAt }) => {
    const instant = new Date(plannedAt);
    return {
      position, stopId, plannedAt: instant.toISOString().replace('.000Z', 'Z'),
      passageLocalDate: getLisbonCivilDate(instant),
    };
  }));
}

function predict(
  schedule: NonNullable<Awaited<ReturnType<typeof findPublishedSchedule>>>,
  serviceDate: string,
): NetworkPlan {
  const stopTimes = schedule.stopTimes.map(({ position, stopId, localTime, dayOffset }) => ({
    position, stopId, ...resolvePassageTime(serviceDate, localTime, dayOffset),
  }));
  return makePlan(null, { ...schedule, serviceDate }, stopTimes);
}

export function createNetworkMaterialization({ pool, now }: { pool: Pool; now: () => Date }) {
  async function resolvePlan(
    scheduleId: string, serviceDate: string, includes: (plan: NetworkPlan) => boolean = () => true,
  ): Promise<NetworkPlan | null> {
    const today = getLisbonCivilDate(now());
    const key = { scheduleId, serviceDate };
    const existing = fromPersisted(await findPersistedPlan(pool, key));
    if (existing) return includes(existing) ? existing : null;

    const variant = getDayVariant(serviceDate);
    async function readApplicablePlan(db: Parameters<typeof findPublishedSchedule>[0]) {
      const schedule = await findPublishedSchedule(db, key, variant);
      if (!schedule) return null;
      const plan = predict(schedule, serviceDate);
      return includes(plan) ? { schedule, plan } : null;
    }

    if (serviceDate < addCivilDays(today, -1) || serviceDate > addCivilDays(today, 30)) {
      return (await readApplicablePlan(pool))?.plan ?? null;
    }

    return withMaterializationTransaction(pool, async (tx) => {
      await lockNetworkSchedule(tx, scheduleId);
      // A new statement takes its snapshot after any preceding writer has committed.
      const committed = fromPersisted(await findPersistedPlan(tx, key));
      if (committed) return includes(committed) ? committed : null;

      const applicable = await readApplicablePlan(tx);
      if (!applicable) return null;
      const { schedule, plan } = applicable;
      const tripId = await insertInitialPlan(tx, schedule, serviceDate, plan.stopTimes);
      if (tripId) return makePlan(tripId, plan, plan.stopTimes);

      const winner = fromPersisted(await findPersistedPlan(tx, key));
      if (!winner) throw new Error('Conflicting network occurrence could not be read');
      return includes(winner) ? winner : null;
    });
  }

  return {
    resolvePlan,
    async readPersistedPlan(tripId: string): Promise<NetworkPlan | null> {
      return fromPersisted(await findPersistedPlan(pool, { tripId }));
    },
    async requireConcreteOccurrence(scheduleId: string, serviceDate: string): Promise<string> {
      const plan = await resolvePlan(scheduleId, serviceDate);
      if (!plan) throw new DomainError('schedule-occurrence-not-found', 'No plan applies to the schedule and service date');
      if (!plan.tripId) throw new DomainError('materialization-window-exceeded', 'The service date is outside the materialization window');
      return plan.tripId;
    },
  };
}
