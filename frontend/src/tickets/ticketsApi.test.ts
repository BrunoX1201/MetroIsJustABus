import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { saveSession } from '../auth/apiFetch.ts';
import { installSessionStorage, json, stubFetch } from '../testSupport.ts';
import { intentFor, purchase } from './ticketsApi.ts';

const SINGLE = '01938a52-7c00-7000-8000-000000000001';
const DAY = '01938a52-7c00-7000-8000-000000000002';
const issued = { purchaseId: 'p1', ticket: { id: 't1', ticketTypeId: SINGLE } };

beforeEach(() => {
  installSessionStorage();
  saveSession({ accessToken: 'tkn', tokenType: 'Bearer', expiresIn: 900 });
});

test('should create a key that matches the contract pattern for a new purchase intent (FD-08)', () => {
  const intent = intentFor(null, SINGLE);
  assert.equal(intent.ticketTypeId, SINGLE);
  assert.match(intent.key, /^[A-Za-z0-9_-]{8,128}$/);
  assert.notEqual(intentFor(null, SINGLE).key, intent.key);
});

test('should reuse the key when the same purchase is retried (REQ-TP-11)', () => {
  const first = intentFor(null, SINGLE);
  assert.equal(intentFor(first, SINGLE), first);
});

test('should use a new key when the passenger buys another type', () => {
  const first = intentFor(null, SINGLE);
  const other = intentFor(first, DAY);
  assert.equal(other.ticketTypeId, DAY);
  assert.notEqual(other.key, first.key);
});

test('should post the type with the Idempotency-Key and the token (REQ-TP-11)', async () => {
  const calls = stubFetch(json(201, issued));
  const outcome = await purchase({ ticketTypeId: SINGLE, key: 'key-12345678' });
  assert.deepEqual(outcome, { kind: 'issued', purchase: issued, replayed: false });
  assert.equal(calls[0].url, '/api/v1/ticket-purchases');
  assert.equal(calls[0].init.method, 'POST');
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), { ticketTypeId: SINGLE });
  const headers = new Headers(calls[0].init.headers);
  assert.equal(headers.get('Idempotency-Key'), 'key-12345678');
  assert.equal(headers.get('Authorization'), 'Bearer tkn');
  assert.equal(headers.get('Content-Type'), 'application/json');
});

test('should report a replay when the API answers with Idempotency-Replayed (AC-03)', async () => {
  stubFetch(json(201, issued, { 'Idempotency-Replayed': 'true' }));
  const outcome = await purchase({ ticketTypeId: SINGLE, key: 'key-12345678' });
  assert.deepEqual(outcome, { kind: 'issued', purchase: issued, replayed: true });
});

test('should ask for a retry with the same key when the response is lost (AC-12)', async () => {
  stubFetch(new TypeError('Failed to fetch'));
  assert.deepEqual(await purchase({ ticketTypeId: SINGLE, key: 'key-12345678' }), { kind: 'retry' });
});

test('should ask for a retry when the Core answers 503', async () => {
  stubFetch(json(503, { status: 503 }));
  assert.deepEqual(await purchase({ ticketTypeId: SINGLE, key: 'key-12345678' }), { kind: 'retry' });
});

test('should report a rejection when the type is not on sale (AC-09)', async () => {
  stubFetch(json(422, { status: 422 }));
  assert.deepEqual(await purchase({ ticketTypeId: SINGLE, key: 'key-12345678' }), { kind: 'rejected', status: 422 });
});
