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
  /** Every disruption that affects the occurrence, ordered by `startsAt`. */
  applied: AppliedDisruption[];
}

// Red stub (TASK-DIS-08 step 1): signatures only, deliberately wrong results.
export function computeDisruptionStatus(disruption: DisruptionInterval, now: Date): DisruptionStatus {
  void disruption;
  void now;
  return 'active';
}

export function isWithinEffectiveInterval(disruption: DisruptionInterval, instant: string): boolean {
  void disruption;
  void instant;
  return false;
}

export function computeEffectiveView(
  occurrence: TripOccurrence,
  disruptions: readonly DisruptionForView[],
): EffectiveView {
  void occurrence;
  void disruptions;
  return { status: 'scheduled', delayMinutes: null, notServedStopIds: [], applied: [] };
}
