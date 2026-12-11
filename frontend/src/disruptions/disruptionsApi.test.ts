import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { saveSession } from '../auth/apiFetch.ts';
import { installSessionStorage, json, stubFetch } from '../testSupport.ts';
import { intentFor, listDisruptions, scheduleOptions, send, shouldReload } from './disruptionsApi.ts';

const ID = '01938a52-7c00-7000-8000-0000000000d1';
const L1 = '01938a52-7c00-7000-8000-0000000000a1';
const delay = { type: 'delay', lineIds: [L1], startsAt: '2026-12-14T07:00:00Z', delayMinutes: 10 };
const created = { id: ID, version: 1, status: 'active', type: 'delay' };

beforeEach(() => {
  installSessionStorage();
  saveSession({ accessToken: 'tkn', tokenType: 'Bearer', expiresIn: 900 });
});

test('should keep the key for the same intent and use a new one for another (REQ-DIS-14, FD-07)', () => {
  const first = intentFor(null, { kind: 'register', body: delay });
  assert.match(first.key, /^[A-Za-z0-9_-]{8,128}$/);
  assert.equal(intentFor(first, { kind: 'register', body: { ...delay } }), first);
  assert.notEqual(intentFor(first, { kind: 'register', body: { ...delay, delayMinutes: 20 } }).key, first.key);
  assert.notEqual(intentFor(first, { kind: 'end', id: ID, body: { expectedVersion: 1 } }).key, first.key);
});

test('should repeat the registration with the same key after a network error and report the replay (AC-25)', async () => {
  const calls = stubFetch(new TypeError('Failed to fetch'), json(201, created, { 'Idempotency-Replayed': 'true' }));
  const intent = intentFor(null, { kind: 'register', body: delay });

  const outcome = await send(intent);

  assert.deepEqual(outcome, { kind: 'done', disruption: created, replayed: true });
  assert.equal(calls.length, 2);
  for (const call of calls) {
    assert.equal(call.url, '/api/v1/disruptions');
    assert.equal(call.init.method, 'POST');
    const headers = new Headers(call.init.headers);
    assert.equal(headers.get('Idempotency-Key'), intent.key);
    assert.equal(headers.get('Authorization'), 'Bearer tkn');
    assert.deepEqual(JSON.parse(String(call.init.body)), delay);
  }
});

test('should send PATCH and /end to the disruption path', async () => {
  const calls = stubFetch(json(200, { ...created, version: 2 }), json(200, { ...created, version: 3, status: 'ended' }));
  await send(intentFor(null, { kind: 'update', id: ID, body: { expectedVersion: 1, delayMinutes: 15 } }));
  await send(intentFor(null, { kind: 'end', id: ID, body: { expectedVersion: 2 } }));
  assert.deepEqual(calls.map((c) => [c.init.method, c.url]), [['PATCH', `/api/v1/disruptions/${ID}`], ['POST', `/api/v1/disruptions/${ID}/end`]]);
});

test('should give up with retry after three failed attempts, and reject a 4xx with its problem', async () => {
  stubFetch(json(503, {}), new TypeError('x'), json(503, {}));
  assert.deepEqual(await send(intentFor(null, { kind: 'register', body: delay })), { kind: 'retry' });

  const problem = { type: 'https://metroisjustabus.example/problems/version-conflict', title: 'Conflito', status: 409, detail: 'Versão desatualizada.' };
  stubFetch(json(409, problem));
  assert.deepEqual(await send(intentFor(null, { kind: 'end', id: ID, body: { expectedVersion: 1 } })), { kind: 'rejected', status: 409, problem });
});

test('should list every page of disruptions with the token', async () => {
  const calls = stubFetch(json(200, { items: [created], nextCursor: 'c2' }), json(200, { items: [{ ...created, id: 'x' }], nextCursor: null }));
  const items = await listDisruptions();
  assert.equal(items.length, 2);
  assert.deepEqual(calls.map((c) => c.url), ['/api/v1/disruptions?limit=100', '/api/v1/disruptions?limit=100&cursor=c2']);
});

test('should reload the list after a success or a version conflict, not after other refusals or a retry (REQ-DIS-14)', () => {
  assert.equal(shouldReload({ kind: 'done', disruption: created as never, replayed: false }), true);
  assert.equal(shouldReload({ kind: 'rejected', status: 409, problem: null }), true);
  assert.equal(shouldReload({ kind: 'rejected', status: 422, problem: null }), false);
  assert.equal(shouldReload({ kind: 'retry' }), false);
});

test('should list each recurring schedule once, by departure, with line code and Lisbon time', () => {
  const plan = (scheduleId: string, departureAt: string) => ({ id: null, tripId: null, materialized: false as const, scheduleId, lineId: L1, serviceDate: '2026-12-14', departureAt, direction: 'P-S', finalDestination: 'Sul', stopTimes: [] });
  const options = scheduleOptions([plan('s2', '2026-12-14T09:30:00Z'), plan('s1', '2026-12-14T08:15:00Z'), plan('s1', '2026-12-14T08:15:00Z')], new Map([[L1, '1']]));
  assert.deepEqual(options, [{ id: 's1', label: '1 · 08:15 → Sul' }, { id: 's2', label: '1 · 09:30 → Sul' }]);
});
