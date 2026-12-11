/**
 * Acceptance tests AC-27..AC-34, AC-36 and AC-37 of `disruptions` (rest of TASK-DIS-06) through
 * the HTTP API with a real PostgreSQL; the effective view is read with `effectiveFor()` (the trip
 * endpoint, TASK-DIS-12, is not in main). The network is the in-memory one of
 * test/support/network.ts (R-21); AC-37 publishes a version 2 of T1 there.
 */
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { v7 as uuidv7 } from 'uuid';
import { effectiveFor } from '../../src/modules/disruptions/disruptions.service.js';
import { assertValidEvent, at, D, D_OTHER, HOUR, MINUTE, skip, startHarness, type ApiResponse, type Harness } from '../support/disruptions.js';
import { dep, L1, L2, plan, publishVersion, S_FIRST, S_IN, S_IN2, S_LAST, T1, T2, T3, T4, T5 } from '../support/network.js';

const PROBLEMS = 'https://metroisjustabus.example/problems';
const D2 = '2026-12-15'; // the weekday after D
const NEXT_SUNDAY = '2026-12-20'; // after the clock (D), so the interval is not in the past

let h: Harness;

before(async () => {
  if (skip) return;
  h = await startHarness('dis06b');
});

after(async () => {
  if (h) await h.close();
});

beforeEach(async () => {
  if (h) await h.reset();
});

const register = (body: unknown, key: string, token = h.st1.token): Promise<ApiResponse> => h.call('POST', '/v1/disruptions', { token, key, body });
// An empty token sends no Authorization header (AC-30).
const update = (id: string, body: unknown, key: string, token = h.st1.token) =>
  h.call('PATCH', `/v1/disruptions/${id}`, { token, key, body });
const end = (id: string, body: unknown, key: string, token = h.st1.token) =>
  h.call('POST', `/v1/disruptions/${id}/end`, { token, key, body });

function ac01Body() {
  return { type: 'delay', tripIds: [T1], startsAt: at(dep(T1, D).getTime() - HOUR), endsAt: at(dep(T1, D).getTime() + HOUR), delayMinutes: 10 };
}

async function registered(body: unknown, key: string): Promise<{ id: string; version: number }> {
  const response = await register(body, key);
  assert.equal(response.status, 201, `precondition: ${JSON.stringify(response.body)}`);
  return response.body;
}

async function view(scheduleId: string, serviceDate: string) {
  const result = (await effectiveFor(h.db.pool, [plan(scheduleId, serviceDate)])).get(`${scheduleId}|${serviceDate}`);
  assert.ok(result, `no view for ${scheduleId} on ${serviceDate}`);
  return result;
}

const sorted = (ids: readonly string[]) => [...ids].sort();
const dayOf = (date: string) => ({ startsAt: `${date}T00:00:00Z`, endsAt: at(Date.parse(`${date}T00:00:00Z`) + 24 * HOUR) });

async function versionAndTrail(id: string) {
  const read = await h.call('GET', `/v1/disruptions/${id}`, { token: h.st1.token });
  const { rows } = await h.db.pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM audit_log WHERE entity = 'disruption' AND entity_id = $1`, [id]);
  return { version: read.body.version, audit: rows[0]!.n, events: (await h.events()).length };
}

// ---------------------------------------------------------------------------------------------
// Concurrency and idempotency

test('should create once and replay the other when two equal registrations with K7 arrive together (AC-27)', { skip }, async () => {
  const [a, b] = await Promise.all([register(ac01Body(), 'dis-key-K7'), register(ac01Body(), 'dis-key-K7')]);

  assert.equal(a.status, 201, JSON.stringify(a.body));
  assert.equal(b.status, 201, JSON.stringify(b.body));
  assert.deepEqual(a.body, b.body);
  assert.deepEqual(sorted([a.headers.get('idempotency-replayed') ?? 'absent', b.headers.get('idempotency-replayed') ?? 'absent']), ['absent', 'true']);
  assert.deepEqual(await h.counts(), { disruptions: 1, audit: 1, outbox: 1 });
});

test('should apply once and replay the other, never 409, when two equal updates or ends with one key arrive together (AC-28)', { skip }, async () => {
  const first = await registered(ac01Body(), 'dis-key-K1');
  const patch = { expectedVersion: 1, delayMinutes: 15 };

  const updates = await Promise.all([update(first.id, patch, 'dis-key-K8'), update(first.id, patch, 'dis-key-K8')]);

  for (const response of updates) assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.deepEqual(updates[0]!.body, updates[1]!.body);
  assert.deepEqual(sorted(updates.map((r) => r.headers.get('idempotency-replayed') ?? 'absent')), ['absent', 'true']);
  assert.deepEqual(await versionAndTrail(first.id), { version: 2, audit: 2, events: 2 });
  assert.equal((await h.events('disruption.updated')).length, 1);

  const ends = await Promise.all([end(first.id, { expectedVersion: 2 }, 'dis-key-K8e'), end(first.id, { expectedVersion: 2 }, 'dis-key-K8e')]);

  for (const response of ends) assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.deepEqual(ends[0]!.body, ends[1]!.body);
  assert.deepEqual(sorted(ends.map((r) => r.headers.get('idempotency-replayed') ?? 'absent')), ['absent', 'true']);
  assert.deepEqual(await versionAndTrail(first.id), { version: 3, audit: 3, events: 3 });
  assert.equal((await h.events('disruption.ended')).length, 1);
});

test('should answer 409 idempotency-key-reused when K1 is reused on another operation, but let ST2 use K1 (AC-29)', { skip }, async () => {
  const first = await registered(ac01Body(), 'dis-key-K1');
  const reused = [
    await update(first.id, { expectedVersion: 1, delayMinutes: 15 }, 'dis-key-K1'),
    await end(first.id, { expectedVersion: 1 }, 'dis-key-K1'),
    await register({ ...ac01Body(), tripIds: [T2] }, 'dis-key-K1'),
  ];

  for (const response of reused) {
    assert.equal(response.status, 409, JSON.stringify(response.body));
    assert.equal(response.body.type, `${PROBLEMS}/idempotency-key-reused`);
  }
  assert.deepEqual(await h.counts(), { disruptions: 1, audit: 1, outbox: 1 });
  assert.equal((await versionAndTrail(first.id)).version, 1);

  const other = await register({ ...ac01Body(), tripIds: [T2] }, 'dis-key-K1', h.st2.token);
  assert.equal(other.status, 201, JSON.stringify(other.body));
  assert.notEqual(other.body.id, first.id);
});

test('should answer 401 without a token and 403 to a passenger on PATCH and /end, without effects (AC-30)', { skip }, async () => {
  const first = await registered(ac01Body(), 'dis-key-K1');

  assert.equal((await update(first.id, { expectedVersion: 1, delayMinutes: 15 }, 'dis-key-a30', '')).status, 401);
  assert.equal((await end(first.id, { expectedVersion: 1 }, 'dis-key-a30e', '')).status, 401);
  assert.equal((await update(first.id, { expectedVersion: 1, delayMinutes: 15 }, 'dis-key-a30', h.p1)).status, 403);
  assert.equal((await end(first.id, { expectedVersion: 1 }, 'dis-key-a30e', h.p1)).status, 403);

  assert.deepEqual(await versionAndTrail(first.id), { version: 1, audit: 1, events: 1 });
});

// ---------------------------------------------------------------------------------------------
// Targets and expansion (affected)

test('should replace only the lists sent and report previous and new affected trips (AC-31)', { skip }, async () => {
  const first = await registered({ type: 'delay', tripIds: [T1], ...dayOf(D), delayMinutes: 10 }, 'dis-key-a31');

  const toLine = await update(first.id, { expectedVersion: 1, lineIds: [L1] }, 'dis-key-a31-1');
  assert.equal(toLine.status, 200, JSON.stringify(toLine.body));
  assert.deepEqual(toLine.body.targets.lineIds, [L1]);
  assert.deepEqual(toLine.body.targets.tripIds, [T1]);

  const noTrips = await update(first.id, { expectedVersion: 2, tripIds: [] }, 'dis-key-a31-2');
  assert.equal(noTrips.status, 200, JSON.stringify(noTrips.body));
  assert.deepEqual(noTrips.body.targets.tripIds, []);
  assert.deepEqual(noTrips.body.targets.lineIds, [L1]);

  const [event] = await h.events('disruption.updated');
  assert.ok(event);
  assertValidEvent(event);
  assert.deepEqual(event.payload.previousAffected?.tripIds, [T1]);
  assert.deepEqual(sorted(event.payload.affected.tripIds), sorted([T1, T2, T3]));
});

test('should expand a line delay to its trips and stops and a closure to the lines and trips serving the stop that day (AC-32)', { skip }, async () => {
  await registered({ type: 'delay', lineIds: [L1], startsAt: at(dep(T1, D)), delayMinutes: 10 }, 'dis-key-a32a');
  await registered({ type: 'closure', stopIds: [S_IN], ...dayOf(D) }, 'dis-key-a32b');

  const [delay, closure] = await h.events('disruption.registered');
  assert.ok(delay && closure);
  assertValidEvent(delay);
  assertValidEvent(closure);
  assert.deepEqual(delay.payload.affected.lineIds, [L1]);
  assert.deepEqual(sorted(delay.payload.affected.tripIds), sorted([T1, T2, T3]));
  assert.deepEqual(sorted(delay.payload.affected.stopIds), sorted([S_FIRST, S_IN, S_IN2, S_LAST]));
  assert.deepEqual(closure.payload.affected.stopIds, [S_IN]);
  assert.deepEqual(sorted(closure.payload.affected.lineIds), sorted([L1, L2]));
  // T5 serves S_in but only on Sundays: no departure on D, so it is not affected.
  assert.deepEqual(sorted(closure.payload.affected.tripIds), sorted([T1, T2, T4]));
  assert.ok(!closure.payload.affected.tripIds.includes(T5), 'T5 does not depart on D');
});

test('should register a delay of T1 on a Sunday with no effect, and end an expired disruption (AC-33)', { skip }, async () => {
  const sunday = await register({ type: 'delay', tripIds: [T1], ...dayOf(NEXT_SUNDAY), delayMinutes: 10 }, 'dis-key-a33');
  assert.equal(sunday.status, 201, JSON.stringify(sunday.body));
  assert.equal((await h.events('disruption.registered')).length, 1);
  // T1 runs only on weekdays (no occurrence on the Sunday): every date it runs stays scheduled.
  for (const date of [D, D2, D_OTHER, '2026-12-18', '2026-12-21']) assert.equal((await view(T1, date)).status, 'scheduled', date);

  const expired = await registered(ac01Body(), 'dis-key-a33b');
  h.clock.now = new Date(dep(T1, D).getTime() + 2 * HOUR);
  const ended = await end(expired.id, { expectedVersion: 1 }, 'dis-key-a33e');

  assert.equal(ended.status, 200, JSON.stringify(ended.body));
  assert.equal(ended.body.status, 'ended');
  assert.equal((await h.events('disruption.ended')).length, 1);
});

test('should divert only T1 and not T3 when L1 is diverted away from S_in, in the view and the event (AC-34)', { skip }, async () => {
  await registered(
    { type: 'diversion', lineIds: [L1], notServedStopIds: [S_IN], startsAt: at(dep(T1, D).getTime() - HOUR), endsAt: at(dep(T3, D).getTime() + HOUR) },
    'dis-key-a34',
  );

  const t1 = await view(T1, D);
  assert.equal(t1.status, 'diverted');
  assert.deepEqual(t1.notServedStopIds, [S_IN]);
  assert.equal((await view(T3, D)).status, 'scheduled');
  const [event] = await h.events('disruption.registered');
  assert.ok(event);
  assert.ok(event.payload.affected.tripIds.includes(T1), 'T1 missing from affected');
  assert.ok(!event.payload.affected.tripIds.includes(T3), 'T3 must not be affected');
});

test('should refuse a concrete trip id as target and limit a schedule target to the covered departure (AC-36)', { skip }, async () => {
  const concrete = await register({ ...ac01Body(), tripIds: [uuidv7()] }, 'dis-key-a36x');
  assert.equal(concrete.status, 422, JSON.stringify(concrete.body));
  assert.equal(concrete.body.type, `${PROBLEMS}/disruption-target-not-found`);
  assert.deepEqual(await h.counts(), { disruptions: 0, audit: 0, outbox: 0 });

  const t1 = dep(T1, D).getTime();
  await registered({ type: 'delay', tripIds: [T1], startsAt: at(t1 - MINUTE), endsAt: at(t1 + MINUTE), delayMinutes: 10 }, 'dis-key-K9');

  assert.equal((await view(T1, D)).status, 'delayed');
  assert.equal((await view(T1, D_OTHER)).status, 'scheduled');
  const [event] = await h.events('disruption.registered');
  assert.deepEqual(event?.payload.affected.tripIds, [T1]);
});

test('should evaluate a diversion on the route of each service date when T1 has a version 2 from D2 (AC-37)', { skip }, async () => {
  publishVersion(T1, D2, [S_FIRST, S_IN2, S_LAST]); // version 2 does not serve S_in
  const both = { startsAt: at(dep(T1, D).getTime() - HOUR), endsAt: at(dep(T1, D2).getTime() + HOUR) };
  const onlyD2 = { startsAt: at(dep(T1, D2).getTime() - MINUTE), endsAt: at(dep(T1, D2).getTime() + MINUTE) };

  await registered({ type: 'diversion', lineIds: [L1], notServedStopIds: [S_IN], ...both }, 'dis-key-a37a');
  assert.equal((await view(T1, D)).status, 'diverted');
  assert.equal((await view(T1, D2)).status, 'scheduled');
  const [a] = await h.events('disruption.registered');
  assert.ok(a?.payload.affected.tripIds.includes(T1), 'T1 missing from the affected of (a)');

  await registered({ type: 'diversion', lineIds: [L1], notServedStopIds: [S_IN], ...onlyD2 }, 'dis-key-a37b');
  assert.equal((await view(T1, D2)).status, 'scheduled');
  const b = (await h.events('disruption.registered'))[1];
  assert.ok(b && !b.payload.affected.tripIds.includes(T1), 'T1 must not be in the affected of (b)');
});

test('should keep the stored event and read the new route once version 2 is published after the registration (AC-37)', { skip }, async () => {
  const both = { startsAt: at(dep(T1, D).getTime() - HOUR), endsAt: at(dep(T1, D2).getTime() + HOUR) };
  await registered({ type: 'diversion', lineIds: [L1], notServedStopIds: [S_IN], ...both }, 'dis-key-a37c');
  const before = await h.events('disruption.registered');
  assert.equal((await view(T1, D2)).status, 'diverted');

  publishVersion(T1, D2, [S_FIRST, S_IN2, S_LAST]);

  assert.deepEqual(await h.events('disruption.registered'), before);
  assert.equal((await view(T1, D2)).status, 'scheduled');
});
