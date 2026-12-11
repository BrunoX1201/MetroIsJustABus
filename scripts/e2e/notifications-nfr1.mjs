// System test of NFR-1 (notifications AC-16, TASK-NOT-13) and the end-to-end disruptions flow:
// staff registers a delay (201) -> outbox -> RabbitMQ -> notification-service -> passenger inbox.
//
//   node scripts/e2e/notifications-nfr1.mjs
//
// E2E_BASE_URL   frontend origin (default http://127.0.0.1:8080, the `container` profile; `npm run dev` is :5173)
// E2E_OUTAGE     `on` (default): stops the notification-service with `docker compose stop` while the delay is
//                registered, then starts it again. Needs the `container` profile: under `npm run dev` stopping one
//                app stops them all, so there use E2E_OUTAGE=off (flow only).
// CORE_DATABASE_URL  when set, the event is published again (outbox `published_at = NULL`) to check that a
//                redelivery does not create a second notification.
// STAFF_EMAIL / STAFF_PASSWORD  the staff account (`npm run create-staff --workspace backend/core-api`); read from .env.
//                Without them the scenario needs the local `container` stack (E2E_COMPOSE=on, as in the CI
//                `container-smoke` job) and creates a throwaway staff account there; otherwise it is skipped.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { randomBytes, randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';

if (existsSync('.env')) process.loadEnvFile('.env');

const host = process.env.FRONTEND_BIND_ADDRESS && process.env.FRONTEND_BIND_ADDRESS !== '0.0.0.0'
  ? process.env.FRONTEND_BIND_ADDRESS : '127.0.0.1';
const base = (process.env.E2E_BASE_URL || `http://${host}:8080`).replace(/\/$/, '');
const core = `${base}/api`;
const notifications = `${base}/api/notifications`;
const ownsStack = process.env.E2E_COMPOSE === 'on';
const outage = process.env.E2E_OUTAGE !== 'off';
// Line U1 of the Metrobus seed (backend/core-api/seed/metrobus).
const lineId = process.env.E2E_LINE_ID || '01900000-0000-7000-8000-000000000101';

const key = () => `e2e-${randomUUID()}`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function call(url, { token, body, method = body ? 'POST' : 'GET', idempotent = false } = {}) {
  const headers = { accept: 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  if (body) headers['content-type'] = 'application/json';
  if (idempotent) headers['idempotency-key'] = key();
  const response = await fetch(url, {
    method, headers, body: body && JSON.stringify(body), signal: AbortSignal.timeout(5000),
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

function expect(result, status, what) {
  assert.equal(result.status, status, `${what}: HTTP ${result.status} ${JSON.stringify(result.body)}`);
  console.log(`ok  ${what}: ${status}`);
  return result.body;
}

async function login(email, password) {
  return expect(await call(`${core}/v1/auth/login`, { body: { email, password } }), 200, `login ${email}`).accessToken;
}

function compose(...args) {
  const run = spawnSync('docker', ['compose', '--profile', 'container', ...args], { stdio: 'inherit' });
  assert.equal(run.status, 0, `docker compose ${args.join(' ')} failed`);
}

async function until(what, check, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      if (await check()) return;
    } catch { /* not ready yet */ }
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
    await sleep(500);
  }
}

async function inbox(token, disruptionId) {
  const page = expect(await call(`${notifications}/v1/notifications?limit=100`, { token }), 200, 'passenger inbox');
  return page.items.filter((item) => item.disruptionId === disruptionId);
}

let { STAFF_EMAIL, STAFF_PASSWORD } = process.env;
if (!(STAFF_EMAIL && STAFF_PASSWORD)) {
  if (!ownsStack) {
    // The development VM runs this from system-tests without staff credentials or control of the stack.
    console.log('SKIP notifications-nfr1: needs STAFF_EMAIL/STAFF_PASSWORD or E2E_COMPOSE=on (local container stack)');
    process.exit(0);
  }
  STAFF_EMAIL = `staff-e2e-${randomUUID()}@example.com`;
  STAFF_PASSWORD = randomBytes(18).toString('base64url');
  compose('exec', '-T', '-e', `STAFF_EMAIL=${STAFF_EMAIL}`, '-e', `STAFF_PASSWORD=${STAFF_PASSWORD}`,
    'core-api', 'node', 'backend/core-api/dist/scripts/create-staff.js');
}
if (outage && !ownsStack && !existsSync('.env')) {
  console.log('SKIP notifications-nfr1: the outage needs the local container stack (E2E_COMPOSE=on or a .env)');
  process.exit(0);
}
const staff = await login(STAFF_EMAIL, STAFF_PASSWORD);

const passengerEmail = `p1-${randomUUID()}@example.test`;
const passengerPassword = randomUUID();
expect(await call(`${core}/v1/auth/register`, { body: { email: passengerEmail, password: passengerPassword } }), 201,
  'register passenger P1');
const passenger = await login(passengerEmail, passengerPassword);

expect(await call(`${notifications}/v1/subscriptions`, {
  token: passenger, idempotent: true, body: { targetType: 'line', targetId: lineId },
}), 201, 'P1 subscribes to line U1');

if (outage) {
  compose('stop', 'notification-service');
  const health = await fetch(`${notifications}/health`, { signal: AbortSignal.timeout(5000) }).catch(() => null);
  assert.ok(!health?.ok, 'notification-service still answers after stop');
  console.log(`ok  notification-service stopped (health: ${health ? health.status : 'no answer'})`);
}

// The queries that exist in the Core today; lines, trips and ticket validation are not implemented yet.
expect(await call(`${core}/v1/ticket-types`), 200, 'query ticket types');
expect(await call(`${core}/v1/disruptions`), 200, 'query disruptions');
expect(await call(`${core}/v1/me/tickets`, { token: passenger }), 200, 'query P1 tickets');

const disruption = expect(await call(`${core}/v1/disruptions`, {
  token: staff, idempotent: true,
  body: { type: 'delay', lineIds: [lineId], startsAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'), delayMinutes: 10,
    description: 'Teste de sistema NFR-1.' },
}), 201, 'staff registers a delay on U1');

if (outage) {
  await sleep(3000); // the relay publishes while the consumer is down; the event waits in the queue
  compose('start', 'notification-service');
  await until('notification-service health', async () => (await fetch(`${notifications}/health`)).ok);
  console.log('ok  notification-service started again');
}

await until('the notification in the inbox', async () => (await inbox(passenger, disruption.id)).length > 0);

if (process.env.CORE_DATABASE_URL) {
  const { default: pg } = await import('pg');
  const client = new pg.Client({ connectionString: process.env.CORE_DATABASE_URL });
  await client.connect();
  try {
    const where = `envelope->'payload'->>'disruptionId' = $1`;
    const { rowCount } = await client.query(`UPDATE outbox_events SET published_at = NULL WHERE ${where}`, [disruption.id]);
    assert.equal(rowCount, 1, 'expected one outbox event for the delay');
    await until('the event to be published again', async () =>
      (await client.query(`SELECT 1 FROM outbox_events WHERE ${where} AND published_at IS NOT NULL`, [disruption.id])).rowCount === 1);
    console.log('ok  event published again (redelivery)');
    await sleep(3000); // give the consumer time to process the duplicate
  } finally {
    await client.end();
  }
}

const items = await inbox(passenger, disruption.id);
assert.equal(items.length, 1, `expected exactly 1 notification, got ${items.length}`);
console.log(`ok  P1 has exactly 1 notification: "${items[0].title}"`);

expect(await call(`${core}/v1/disruptions/${disruption.id}/end`, {
  token: staff, idempotent: true, body: { expectedVersion: disruption.version },
}), 200, 'staff ends the delay');
console.log(`PASS (outage: ${outage ? 'on' : 'off'}, redelivery: ${process.env.CORE_DATABASE_URL ? 'on' : 'off'})`);
