// Expansion of the targets for the event's `affected` (design §5.2, DD-06, DD-13; contract
// backend/contracts/events/README.md, "Expansão dos alvos"). Computed in the operation's
// transaction with the plan in force; never stored.
import type { Db, NetworkReader } from './network.js';

export interface Affected {
  lineIds: string[];
  stopIds: string[];
  tripIds: string[];
}

export interface ExpansionInput {
  type: 'delay' | 'cancellation' | 'diversion' | 'closure';
  lineIds: readonly string[];
  stopIds: readonly string[];
  tripIds: readonly string[];
  notServedStopIds: readonly string[];
  startsAt: Date;
  endsAt: Date | null;
  endedAt: Date | null;
}

const EIGHT_DAYS = 8 * 86_400_000;

export async function computeAffected(network: NetworkReader, db: Db, d: ExpansionInput): Promise<Affected> {
  const ends = [d.endsAt, d.endedAt].filter((e): e is Date => e !== null);
  const end = ends.length ? new Date(Math.min(...ends.map((e) => e.getTime()))) : null; // effective interval (FD-04)
  // Every day type appears in an open interval or one of 8 days or more (DD-06).
  const enumerable = end !== null && end.getTime() - d.startsAt.getTime() < EIGHT_DAYS;

  /** Routes of each schedule with at least one applicable plan in the interval (DD-13). */
  async function routesOf(scheduleIds: readonly string[]): Promise<Map<string, string[][]>> {
    const routes = new Map<string, string[][]>();
    if (scheduleIds.length === 0) return routes;
    const found = enumerable
      ? end! > d.startsAt
        ? await network.occurrences(db, scheduleIds, d.startsAt, end!)
        : []
      : await network.routesInInterval(db, scheduleIds, d.startsAt, end);
    for (const { scheduleId, stopIds } of found) routes.set(scheduleId, [...(routes.get(scheduleId) ?? []), stopIds]);
    return routes;
  }

  const lineIds = new Set<string>();
  const stopIds = new Set<string>();
  const tripIds = new Set<string>();
  const notServed = new Set(d.notServedStopIds);
  const servesNotServed = (routes: string[][]) => routes.some((route) => route.some((stop) => notServed.has(stop)));

  for (const lineId of d.lineIds) {
    lineIds.add(lineId);
    for (const [scheduleId, routes] of await routesOf(await network.tripsOfLine(db, lineId))) {
      if (d.type !== 'diversion' || servesNotServed(routes)) tripIds.add(scheduleId); // R-05
    }
    if (d.type !== 'diversion') (await network.lineStopIds(db, lineId)).forEach((s) => stopIds.add(s));
  }

  if (d.tripIds.length > 0) {
    for (const trip of await network.findTrips(db, d.tripIds)) {
      lineIds.add(trip.lineId);
      tripIds.add(trip.id);
    }
    if (d.type !== 'diversion') {
      for (const { stopIds: route } of await network.routesInInterval(db, d.tripIds, d.startsAt, end)) route.forEach((s) => stopIds.add(s));
    }
  }

  if (d.type === 'diversion') notServed.forEach((s) => stopIds.add(s));

  for (const stopId of d.stopIds) {
    stopIds.add(stopId);
    const candidates = await network.tripsServingStop(db, stopId);
    const routes = await routesOf(candidates.map((c) => c.scheduleId));
    for (const { scheduleId, lineId } of candidates) {
      if (routes.get(scheduleId)?.some((route) => route.includes(stopId))) {
        tripIds.add(scheduleId);
        lineIds.add(lineId);
      }
    }
  }

  return { lineIds: [...lineIds], stopIds: [...stopIds], tripIds: [...tripIds] };
}
