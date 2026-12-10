// Effective view of a trip occurrence under disruptions (TASK-DIS-08).
// Pure functions: no database, network or clock access. Callers pass plain data.
// Spec: .ai/sdd/specs/disruptions/ (FD-02, FD-03, FD-04, FD-06; design §4.3, §5.4, DD-04, DD-05, DD-13).

export type DisruptionType = 'delay' | 'cancellation' | 'diversion' | 'closure';

/** Disruption status for an instant `now` (FD-06). Computed, never stored. */
export type DisruptionStatus = 'scheduled' | 'active' | 'expired' | 'ended';

/** Effective status of a trip occurrence (FD-03), in increasing precedence. */
export type EffectiveStatus = 'scheduled' | 'delayed' | 'diverted' | 'cancelled';

/** Instants are UTC ISO 8601 strings with `Z`; IDs are UUID strings. */
export interface DisruptionInterval {
  startsAt: string;
  /** Planned end; null = until ended manually (FD-04). */
  endsAt: string | null;
  /** Set only by the manual "end" operation (FD-06). */
  endedAt: string | null;
}

export interface DisruptionTargets {
  lineIds: readonly string[];
  stopIds: readonly string[];
  /** Recurring schedule UUIDs (`scheduleId`), not concrete `trips.id` (FD-02, R-17). */
  tripIds: readonly string[];
}

interface DisruptionBase extends DisruptionInterval {
  id: string;
  version: number;
  targets: DisruptionTargets;
}

export type DisruptionForView =
  | (DisruptionBase & { type: 'delay'; effect: { delayMinutes: number } })
  | (DisruptionBase & { type: 'cancellation'; effect: Record<string, never> })
  | (DisruptionBase & { type: 'diversion'; effect: { notServedStopIds: readonly string[] } })
  | (DisruptionBase & { type: 'closure'; effect: Record<string, never> });

/**
 * A trip occurrence (recurring schedule + service date), as passed to `effectiveFor()` (design §4.3).
 * `stopIds` is the route of the plan applicable to this occurrence (DD-13).
 */
export interface TripOccurrence {
  scheduleId: string;
  /** `trips.id` when the plan is materialized, null for a forecast. Not used in the computation. */
  tripId: string | null;
  lineId: string;
  /** Service date, `YYYY-MM-DD`. */
  serviceDate: string;
  /** UTC instant of the departure from the first stop. */
  departureAt: string;
  stopIds: readonly string[];
}

export interface AppliedDisruption {
  id: string;
  type: DisruptionType;
  version: number;
}

export interface EffectiveView {
  status: EffectiveStatus;
  /** Largest delay, only when `status` is `delayed`; otherwise null. */
  delayMinutes: number | null;
  /** Union of diversion and closure stops served by the trip, only when `status` is `diverted`. */
  notServedStopIds: string[];
  /** Every disruption that affects the occurrence, ordered by `startsAt`, then `id`. */
  applied: AppliedDisruption[];
}

function toMillis(instant: string, field: string): number {
  const ms = Date.parse(instant);
  if (Number.isNaN(ms)) throw new RangeError(`Invalid instant in ${field}: ${instant}`);
  return ms;
}

/**
 * FD-06: `ended` if `endedAt` is set; else `expired` if `endsAt <= now`;
 * else `scheduled` if `startsAt > now`; else `active`.
 */
export function computeDisruptionStatus(disruption: DisruptionInterval, now: Date): DisruptionStatus {
  if (disruption.endedAt !== null) return 'ended';
  const nowMs = now.getTime();
  if (disruption.endsAt !== null && toMillis(disruption.endsAt, 'endsAt') <= nowMs) return 'expired';
  if (toMillis(disruption.startsAt, 'startsAt') > nowMs) return 'scheduled';
  return 'active';
}

/** FD-04: effective interval `[startsAt, min(endsAt, endedAt))`; missing ends count as infinity. */
export function isWithinEffectiveInterval(disruption: DisruptionInterval, instant: string): boolean {
  const t = toMillis(instant, 'instant');
  if (t < toMillis(disruption.startsAt, 'startsAt')) return false;
  if (disruption.endsAt !== null && t >= toMillis(disruption.endsAt, 'endsAt')) return false;
  if (disruption.endedAt !== null && t >= toMillis(disruption.endedAt, 'endedAt')) return false;
  return true;
}

/** FD-02: does the disruption affect this occurrence (targets, route and departure)? */
function affects(d: DisruptionForView, occurrence: TripOccurrence, served: ReadonlySet<string>): boolean {
  if (!isWithinEffectiveInterval(d, occurrence.departureAt)) return false;
  switch (d.type) {
    case 'closure':
      return d.targets.stopIds.some((stopId) => served.has(stopId));
    case 'diversion':
      return targetsScheduleOrLine(d, occurrence) && d.effect.notServedStopIds.some((stopId) => served.has(stopId));
    case 'delay':
    case 'cancellation':
      return targetsScheduleOrLine(d, occurrence);
  }
}

function targetsScheduleOrLine(d: DisruptionForView, occurrence: TripOccurrence): boolean {
  return d.targets.tripIds.includes(occurrence.scheduleId) || d.targets.lineIds.includes(occurrence.lineId);
}

/**
 * Effective view of one occurrence (FD-03, design §5.4): the highest-precedence status among the
 * disruptions that affect it (`cancelled` > `diverted` > `delayed` > `scheduled`; closure counts as
 * `diverted`), the largest delay when `delayed`, and the not served stops (diversions and closures,
 * limited to the stops the occurrence serves) when `diverted`. The original plan is not changed.
 */
export function computeEffectiveView(
  occurrence: TripOccurrence,
  disruptions: readonly DisruptionForView[],
): EffectiveView {
  const served = new Set(occurrence.stopIds);
  const affecting = disruptions
    .filter((d) => affects(d, occurrence, served))
    // Equal startsAt: by id (UUID v7, roughly registration order), so the result never depends on the query order.
    .sort(
      (a, b) =>
        toMillis(a.startsAt, 'startsAt') - toMillis(b.startsAt, 'startsAt') || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );

  const applied = affecting.map(({ id, type, version }) => ({ id, type, version }));

  if (affecting.some((d) => d.type === 'cancellation')) {
    return { status: 'cancelled', delayMinutes: null, notServedStopIds: [], applied };
  }

  const notServed = new Set<string>();
  for (const d of affecting) {
    if (d.type === 'diversion') d.effect.notServedStopIds.forEach((stopId) => notServed.add(stopId));
    if (d.type === 'closure') d.targets.stopIds.forEach((stopId) => notServed.add(stopId));
  }
  if (affecting.some((d) => d.type === 'diversion' || d.type === 'closure')) {
    // Limited to the stops the occurrence serves, listed in route order (FD-03, R-05).
    const notServedStopIds = [...served].filter((stopId) => notServed.has(stopId));
    return { status: 'diverted', delayMinutes: null, notServedStopIds, applied };
  }

  const delays = affecting.flatMap((d) => (d.type === 'delay' ? [d.effect.delayMinutes] : []));
  if (delays.length > 0) {
    return { status: 'delayed', delayMinutes: Math.max(...delays), notServedStopIds: [], applied };
  }

  return { status: 'scheduled', delayMinutes: null, notServedStopIds: [], applied };
}
