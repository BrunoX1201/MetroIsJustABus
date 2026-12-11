import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { saveSession } from '../auth/apiFetch.ts';
import { installSessionStorage, json, stubFetch } from '../testSupport.ts';
import { cancelSubscription, loadTargetNames, savePreferences, subscribe, targetLabel } from './notificationsApi.ts';

// Example values from backend/contracts/openapi/notification-service.yaml.
const LINE = '00000000-0000-0000-0001-000000000001';
const created = { id: '0193a6b0-4c00-7d00-8000-000000000001', targetType: 'line', targetId: LINE, createdAt: '2026-12-09T06:50:00.000Z' };
const problem = (status: number, type: string) => new Response(JSON.stringify({ type, title: 't', status }), { status, headers: { 'Content-Type': 'application/problem+json' } });

beforeEach(() => {
  installSessionStorage();
  saveSession({ accessToken: 'tkn', tokenType: 'Bearer', expiresIn: 900 });
});

test('should post the target with a new Idempotency-Key per click and the token (REQ-NOT-10, FD-04)', async () => {
  const calls = stubFetch(json(201, created), json(201, created));
  assert.deepEqual(await subscribe('line', LINE), { kind: 'subscribed', subscription: created });
  await subscribe('line', LINE);
  assert.equal(calls[0].url, '/api/notifications/v1/subscriptions');
  assert.equal(calls[0].init.method, 'POST');
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), { targetType: 'line', targetId: LINE });
  const first = new Headers(calls[0].init.headers);
  assert.match(first.get('Idempotency-Key') ?? '', /^[A-Za-z0-9_-]{8,128}$/);
  assert.notEqual(new Headers(calls[1].init.headers).get('Idempotency-Key'), first.get('Idempotency-Key'));
  assert.equal(first.get('Authorization'), 'Bearer tkn');
});

test('should report "already subscribed" when the API answers 409 already-subscribed (REQ-NOT-10)', async () => {
  stubFetch(problem(409, 'https://metroisjustabus.example/problems/already-subscribed'));
  assert.deepEqual(await subscribe('line', LINE), { kind: 'already' });
});

test('should report a rejection for any other 409 or 4xx', async () => {
  stubFetch(problem(409, 'https://metroisjustabus.example/problems/idempotency-key-reused'), problem(403, 'about:blank'));
  assert.deepEqual(await subscribe('line', LINE), { kind: 'rejected', status: 409 });
  assert.deepEqual(await subscribe('line', LINE), { kind: 'rejected', status: 403 });
});

test('should report the service as unavailable when it is down or answers 5xx (AC-16)', async () => {
  stubFetch(new TypeError('Failed to fetch'), problem(503, 'about:blank'), problem(502, 'about:blank'));
  for (let i = 0; i < 3; i += 1) assert.deepEqual(await subscribe('line', LINE), { kind: 'unavailable' });
});

test('should cancel with DELETE on the subscription id and treat 404 as already gone (FD-05)', async () => {
  const calls = stubFetch(new Response(null, { status: 204 }), problem(404, 'about:blank'));
  await cancelSubscription(created.id);
  await cancelSubscription(created.id);
  assert.equal(calls[0].url, `/api/notifications/v1/subscriptions/${created.id}`);
  assert.equal(calls[0].init.method, 'DELETE');
});

test('should fail the cancellation when the service answers 503', async () => {
  stubFetch(problem(503, 'about:blank'));
  await assert.rejects(cancelSubscription(created.id));
});

test('should PUT the 4 preferences and return the saved values (REQ-NOT-03)', async () => {
  const prefs = { delay: false, cancellation: true, diversion: true, closure: true };
  const calls = stubFetch(json(200, prefs));
  assert.deepEqual(await savePreferences(prefs), prefs);
  assert.equal(calls[0].url, '/api/notifications/v1/preferences');
  assert.equal(calls[0].init.method, 'PUT');
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), prefs);
  assert.equal(new Headers(calls[0].init.headers).get('Content-Type'), 'application/json');
});

test('should name lines and stops from the network catalogue (FD-02)', async () => {
  const calls = stubFetch(json(200, [{ id: LINE, code: 'U1', name: 'Universidade', lineType: 'urban' }]), json(200, [{ id: 's1', code: 'cbr_1', name: 'Coimbra B' }]));
  const names = await loadTargetNames();
  assert.deepEqual(calls.map((call) => call.url), ['/api/v1/lines', '/api/v1/stops']);
  assert.equal(targetLabel({ targetType: 'line', targetId: LINE }, names), 'Linha U1 · Universidade');
  assert.equal(targetLabel({ targetType: 'stop', targetId: 's1' }, names), 'Paragem Coimbra B');
});

test('should fall back to the type and a short id when the network API is unavailable', async () => {
  stubFetch(json(404, {}), new TypeError('Failed to fetch'));
  const names = await loadTargetNames();
  assert.equal(targetLabel({ targetType: 'line', targetId: LINE }, names), 'Linha 00000000…');
  assert.equal(targetLabel({ targetType: 'trip', targetId: '0193a6b0-4c00-7d00-8000-000000000009' }, names), 'Viagem 0193a6b0…');
});
