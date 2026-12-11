import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { randomFillSync } from 'node:crypto';
import { newValidationIntent, newValidationKey, submitValidation } from '../src/validator/api.ts';

const originalFetch = globalThis.fetch;
const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');

Object.defineProperty(globalThis, 'sessionStorage', {
  configurable: true,
  value: { getItem: () => null, removeItem: () => {}, setItem: () => {} },
});
after(() => {
  globalThis.fetch = originalFetch;
  if (originalStorage) Object.defineProperty(globalThis, 'sessionStorage', originalStorage);
  else Reflect.deleteProperty(globalThis, 'sessionStorage');
});

test('VAL-11 creates a fresh key and UTC clientTime for every new operation', () => {
  const first = newValidationIntent(' t1 ', 'trip-1', ' val-1 ');
  const second = newValidationIntent('t1', 'trip-1', 'val-1');
  assert.notEqual(first.key, second.key);
  assert.match(first.key, /^[0-9a-f-]{36}$/);
  assert.equal(first.body.ticketId, 't1');
  assert.equal(first.body.validatorId, 'val-1');
  assert.match(first.body.clientTime, /Z$/);
});

test('VAL-11 keeps original key and payload across a 503 followed by a 200 replay', async () => {
  const sent: Array<{ key: string | null; body: string | undefined }> = [];
  let step = 0;
  globalThis.fetch = async (_url, init) => {
    const headers = new Headers(init?.headers);
    sent.push({ key: headers.get('idempotency-key'), body: init?.body as string | undefined });
    step++;
    if (step === 1) return new Response('unavailable', { status: 503 });
    return new Response(JSON.stringify({
      validationId: 'v1', outcome: 'accepted', reason: null, ticketId: 'ticket',
      tripId: 'trip', validatedAt: new Date().toISOString(),
    }), { status: 200, headers: { 'Idempotency-Replayed': 'true' } });
  };
  const intent = newValidationIntent('ticket', 'trip', 'VAL-1');
  assert.equal((await submitValidation(intent)).kind, 'unknown');
  const second = await submitValidation(intent);
  assert.equal(second.kind, 'result');
  if (second.kind === 'result') assert.equal(second.replayed, true);
  assert.equal(sent.length, 2);
  assert.equal(sent[0].key, sent[1].key);
  assert.equal(sent[0].body, sent[1].body);
});

test('VAL-11 does not retry automatically after lost network response', async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error('offline'); };
  const result = await submitValidation(newValidationIntent('ticket', 'trip', 'VAL-1'));
  assert.equal(result.kind, 'unknown');
  assert.equal(calls, 1);
});

test('VAL-11 UUID v4 works when crypto.randomUUID is unavailable on an HTTP origin', () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  Object.defineProperty(globalThis, 'crypto', {
    configurable: true,
    value: { getRandomValues: (buffer: Uint8Array) => randomFillSync(buffer) },
  });
  try {
    const first = newValidationKey();
    const second = newValidationKey();
    assert.match(first, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.notEqual(first, second);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'crypto', descriptor);
    else Reflect.deleteProperty(globalThis, 'crypto');
  }
});
