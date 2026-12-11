/**
 * Acceptance tests AC-13..AC-19 of `disruptions` (TASK-DIS-06): the disruptions are registered
 * through the HTTP API and the effective view is read with `effectiveFor()` over the real
 * database (design §8). The trip endpoint (TASK-DIS-12, David) is not in main yet, so the planned
 * and predicted times of AC-13 are not checked here: the endpoint computes them from delayMinutes.
 */
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { effectiveFor } from '../../src/modules/disruptions/disruptions.service.js';
import { at, D, D_OTHER, HOUR, MINUTE, skip, startHarness, type ApiResponse, type Harness } from '../support/disruptions.js';
import { dep, L1, plan, S_IN, S_IN2, T1, T2 } from '../support/network.js';

let h: Harness;
let keys = 0;

before(async () => {
  if (skip) return;
  h = await startHarness('dis06v');
});

after(async () => {
  if (h) await h.close();
});

beforeEach(async () => {
  if (h) await h.reset();
});

async function register(body: Record<string, unknown>): Promise<ApiResponse & { body: { id: string } }> {
  const response = await h.call('POST', '/v1/disruptions', { token: h.st1.token, key: `dis-view-${++keys}`, body });
  assert.equal(response.status, 201, `precondition: ${JSON.stringify(response.body)}`);
  return response;
}

async function view(scheduleId: string, serviceDate: string) {
  const views = await effectiveFor(h.db.pool, [plan(scheduleId, serviceDate)]);
  const result = views.get(`${scheduleId}|${serviceDate}`);
  assert.ok(result, `no view for ${scheduleId} on ${serviceDate}`);
  return result;
}

const t1 = dep(T1, D).getTime();
const t2 = dep(T2, D).getTime();

test('should show T1 delayed by 10 minutes on D and scheduled on another weekday (AC-13)', { skip }, async () => {
  const registered = await register({
    type: 'delay',
    tripIds: [T1],
    startsAt: at(t1 - HOUR),
    endsAt: at(t1 + HOUR),
    delayMinutes: 10,
  });

  const onD = await view(T1, D);
  assert.equal(onD.status, 'delayed');
  assert.equal(onD.delayMinutes, 10);
  assert.deepEqual(onD.applied, [{ id: registered.body.id, type: 'delay', version: 1 }]);
  assert.equal((await view(T1, D_OTHER)).status, 'scheduled');
});

test('should keep the largest of two overlapping delays (AC-14)', { skip }, async () => {
  const interval = { startsAt: at(t1 - HOUR), endsAt: at(t1 + HOUR) };
  await register({ type: 'delay', tripIds: [T1], ...interval, delayMinutes: 5 });
  await register({ type: 'delay', tripIds: [T1], ...interval, delayMinutes: 15 });

  const result = await view(T1, D);

  assert.equal(result.status, 'delayed');
  assert.equal(result.delayMinutes, 15);
});

test('should cancel T1 under a line delay and a T1 cancellation, leaving T2 delayed (AC-15)', { skip }, async () => {
  const delay = await register({ type: 'delay', lineIds: [L1], startsAt: at(t1 - HOUR), endsAt: at(t2 + HOUR), delayMinutes: 10 });
  const cancellation = await register({ type: 'cancellation', tripIds: [T1], startsAt: at(t1 - HOUR), endsAt: at(t1 + HOUR) });

  const first = await view(T1, D);
  assert.equal(first.status, 'cancelled');
  assert.equal(first.delayMinutes, null);
  assert.deepEqual(first.applied.map((a) => a.id).sort(), [delay.body.id, cancellation.body.id].sort());
  assert.equal((await view(T2, D)).status, 'delayed');
});

test('should divert T1 with S_in and S_in2 not served under a diversion and a closure (AC-16)', { skip }, async () => {
  const interval = { startsAt: at(t1 - HOUR), endsAt: at(t1 + HOUR) };
  await register({ type: 'diversion', lineIds: [L1], notServedStopIds: [S_IN], ...interval });
  await register({ type: 'closure', stopIds: [S_IN2], ...interval });

  const result = await view(T1, D);

  assert.equal(result.status, 'diverted');
  assert.deepEqual([...result.notServedStopIds].sort(), [S_IN, S_IN2].sort());
});

test('should leave T1 scheduled and divert T2 when a closure of S_in starts between them (AC-17)', { skip }, async () => {
  await register({ type: 'closure', stopIds: [S_IN], startsAt: at(t1 + 30 * MINUTE) });

  assert.equal((await view(T1, D)).status, 'scheduled');
  const second = await view(T2, D);
  assert.equal(second.status, 'diverted');
  assert.deepEqual(second.notServedStopIds, [S_IN]);
});

test('should expire a line delay at endsAt without an event and revive it when staff extend it (AC-18)', { skip }, async () => {
  const registered = await register({ type: 'delay', lineIds: [L1], startsAt: at(t1 - HOUR), endsAt: at(t1 + 30 * MINUTE), delayMinutes: 10 });
  h.clock.now = new Date(t2 + HOUR); // after endsAt

  const read = await h.call('GET', `/v1/disruptions/${registered.body.id}`);
  assert.equal(read.status, 200);
  assert.equal(read.body.status, 'expired');
  assert.equal((await view(T1, D)).status, 'delayed');
  assert.equal((await view(T2, D)).status, 'scheduled');
  assert.equal((await h.events('disruption.ended')).length, 0);

  const extended = await h.call('PATCH', `/v1/disruptions/${registered.body.id}`, {
    token: h.st1.token,
    key: 'dis-view-ac18-extend',
    body: { expectedVersion: 1, endsAt: at(t2 + 2 * HOUR) },
  });
  assert.equal(extended.status, 200, JSON.stringify(extended.body));
  assert.equal(extended.body.version, 2);
  assert.equal(extended.body.status, 'active');
  assert.equal((await view(T2, D)).status, 'delayed');
});

test('should keep T1 delayed and T2 scheduled when staff end an open delay between them (AC-19)', { skip }, async () => {
  const registered = await register({ type: 'delay', lineIds: [L1], startsAt: at(t1 - HOUR), delayMinutes: 10 });
  h.clock.now = new Date(t1 + 30 * MINUTE);

  const ended = await h.call('POST', `/v1/disruptions/${registered.body.id}/end`, {
    token: h.st1.token,
    key: 'dis-view-ac19-end',
    body: { expectedVersion: 1 },
  });

  assert.equal(ended.status, 200, JSON.stringify(ended.body));
  assert.equal((await view(T1, D)).status, 'delayed');
  assert.equal((await view(T2, D)).status, 'scheduled');
  const read = await h.call('GET', `/v1/disruptions/${registered.body.id}`);
  assert.equal(read.body.status, 'ended');
});
