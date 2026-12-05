import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Server } from 'node:http';
import { SignJWT } from 'jose';
import { app } from './app.js';
import { eventSchema } from './notifications.js';

let server: Server;
let baseUrl: string;

before(async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Invalid test address');
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(() => new Promise<void>((resolve) => server.close(() => resolve())));

test('health returns the notification service identity', async () => {
  const response = await fetch(`${baseUrl}/health`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'ok', service: 'notification-service' });
});

test('unknown routes are not presented as healthy', async () => {
  const response = await fetch(`${baseUrl}/missing`);
  assert.equal(response.status, 404);
});

test('FR-19/NFR-2: subscrição não é gravada quando o Core está indisponível', async () => {
  const previousSecret = process.env.AUTH_JWT_SECRET;
  const previousOrigin = process.env.CORE_API_URL;
  process.env.AUTH_JWT_SECRET = 'test-secret-with-more-than-thirty-two-characters';
  process.env.CORE_API_URL = 'http://127.0.0.1:1';
  try {
    const token = await new SignJWT({ role: 'passenger' }).setProtectedHeader({ alg: 'HS256' }).setSubject('019d0000-0000-7000-8000-000000000001').setIssuedAt().setExpirationTime('5m').sign(new TextEncoder().encode(process.env.AUTH_JWT_SECRET));
    const started = Date.now();
    const result = await fetch(`${baseUrl}/v1/me/subscriptions`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ targetType: 'line', targetId: 'line-12' }) });
    assert.equal(result.status, 503);
    assert.ok(Date.now() - started < 3500);
  } finally {
    if (previousSecret === undefined) delete process.env.AUTH_JWT_SECRET; else process.env.AUTH_JWT_SECRET = previousSecret;
    if (previousOrigin === undefined) delete process.env.CORE_API_URL; else process.env.CORE_API_URL = previousOrigin;
  }
});

test('SYS-COMM-02: desvio exige esquema de evento v2', () => {
  const event = { eventId: '019d0000-0000-7000-8000-000000000001', eventType: 'disruption.registered', schemaVersion: 2, occurredAt: new Date().toISOString(), producer: 'core-api', correlationId: 'test-diversion', payload: { id: '019d0000-0000-7000-8000-000000000002', tripId: 'trip-sat-7', lineId: 'line-7', stopIds: ['solum'], type: 'diversion', description: 'Via alternativa fictícia', minutes: 0, active: true, version: 1, startsAt: new Date().toISOString(), endsAt: new Date(Date.now() + 3600000).toISOString() } };
  assert.equal(eventSchema.safeParse(event).success, true);
  assert.equal(eventSchema.safeParse({ ...event, schemaVersion: 1 }).success, false);
});
