// TASK-VAL-12 — destructive-to-the-local-stack NFR-2 demo (never run against production).
// Requires a running local container stack, Docker Compose, and seeded concrete trips.
// node scripts/demo/validation-nfr2.mjs
// Optional: VAL_DEMO_BASE_URL=http://127.0.0.1:8080, VAL_DEMO_TRIP_ID=<uuid>.
// The Core is always restarted in finally, including on assertion failures.
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

if (existsSync('.env')) process.loadEnvFile('.env');
const base = (process.env.VAL_DEMO_BASE_URL ?? 'http://127.0.0.1:8080').replace(/\/$/, '');
const parsed = new URL(base);
assert.ok(['127.0.0.1', 'localhost', '::1'].includes(parsed.hostname), 'VAL-12 only supports a LOCAL container stack');
assert.equal(parsed.protocol, 'http:', 'VAL-12 only supports local HTTP');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const key = () => 'val-demo-' + randomUUID();

function compose(...args) {
  const cmd = spawnSync('docker', ['compose', '--profile', 'container', ...args], { encoding: 'utf8' });
  assert.equal(cmd.status, 0, 'docker compose ' + args.join(' ') + ': ' + (cmd.stderr || cmd.error?.message || 'failed'));
  return cmd.stdout.trim();
}
async function call(path, { method = 'GET', body, token, operationKey, timeout = 5000 } = {}) {
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body) headers['Content-Type'] = 'application/json';
  if (operationKey) headers['Idempotency-Key'] = operationKey;
  const response = await fetch(base + path, {
    method, headers, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(timeout),
  });
  const raw = await response.text();
  let data;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = raw; }
  return { status: response.status, headers: response.headers, body: data };
}
function isStatus(result, status, step) {
  assert.equal(result.status, status, step + ': HTTP ' + result.status + ' ' + JSON.stringify(result.body));
  console.log('ok ' + step + ' (' + status + ')');
  return result.body;
}
async function until(description, check, ms = 60_000) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    try { if (await check()) return; } catch { /* recovering */ }
    await sleep(400);
  }
  throw new Error('Timeout waiting for ' + description);
}
async function login(email, password) {
  return isStatus(await call('/api/v1/auth/login', { method: 'POST', body: { email, password } }), 200, 'staff/passenger login').accessToken;
}
async function buy(token, typeId) {
  const purchased = isStatus(await call('/api/v1/ticket-purchases', {
    method: 'POST', token, operationKey: key(), body: { ticketTypeId: typeId },
  }), 201, 'ticket purchase');
  assert.ok(purchased.ticket?.id, 'ticket purchase missing ticket.id');
  return purchased.ticket.id;
}
async function getTripId() {
  if (process.env.VAL_DEMO_TRIP_ID) return process.env.VAL_DEMO_TRIP_ID;
  // Read only: a genuine concrete trip seeded in the local database, never a forecast ID.
  const tripId = compose('exec', '-T', 'postgres', 'psql', '-U', 'metro_core', '-d', 'metro_core',
    '-At', '-c', 'SELECT id FROM trips ORDER BY id LIMIT 1').split('\n').map((x) => x.trim()).find((x) => /^[0-9a-f-]{36}$/i.test(x));
  assert.ok(tripId, 'No concrete trip in local trips table; seed the network or set VAL_DEMO_TRIP_ID');
  return tripId;
}
// Read-only, local PostgreSQL invariant checks. Only generated/validated IDs enter SQL.
function uuidLiteral(value) {
  assert.match(value, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
  return "'" + value + "'::uuid";
}
function operationLiteral(value) {
  assert.match(value, /^val-demo-[0-9a-f-]{36}$/i);
  return "'" + value + "'";
}
function coreScalar(sql) {
  return compose('exec', '-T', 'postgres', 'psql', '-U', 'metro_core', '-d', 'metro_core', '-At', '-c', sql).trim();
}
function ticketSnapshot(ticketId) {
  const value = coreScalar('SELECT status || \'|\' || journeys_used FROM tickets WHERE id = ' + uuidLiteral(ticketId));
  const [status, count] = value.split('|');
  assert.ok(status && /^[0-9]+$/.test(count ?? ''), 'ticket snapshot missing or malformed');
  return { status, journeysUsed: Number(count) };
}
function acceptedOnTrip(tripId) {
  return Number(coreScalar('SELECT COALESCE((SELECT accepted_validations FROM trip_occupancy WHERE trip_id = ' + uuidLiteral(tripId) + '), 0)'));
}
function acceptedForOperation(operationKey) {
  return Number(coreScalar('SELECT count(*) FROM ticket_validations WHERE operation_id = ' + operationLiteral(operationKey) + " AND outcome = 'accepted'"));
}

function validationBody(ticketId, tripId) {
  return { ticketId, tripId, validatorId: 'VAL-DEMO', clientTime: new Date().toISOString() };
}
async function validate(token, body, operationKey) {
  return call('/api/validation/v1/validations', { method: 'POST', token, body, operationKey, timeout: 5000 });
}

console.log('VAL-12: local-only NFR-2 demo; core-api will be stopped and restarted.');
isStatus(await call('/api/health'), 200, 'core health');
isStatus(await call('/api/validation/health'), 200, 'validation-service health');
for (const path of ['/api/v1/internal', '/api/v1/internal/validations']) {
  isStatus(await call(path), 404, 'private route hidden');
}

let { STAFF_EMAIL, STAFF_PASSWORD } = process.env;
if (!STAFF_EMAIL || !STAFF_PASSWORD) {
  STAFF_EMAIL = 'val-demo-' + randomUUID() + '@example.test';
  STAFF_PASSWORD = randomBytes(24).toString('base64url');
  compose('exec', '-T', '-e', 'STAFF_EMAIL=' + STAFF_EMAIL,
    '-e', 'STAFF_PASSWORD=' + STAFF_PASSWORD, 'core-api',
    'node', 'backend/core-api/dist/scripts/create-staff.js');
}
const staff = await login(STAFF_EMAIL, STAFF_PASSWORD);
const passengerEmail = 'val-pass-' + randomUUID() + '@example.test';
const passengerPassword = randomBytes(24).toString('base64url');
isStatus(await call('/api/v1/auth/register', {
  method: 'POST', body: { email: passengerEmail, password: passengerPassword },
}), 201, 'register test passenger');
const passenger = await login(passengerEmail, passengerPassword);
const types = isStatus(await call('/api/v1/ticket-types'), 200, 'catalogue');
const list = Array.isArray(types) ? types : types.items;
const single = list?.find((type) => type.validity?.kind === 'journeys' && type.validity.journeys === 1);
assert.ok(single, 'Seed must include a single-journey ticket type');
const tripId = await getTripId();

const firstTicket = await buy(passenger, single.id);
const firstBody = validationBody(firstTicket, tripId);
const firstKey = key();
const accepted = isStatus(await validate(staff, firstBody, firstKey), 200, 'first accepted validation');
assert.equal(accepted.outcome, 'accepted', 'expected accepted validation');
const replay = await validate(staff, firstBody, firstKey);
assert.equal(replay.headers.get('Idempotency-Replayed'), 'true', 'idempotent replay header missing');
assert.equal(isStatus(replay, 200, 'idempotent replay').validationId, accepted.validationId, 'replay changed validation ID');

const secondTicket = await buy(passenger, single.id);
const secondBody = validationBody(secondTicket, tripId);
const secondKey = key();
const beforeOutage = ticketSnapshot(secondTicket);
assert.deepEqual(beforeOutage, { status: 'issued', journeysUsed: 0 }, 'second ticket must start unconsumed');
const occupancyBefore = acceptedOnTrip(tripId);
assert.equal(acceptedForOperation(secondKey), 0, 'outage operation must not exist before request');
// Mark the stop as attempted before invoking Compose: the command may partially stop Core then fail.
let stopAttempted = false;
try {
  stopAttempted = true;
  compose('stop', 'core-api');
  const start = performance.now();
  const unavailable = await validate(staff, secondBody, secondKey);
  const elapsed = performance.now() - start;
  const problem = isStatus(unavailable, 503, 'core unavailable');
  assert.ok((unavailable.headers.get('Content-Type') ?? '').startsWith('application/problem+json'), 'expected Problem Details content type');
  assert.equal(problem?.status, 503, '503 must have a Problem Details status');
  assert.ok(elapsed <= 3500, 'NFR-2 response took ' + elapsed.toFixed(1) + ' ms (>3500 ms)');
  assert.ok(Number(unavailable.headers.get('Retry-After')) >= 1, '503 must include Retry-After');
  assert.deepEqual(ticketSnapshot(secondTicket), beforeOutage, 'outage must not consume the ticket');
  assert.equal(acceptedForOperation(secondKey), 0, 'outage must not commit an accepted validation');
  assert.equal(acceptedOnTrip(tripId), occupancyBefore, 'outage must not increment occupancy');
  console.log('ok outage state unchanged; 503 response time ' + elapsed.toFixed(1) + 'ms');
} finally {
  if (stopAttempted) compose('start', 'core-api');
}
await until('core health after restart', async () => (await call('/api/health')).status === 200);
// Recovery is a NEW operation, not a replay of an outage request with unknown outcome.
const recoveredKey = key();
const recoveredResponse = await validate(staff, validationBody(secondTicket, tripId), recoveredKey);
const recovered = isStatus(recoveredResponse, 200, 'first NEW validation after recovery');
assert.equal(recoveredResponse.headers.get('Idempotency-Replayed'), null, 'first recovery decision must not be a replay');
assert.equal(recovered.outcome, 'accepted', 'recovery must accept the first valid new request');
assert.deepEqual(ticketSnapshot(secondTicket), { status: 'exhausted', journeysUsed: 1 }, 'recovery must consume exactly once');
assert.equal(acceptedForOperation(secondKey), 0, 'outage key must have zero committed acceptances');
assert.equal(acceptedForOperation(recoveredKey), 1, 'recovery key must have exactly one accepted validation');
assert.equal(acceptedOnTrip(tripId), occupancyBefore + 1, 'recovery must increment occupancy exactly once');
console.log('PASS VAL-12 (outage zero consumption, new recovery operation, single increment and earlier idempotent replay)');
