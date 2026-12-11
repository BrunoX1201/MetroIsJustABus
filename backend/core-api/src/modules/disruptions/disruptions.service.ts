// Service of `disruptions` (TASK-DIS-09..11). Stub for the red tests of TASK-DIS-06.
import type { EffectiveView, TripOccurrence } from './effective-view.js';
import type { Db } from './network.js';

/** Effective view of each occurrence, keyed `${scheduleId}|${serviceDate}` (design §4.3, FD-09). */
export async function effectiveFor(_db: Db, plans: readonly TripOccurrence[]): Promise<Map<string, EffectiveView>> {
  return new Map(
    plans.map((plan) => [`${plan.scheduleId}|${plan.serviceDate}`, { status: 'scheduled', delayMinutes: null, notServedStopIds: [], applied: [] }]),
  );
}

/** What other modules (network-consultation) call; they never touch the disruptions repository. */
export const disruptionsService = { effectiveFor };
