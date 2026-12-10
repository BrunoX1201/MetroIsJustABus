import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  computeDisruptionStatus,
  computeEffectiveView,
  isWithinEffectiveInterval,
  type DisruptionForView,
  type DisruptionTargets,
  type TripOccurrence,
} from './effective-view.js';

// Fixtures follow the common data of requirements.md §7 (names L1, S_in, T1, ...).
// IDs are fixed, illustrative UUIDs (not the network seed).
const L1 = '01938a52-0000-7000-8000-0000000000a1';
const L2 = '01938a52-0000-7000-8000-0000000000a2';
const S_FIRST = '01938a52-0000-7000-8000-0000000000b0'; // first stop of the L1 routes used here
const S_IN = '01938a52-0000-7000-8000-0000000000b1';
const S_IN2 = '01938a52-0000-7000-8000-0000000000b2';
const S_LAST = '01938a52-0000-7000-8000-0000000000b3';
const S_OTHER = '01938a52-0000-7000-8000-0000000000b4'; // served by T3's short route only
const T1 = '01938a52-0000-7000-8000-0000000000c1';
const T2 = '01938a52-0000-7000-8000-0000000000c2';
const T3 = '01938a52-0000-7000-8000-0000000000c3';
const T_L2 = '01938a52-0000-7000-8000-0000000000c4';

// D = 2026-12-14 (Monday), D2 = 2026-12-15 (Tuesday).
const D = '2026-12-14';
const D2 = '2026-12-15';
const DEP_T1_D = '2026-12-14T08:00:00Z';
const DEP_T2_D = '2026-12-14T09:00:00Z';
const DEP_T3_D = '2026-12-14T08:30:00Z';
const DEP_T1_D2 = '2026-12-15T08:00:00Z';

function at(iso: string, offsetMinutes = 0): string {
  return new Date(Date.parse(iso) + offsetMinutes * 60_000).toISOString();
}

function occurrence(overrides: Partial<TripOccurrence> & Pick<TripOccurrence, 'scheduleId'>): TripOccurrence {
  return {
    tripId: null,
    lineId: L1,
    serviceDate: D,
    departureAt: DEP_T1_D,
    stopIds: [S_FIRST, S_IN, S_IN2, S_LAST],
    ...overrides,
  };
}

// T1 serves S_in and S_in2; T2 serves S_in but not S_in2; T3 (other route of L1) serves neither.
const t1D = occurrence({ scheduleId: T1, departureAt: DEP_T1_D, stopIds: [S_FIRST, S_IN, S_IN2, S_LAST] });
const t2D = occurrence({ scheduleId: T2, departureAt: DEP_T2_D, stopIds: [S_FIRST, S_IN, S_LAST] });
const t3D = occurrence({ scheduleId: T3, departureAt: DEP_T3_D, stopIds: [S_FIRST, S_OTHER] });

let sequence = 0;
function nextId(): string {
  sequence += 1;
  return `01938a52-0000-7000-8000-${sequence.toString(16).padStart(12, '0')}`;
}

type Common = {
  id?: string;
  version?: number;
  startsAt: string;
  endsAt?: string | null;
  endedAt?: string | null;
  targets: Partial<DisruptionTargets>;
};

function base(c: Common) {
  return {
    id: c.id ?? nextId(),
    version: c.version ?? 1,
    startsAt: c.startsAt,
    endsAt: c.endsAt ?? null,
    endedAt: c.endedAt ?? null,
    targets: { lineIds: [], stopIds: [], tripIds: [], ...c.targets },
  };
}

function delay(c: Common & { delayMinutes: number }): DisruptionForView {
  return { ...base(c), type: 'delay', effect: { delayMinutes: c.delayMinutes } };
}
function cancellation(c: Common): DisruptionForView {
  return { ...base(c), type: 'cancellation', effect: {} };
}
function diversion(c: Common & { notServedStopIds: string[] }): DisruptionForView {
  return { ...base(c), type: 'diversion', effect: { notServedStopIds: c.notServedStopIds } };
}
function closure(c: Common): DisruptionForView {
  return { ...base(c), type: 'closure', effect: {} };
}

function sorted(ids: readonly string[]): string[] {
  return [...ids].sort();
}

describe('computeEffectiveView', () => {
  test('should show the delay on the targeted trip when its departure is inside the interval (AC-13)', () => {
    const d = delay({ startsAt: at(DEP_T1_D, -60), endsAt: at(DEP_T1_D, 60), targets: { tripIds: [T1] }, delayMinutes: 10 });
    const view = computeEffectiveView(t1D, [d]);
    assert.deepEqual(view, {
      status: 'delayed',
      delayMinutes: 10,
      notServedStopIds: [],
      applied: [{ id: d.id, type: 'delay', version: 1 }],
    });
  });

  test('should be scheduled when the occurrence departs on another day outside the interval (AC-13)', () => {
    const d = delay({ startsAt: at(DEP_T1_D, -60), endsAt: at(DEP_T1_D, 60), targets: { tripIds: [T1] }, delayMinutes: 10 });
    const view = computeEffectiveView(occurrence({ scheduleId: T1, serviceDate: D2, departureAt: DEP_T1_D2 }), [d]);
    assert.deepEqual(view, { status: 'scheduled', delayMinutes: null, notServedStopIds: [], applied: [] });
  });

  test('should keep the largest delay when two delays overlap (AC-14)', () => {
    const d5 = delay({ startsAt: at(DEP_T1_D, -60), targets: { tripIds: [T1] }, delayMinutes: 5 });
    const d15 = delay({ startsAt: at(DEP_T1_D, -30), targets: { tripIds: [T1] }, delayMinutes: 15 });
    const view = computeEffectiveView(t1D, [d15, d5]);
    assert.equal(view.status, 'delayed');
    assert.equal(view.delayMinutes, 15);
    assert.deepEqual(view.applied.map((a) => a.id), [d5.id, d15.id], 'applied ordered by startsAt');
  });

  test('should order applied disruptions with the same startsAt by id (design §4.3)', () => {
    const first = delay({ startsAt: at(DEP_T1_D, -60), targets: { tripIds: [T1] }, delayMinutes: 5 });
    const second = delay({ startsAt: at(DEP_T1_D, -60), targets: { tripIds: [T1] }, delayMinutes: 10 });
    const view = computeEffectiveView(t1D, [second, first]);
    assert.deepEqual(view.applied.map((a) => a.id), [first.id, second.id]);
  });

  test('should be cancelled without delay when a cancellation and a line delay cover the departure (AC-15)', () => {
    const lineDelay = delay({ startsAt: at(DEP_T1_D, -120), targets: { lineIds: [L1] }, delayMinutes: 10 });
    const cancel = cancellation({ startsAt: at(DEP_T1_D, -60), endsAt: at(DEP_T1_D, 30), targets: { tripIds: [T1] } });
    const view = computeEffectiveView(t1D, [cancel, lineDelay]);
    assert.deepEqual(view, {
      status: 'cancelled',
      delayMinutes: null,
      notServedStopIds: [],
      applied: [
        { id: lineDelay.id, type: 'delay', version: 1 },
        { id: cancel.id, type: 'cancellation', version: 1 },
      ],
    });
  });

  test('should keep another trip of the line delayed when only the line delay affects it (AC-15)', () => {
    const lineDelay = delay({ startsAt: at(DEP_T1_D, -120), targets: { lineIds: [L1] }, delayMinutes: 10 });
    const cancel = cancellation({ startsAt: at(DEP_T1_D, -60), endsAt: at(DEP_T1_D, 30), targets: { tripIds: [T1] } });
    const view = computeEffectiveView(t2D, [cancel, lineDelay]);
    assert.deepEqual(view, {
      status: 'delayed',
      delayMinutes: 10,
      notServedStopIds: [],
      applied: [{ id: lineDelay.id, type: 'delay', version: 1 }],
    });
  });

  test('should list the union of diversion and closure stops when both affect the trip (AC-16)', () => {
    const div = diversion({ startsAt: at(DEP_T1_D, -60), targets: { lineIds: [L1] }, notServedStopIds: [S_IN] });
    const close = closure({ startsAt: at(DEP_T1_D, -30), targets: { stopIds: [S_IN2] } });
    const view = computeEffectiveView(t1D, [div, close]);
    assert.equal(view.status, 'diverted');
    assert.equal(view.delayMinutes, null);
    assert.deepEqual(sorted(view.notServedStopIds), sorted([S_IN, S_IN2]));
    assert.deepEqual(view.applied.map((a) => a.type), ['diversion', 'closure']);
  });

  test('should limit not served stops to the stops the trip serves when a closure targets a stop off its route (AC-16, FD-03)', () => {
    const div = diversion({ startsAt: at(DEP_T1_D, -60), targets: { lineIds: [L1] }, notServedStopIds: [S_IN, S_IN2] });
    const close = closure({ startsAt: at(DEP_T1_D, -30), targets: { stopIds: [S_IN2] } });
    // T2 serves S_in but not S_in2: the closure does not affect it and S_in2 is not listed.
    const view = computeEffectiveView(t2D, [div, close]);
    assert.equal(view.status, 'diverted');
    assert.deepEqual(view.notServedStopIds, [S_IN]);
    assert.deepEqual(view.applied.map((a) => a.id), [div.id]);
  });

  test('should hide the delay minutes when a diversion takes precedence over a delay (FD-03)', () => {
    const d = delay({ startsAt: at(DEP_T1_D, -60), targets: { tripIds: [T1] }, delayMinutes: 10 });
    const div = diversion({ startsAt: at(DEP_T1_D, -30), targets: { tripIds: [T1] }, notServedStopIds: [S_IN] });
    const view = computeEffectiveView(t1D, [d, div]);
    assert.equal(view.status, 'diverted');
    assert.equal(view.delayMinutes, null);
    assert.deepEqual(view.notServedStopIds, [S_IN]);
    assert.equal(view.applied.length, 2);
  });

  test('should hide not served stops when a cancellation takes precedence over a closure (FD-03)', () => {
    const close = closure({ startsAt: at(DEP_T1_D, -60), targets: { stopIds: [S_IN] } });
    const cancel = cancellation({ startsAt: at(DEP_T1_D, -30), targets: { lineIds: [L1] } });
    const view = computeEffectiveView(t1D, [close, cancel]);
    assert.equal(view.status, 'cancelled');
    assert.deepEqual(view.notServedStopIds, []);
    assert.equal(view.applied.length, 2);
  });

  test('should leave the trip that departs before a closure starts scheduled and divert the later one (AC-17)', () => {
    const close = closure({ startsAt: at(DEP_T1_D, 30), targets: { stopIds: [S_IN] } });
    assert.equal(computeEffectiveView(t1D, [close]).status, 'scheduled');
    const view2 = computeEffectiveView(t2D, [close]);
    assert.equal(view2.status, 'diverted');
    assert.deepEqual(view2.notServedStopIds, [S_IN]);
  });

  test('should affect a trip of another line that serves the closed stop (FD-02)', () => {
    const close = closure({ startsAt: at(DEP_T1_D, -60), targets: { stopIds: [S_IN] } });
    const tripOfL2 = occurrence({ scheduleId: T_L2, lineId: L2, stopIds: [S_OTHER, S_IN] });
    const view = computeEffectiveView(tripOfL2, [close]);
    assert.equal(view.status, 'diverted');
    assert.deepEqual(view.notServedStopIds, [S_IN]);
  });

  test('should use the planned end so the earlier trip is delayed and the later one scheduled (AC-18)', () => {
    const d = delay({ startsAt: at(DEP_T1_D, -60), endsAt: at(DEP_T1_D, 30), targets: { lineIds: [L1] }, delayMinutes: 10 });
    assert.equal(computeEffectiveView(t1D, [d]).status, 'delayed');
    assert.equal(computeEffectiveView(t2D, [d]).status, 'scheduled');
    // Extended to after dep(T2, D) (version 2): T2 becomes delayed.
    const extended = { ...d, version: 2, endsAt: at(DEP_T2_D, 60) };
    assert.deepEqual(computeEffectiveView(t2D, [extended]).applied, [{ id: d.id, type: 'delay', version: 2 }]);
    assert.equal(computeEffectiveView(t2D, [extended]).status, 'delayed');
  });

  test('should keep the effect on trips that departed before a manual end and drop it after (AC-19)', () => {
    const d = delay({ startsAt: at(DEP_T1_D, -60), endedAt: at(DEP_T1_D, 30), targets: { lineIds: [L1] }, delayMinutes: 10 });
    const view1 = computeEffectiveView(t1D, [d]);
    assert.equal(view1.status, 'delayed');
    assert.equal(view1.delayMinutes, 10);
    assert.equal(computeEffectiveView(t2D, [d]).status, 'scheduled');
  });

  test('should divert only the trips that serve a not served stop when a line is diverted (AC-34)', () => {
    const div = diversion({ startsAt: at(DEP_T1_D, -60), endsAt: at(DEP_T2_D, 60), targets: { lineIds: [L1] }, notServedStopIds: [S_IN] });
    const view1 = computeEffectiveView(t1D, [div]);
    assert.equal(view1.status, 'diverted');
    assert.deepEqual(view1.notServedStopIds, [S_IN]);
    assert.deepEqual(computeEffectiveView(t3D, [div]), {
      status: 'scheduled',
      delayMinutes: null,
      notServedStopIds: [],
      applied: [],
    });
  });

  test('should not divert a targeted trip that does not serve any not served stop (FD-02, R-05)', () => {
    const div = diversion({ startsAt: at(DEP_T3_D, -60), targets: { tripIds: [T3] }, notServedStopIds: [S_IN] });
    assert.equal(computeEffectiveView(t3D, [div]).status, 'scheduled');
  });

  test('should evaluate the diversion on the route applicable to each service date (AC-37, DD-13)', () => {
    // Version 2 of T1 from D2 has a route without S_in.
    const t1D2 = occurrence({ scheduleId: T1, serviceDate: D2, departureAt: DEP_T1_D2, stopIds: [S_FIRST, S_IN2, S_LAST] });
    const coversBoth = diversion({ startsAt: at(DEP_T1_D, -60), endsAt: at(DEP_T1_D2, 60), targets: { lineIds: [L1] }, notServedStopIds: [S_IN] });
    assert.equal(computeEffectiveView(t1D, [coversBoth]).status, 'diverted');
    assert.equal(computeEffectiveView(t1D2, [coversBoth]).status, 'scheduled');
    const coversD2Only = diversion({ startsAt: at(DEP_T1_D2, -60), endsAt: at(DEP_T1_D2, 60), targets: { lineIds: [L1] }, notServedStopIds: [S_IN] });
    assert.equal(computeEffectiveView(t1D2, [coversD2Only]).status, 'scheduled');
  });

  test('should ignore disruptions on other lines, schedules or stops (FD-02)', () => {
    const otherLine = delay({ startsAt: at(DEP_T1_D, -60), targets: { lineIds: [L2] }, delayMinutes: 10 });
    const otherTrip = cancellation({ startsAt: at(DEP_T1_D, -60), targets: { tripIds: [T2] } });
    const otherStop = closure({ startsAt: at(DEP_T1_D, -60), targets: { stopIds: [S_OTHER] } });
    assert.deepEqual(computeEffectiveView(t1D, [otherLine, otherTrip, otherStop]), {
      status: 'scheduled',
      delayMinutes: null,
      notServedStopIds: [],
      applied: [],
    });
  });

  test('should be scheduled when the targeted trip has no departure in the interval (AC-33, FD-11)', () => {
    // Interval on Sunday 2026-12-13, when T1 does not run.
    const d = delay({ startsAt: '2026-12-13T06:00:00Z', endsAt: '2026-12-13T22:00:00Z', targets: { tripIds: [T1] }, delayMinutes: 10 });
    assert.equal(computeEffectiveView(t1D, [d]).status, 'scheduled');
  });
});

describe('isWithinEffectiveInterval', () => {
  const interval = { startsAt: '2026-12-14T08:00:00Z', endsAt: '2026-12-14T09:00:00Z', endedAt: null };

  test('should include the start and exclude the planned end when checking a departure (FD-04)', () => {
    assert.equal(isWithinEffectiveInterval(interval, '2026-12-14T08:00:00Z'), true);
    assert.equal(isWithinEffectiveInterval(interval, '2026-12-14T08:59:59Z'), true);
    assert.equal(isWithinEffectiveInterval(interval, '2026-12-14T09:00:00Z'), false);
    assert.equal(isWithinEffectiveInterval(interval, '2026-12-14T07:59:59Z'), false);
  });

  test('should end at endedAt when the manual end is before the planned end (FD-04)', () => {
    const ended = { ...interval, endedAt: '2026-12-14T08:30:00Z' };
    assert.equal(isWithinEffectiveInterval(ended, '2026-12-14T08:29:59Z'), true);
    assert.equal(isWithinEffectiveInterval(ended, '2026-12-14T08:30:00Z'), false);
  });

  test('should keep the planned end when the manual end comes after it (FD-04)', () => {
    const endedLate = { ...interval, endedAt: '2026-12-14T10:00:00Z' };
    assert.equal(isWithinEffectiveInterval(endedLate, '2026-12-14T09:30:00Z'), false);
  });

  test('should have no end when neither endsAt nor endedAt is set (FD-04)', () => {
    const open = { startsAt: '2026-12-14T08:00:00Z', endsAt: null, endedAt: null };
    assert.equal(isWithinEffectiveInterval(open, '2030-01-01T00:00:00Z'), true);
  });
});

describe('computeDisruptionStatus', () => {
  const d = { startsAt: '2026-12-14T08:00:00Z', endsAt: '2026-12-14T09:00:00Z', endedAt: null };

  test('should be scheduled when now is before startsAt (FD-06)', () => {
    assert.equal(computeDisruptionStatus(d, new Date('2026-12-14T07:59:59Z')), 'scheduled');
  });

  test('should be active when now is between startsAt and endsAt (FD-06)', () => {
    assert.equal(computeDisruptionStatus(d, new Date('2026-12-14T08:00:00Z')), 'active');
    assert.equal(computeDisruptionStatus(d, new Date('2026-12-14T08:59:59Z')), 'active');
  });

  test('should be expired when endsAt is at or before now (AC-18, FD-06)', () => {
    assert.equal(computeDisruptionStatus(d, new Date('2026-12-14T09:00:00Z')), 'expired');
    assert.equal(computeDisruptionStatus(d, new Date('2026-12-15T00:00:00Z')), 'expired');
  });

  test('should be active indefinitely when there is no endsAt (FD-06)', () => {
    assert.equal(computeDisruptionStatus({ ...d, endsAt: null }, new Date('2030-01-01T00:00:00Z')), 'active');
  });

  test('should be ended when endedAt is set, even if also expired or not yet started (AC-19, FD-06)', () => {
    assert.equal(computeDisruptionStatus({ ...d, endedAt: '2026-12-14T08:30:00Z' }, new Date('2026-12-14T08:45:00Z')), 'ended');
    assert.equal(computeDisruptionStatus({ ...d, endedAt: '2026-12-14T08:30:00Z' }, new Date('2026-12-15T00:00:00Z')), 'ended');
    assert.equal(computeDisruptionStatus({ ...d, endedAt: '2026-12-14T07:00:00Z' }, new Date('2026-12-14T07:30:00Z')), 'ended');
  });
});
