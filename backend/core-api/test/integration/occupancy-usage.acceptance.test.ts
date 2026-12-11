/**
 * Acceptance tests of `occupancy-usage` (TASK-OCC-03): AC-03 to AC-10 and the local part of AC-12 of
 * `.ai/sdd/specs/occupancy-usage/requirements.md` §7, through the HTTP API with a real PostgreSQL.
 * AC-01/AC-02 need the validation writes of `ticket-validation` (TASK-VAL-05) and run in TASK-OCC-06;
 * here the rows of `ticket_validations` and `trip_occupancy` are inserted directly in the setup.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import type { Server } from 'node:http';
import { after, before, beforeEach, test } from 'node:test';
import { configureAuth } from '@metro/shared/auth';
import { UnsecuredJWT } from 'jose';
import type pg from 'pg';
import { v7 as uuidv7 } from 'uuid';
import { createPool } from '../../src/infra/db.js';
import { signTestToken } from '../support/auth.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';

process.env.AUTH_JWT_SECRET ??= randomBytes(32).toString('hex');
const SERVICE_TOKEN = randomBytes(32).toString('hex');
configureAuth({ jwtSecret: process.env.AUTH_JWT_SECRET, serviceToken: SERVICE_TOKEN });

const connectionString = process.env.TEST_DATABASE_URL;
const skip = !connectionString && !process.env.CI ? 'Set TEST_DATABASE_URL to run PostgreSQL integration tests' : false;

const PROBLEMS = 'https://metroisjustabus.example/problems';
const TRIP_1 = uuidv7();
const TRIP_2 = uuidv7();
const TRIP_MISSING = '01900000-0000-7000-8001-202607109999';
const T1 = uuidv7();
const T2 = uuidv7();
const STAFF_1 = uuidv7();
const PASS_1 = uuidv7();
const ITEM_KEYS = [
  'clientTime', 'operationId', 'outcome', 'reason', 'staffAccountId', 'ticketId', 'tripId', 'validatedAt', 'validationId', 'validatorId',
];

let db: TestDatabase;
const servers: Server[] = [];
let baseUrl: string; // capacity 50
let baseUrl500: string; // capacity 500 (AC-03 b)
let staff: string;
let passenger: string;

async function listen(app: { listen: (port: number, host: string) => Server }): Promise<string> {
  const server = app.listen(0, '127.0.0.1');
  servers.push(server);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Invalid test address');
  return `http://127.0.0.1:${address.port}`;
}

async function appUrl(pool: pg.Pool, defaultTripCapacity?: number): Promise<string> {
  const { createApp } = await import('../../src/app.js');
  return listen(createApp({ pool, defaultTripCapacity }));
}

/** A concrete trip as the materialization leaves it: `trips`, its current `trip_versions` row and one passage. */
async function insertTrip(pool: pg.Pool, tripId: string, serviceDate: string): Promise<void> {
  const lineId = uuidv7();
  const scheduleId = uuidv7();
  const versionId = uuidv7();
  const tripVersionId = uuidv7();
  await pool.query(`INSERT INTO lines (id, source_code, line_type, name) VALUES ($1, $2, 'urban', 'Linha OCC')`, [lineId, `L-${tripId}`]);
  await pool.query(
    `INSERT INTO schedule_versions (id, schedule_id, line_id, direction, final_destination, version, day_variant, time_zone, effective_from, published_at)
     VALUES ($1, $2, $3, 'P-S', 'Destino', 1, 'weekday', 'Europe/Lisbon', '2026-01-01', now())`,
    [versionId, scheduleId, lineId],
  );
  await pool.query('INSERT INTO trips (id, line_id, schedule_id, service_date) VALUES ($1, $2, $3, $4)', [tripId, lineId, scheduleId, serviceDate]);
  await pool.query(
    `INSERT INTO trip_versions (id, trip_id, schedule_version_id, line_id, schedule_id, version, service_date, is_current)
     VALUES ($1, $2, $3, $4, $5, 1, $6, true)`,
    [tripVersionId, tripId, versionId, lineId, scheduleId, serviceDate],
  );
  const stopId = uuidv7();
  await pool.query(`INSERT INTO stops (id, source_stop_id, source_code, name) VALUES ($1, $2, $2, 'Paragem OCC')`, [stopId, `S-${tripId}`]);
  await pool.query(
    `INSERT INTO trip_stop_times (id, trip_version_id, stop_id, position, planned_at) VALUES ($1, $2, $3, 1, $4::date + time '08:00')`,
    [uuidv7(), tripVersionId, stopId, serviceDate],
  );
}

before(async () => {
  if (skip) return;
  assert.ok(connectionString, 'TEST_DATABASE_URL is required in CI');
  db = await createTestDatabase(connectionString, 'occ03');
  await insertTrip(db.pool, TRIP_1, '2026-07-10');
  await insertTrip(db.pool, TRIP_2, '2026-07-10');
  baseUrl = await appUrl(db.pool);
  baseUrl500 = await appUrl(db.pool, 500);
  staff = await signTestToken({ sub: STAFF_1, role: 'staff' });
  passenger = await signTestToken({ sub: PASS_1, role: 'passenger' });
});

after(async () => {
  await Promise.all(servers.map((server) => new Promise<void>((resolve) => server.close(() => resolve()))));
  await db?.drop();
});

beforeEach(async () => {
  if (skip) return;
  await db.pool.query('TRUNCATE ticket_validations, trip_occupancy');
});

// ---------------------------------------------------------------------------------------------
// Helpers

interface ApiResponse {
  status: number;
  headers: Headers;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any;
}

async function get(path: string, options: { token?: string; authorization?: string; url?: string } = {}): Promise<ApiResponse> {
  const headers: Record<string, string> = {};
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  if (options.authorization) headers.authorization = options.authorization;
  const response = await fetch(`${options.url ?? baseUrl}${path}`, { headers });
  const text = await response.text();
  let body: unknown = text;
  try {
    body = text ? JSON.parse(text) : undefined;
  } catch {
    // keep the raw text: a non-JSON body fails the assertions that read it
  }
  return { status: response.status, headers: response.headers, body };
}

async function setOccupancy(tripId: string, acceptedValidations: number): Promise<void> {
  await db.pool.query(
    `INSERT INTO trip_occupancy (id, trip_id, accepted_validations) VALUES ($1, $2, $3)
     ON CONFLICT (trip_id) DO UPDATE SET accepted_validations = EXCLUDED.accepted_validations`,
    [uuidv7(), tripId, acceptedValidations],
  );
}

async function insertValidation(v: {
  id?: string; ticketId: string; tripId: string; validatedAt: string; outcome?: 'accepted' | 'rejected'; reason?: string | null;
}): Promise<string> {
  const id = v.id ?? uuidv7();
  const outcome = v.outcome ?? 'accepted';
  await db.pool.query(
    `INSERT INTO ticket_validations
       (id, operation_id, request_hash, ticket_id, trip_id, validator_id, staff_account_id,
        client_time, validated_at, outcome, reason, response_body)
     VALUES ($1, $2, $3, $4, $5, 'VAL-01', $6, $7::timestamptz - interval '1 second', $7, $8, $9, '{"secret":"x"}'::jsonb)`,
    [id, `op-${id}`, 'a'.repeat(64), v.ticketId, v.tripId, STAFF_1, v.validatedAt, outcome, v.reason ?? null],
  );
  return id;
}

function assertProblem(response: ApiResponse, status: number, type?: string): void {
  assert.equal(response.status, status, JSON.stringify(response.body));
  assert.match(response.headers.get('content-type') ?? '', /^application\/problem\+json/);
  assert.equal(response.body.status, status);
  if (type) assert.equal(response.body.type, type);
}

const occupancy = (tripId: string, query = '') => `/v1/trips/${tripId}/occupancy${query}`;

async function badTokens(): Promise<Record<string, string>> {
  const iat = Math.floor(Date.now() / 1000);
  return {
    basic: 'Basic abc',
    garbage: 'Bearer abc',
    'wrong secret': `Bearer ${await signTestToken({ sub: STAFF_1, role: 'staff', secret: randomBytes(32).toString('hex') })}`,
    expired: `Bearer ${await signTestToken({ sub: STAFF_1, role: 'staff', expiresInSeconds: -1 })}`,
    'alg none': `Bearer ${new UnsecuredJWT({ role: 'staff' }).setSubject(STAFF_1).setIssuedAt(iat).setExpirationTime(iat + 900).encode()}`,
    'service token': `Bearer ${SERVICE_TOKEN}`,
  };
}

// ---------------------------------------------------------------------------------------------
// GET /v1/trips/{id}/occupancy

test('should return the exact level boundaries by profile when accepted_validations is set in the database (AC-03)', { skip }, async () => {
  const cases: [string, number, number, string][] = [
    [baseUrl, 50, 0, 'low'], [baseUrl, 50, 24, 'low'], [baseUrl, 50, 25, 'medium'], [baseUrl, 50, 42, 'medium'], [baseUrl, 50, 43, 'high'],
    [baseUrl500, 500, 249, 'low'], [baseUrl500, 500, 250, 'medium'], [baseUrl500, 500, 425, 'medium'], [baseUrl500, 500, 426, 'high'],
  ];
  for (const [url, capacity, count, level] of cases) {
    await setOccupancy(TRIP_1, count);
    const label = `${count}/${capacity}`;
    for (const token of [undefined, passenger]) {
      const response = await get(occupancy(TRIP_1), { token, url });
      assert.equal(response.status, 200, label);
      assert.deepEqual(response.body, { level }, label);
    }
    const response = await get(occupancy(TRIP_1), { token: staff, url });
    assert.equal(response.status, 200, label);
    assert.deepEqual(response.body, { acceptedValidations: count, capacity, level }, label);
  }

  // A new instance with capacity 500 over 43 validations: "low", without touching trip_occupancy.
  await setOccupancy(TRIP_1, 43);
  assert.deepEqual((await get(occupancy(TRIP_1), { token: staff, url: baseUrl500 })).body, { acceptedValidations: 43, capacity: 500, level: 'low' });
  const { rows } = await db.pool.query('SELECT accepted_validations FROM trip_occupancy WHERE trip_id = $1', [TRIP_1]);
  assert.deepEqual(rows, [{ accepted_validations: 43 }]);
});

test('should not clamp above 100% and should filter by profile when accepted_validations is 55 of 50 (AC-04)', { skip }, async () => {
  await setOccupancy(TRIP_1, 55);
  assert.deepEqual((await get(occupancy(TRIP_1), { token: staff })).body, { acceptedValidations: 55, capacity: 50, level: 'high' });
  for (const query of ['', '?role=staff']) {
    for (const token of [undefined, passenger]) {
      const response = await get(occupancy(TRIP_1, query), { token });
      assert.equal(response.status, 200);
      assert.deepEqual(response.body, { level: 'high' });
    }
  }
  for (const [name, authorization] of Object.entries(await badTokens())) {
    const response = await get(occupancy(TRIP_1), { authorization });
    assertProblem(response, 401);
    assert.equal(response.headers.get('www-authenticate'), 'Bearer', name);
  }
});

test('should return 0 and low without creating a row when the trip has no trip_occupancy row (AC-05)', { skip }, async () => {
  assert.deepEqual((await get(occupancy(TRIP_2), { token: staff })).body, { acceptedValidations: 0, capacity: 50, level: 'low' });
  for (const token of [undefined, passenger]) assert.deepEqual((await get(occupancy(TRIP_2), { token })).body, { level: 'low' });
  const { rows } = await db.pool.query('SELECT count(*)::int AS n FROM trip_occupancy WHERE trip_id = $1', [TRIP_2]);
  assert.equal(rows[0].n, 0);
});

test('should return 404 trip-not-found or 400 invalid-id when the trip is missing or the id is not a UUID v7 (AC-06)', { skip }, async () => {
  for (const token of [undefined, passenger, staff]) assertProblem(await get(occupancy(TRIP_MISSING), { token }), 404, `${PROBLEMS}/trip-not-found`);
  for (const id of ['nao-e-uuid', '550e8400-e29b-41d4-a716-446655440000']) {
    assertProblem(await get(occupancy(id), { token: staff }), 400, `${PROBLEMS}/invalid-id`);
  }
});

// ---------------------------------------------------------------------------------------------
// GET /v1/validations

test('should list validations newest first with exact fields and filters when staff asks (AC-07)', { skip }, async () => {
  const auditBefore = (await db.pool.query('SELECT count(*)::int AS n FROM audit_log')).rows[0].n;
  const v1 = await insertValidation({ ticketId: T1, tripId: TRIP_1, validatedAt: '2026-07-10T08:00:00Z' });
  const v2 = await insertValidation({ ticketId: T2, tripId: TRIP_1, validatedAt: '2026-07-10T08:01:00Z' });
  const v3 = await insertValidation({ ticketId: T1, tripId: TRIP_2, validatedAt: '2026-07-10T08:02:00Z', outcome: 'rejected', reason: 'ticket-exhausted' });

  const all = await get('/v1/validations', { token: staff });
  assert.equal(all.status, 200);
  assert.deepEqual(Object.keys(all.body).sort(), ['items', 'nextCursor']);
  assert.equal(all.body.nextCursor, null);
  assert.deepEqual(all.body.items.map((i: { validationId: string }) => i.validationId), [v3, v2, v1]);
  for (const item of all.body.items) assert.deepEqual(Object.keys(item).sort(), ITEM_KEYS);
  assert.deepEqual(all.body.items[0], {
    validationId: v3, operationId: `op-${v3}`, ticketId: T1, tripId: TRIP_2, validatorId: 'VAL-01', staffAccountId: STAFF_1,
    outcome: 'rejected', reason: 'ticket-exhausted', clientTime: '2026-07-10T08:01:59.000Z', validatedAt: '2026-07-10T08:02:00.000Z',
  });
  assert.equal(all.body.items[2].reason, null);

  const ids = async (query: string) => (await get(`/v1/validations?${query}`, { token: staff })).body.items.map((i: { validationId: string }) => i.validationId);
  assert.deepEqual(await ids(`ticketId=${T1}`), [v3, v1]);
  assert.deepEqual(await ids(`tripId=${TRIP_1}`), [v2, v1]);
  assert.deepEqual(await ids('outcome=rejected'), [v3]);
  assert.deepEqual(await ids(`ticketId=${T1}&tripId=${TRIP_1}&outcome=accepted`), [v1]);
  assert.deepEqual((await get(`/v1/validations?ticketId=${uuidv7()}`, { token: staff })).body, { items: [], nextCursor: null });
  assert.equal((await db.pool.query('SELECT count(*)::int AS n FROM audit_log')).rows[0].n, auditBefore);
});

test('should page by keyset cursor with microsecond precision and exact multiples when limit is given (AC-08)', { skip }, async () => {
  // Five records: two with the same validated_at (ids ordered) and two in the same millisecond.
  const sameAt = '2026-07-10T08:00:00.500000Z';
  const [idLow, idHigh] = [uuidv7(), uuidv7()].sort();
  const r1 = await insertValidation({ ticketId: T1, tripId: TRIP_1, validatedAt: '2026-07-10T08:00:01.123456Z' });
  const r2 = await insertValidation({ ticketId: T2, tripId: TRIP_1, validatedAt: '2026-07-10T08:00:01.123100Z' });
  const r3 = await insertValidation({ id: idHigh, ticketId: T2, tripId: TRIP_2, validatedAt: sameAt });
  const r4 = await insertValidation({ id: idLow, ticketId: T1, tripId: TRIP_2, validatedAt: sameAt });
  const r5 = await insertValidation({ ticketId: uuidv7(), tripId: TRIP_1, validatedAt: '2026-07-10T07:00:00Z' });

  const page = (query: string) => get(`/v1/validations?${query}`, { token: staff });
  const idsOf = (r: ApiResponse) => {
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.body.items.map((i: { validationId: string }) => i.validationId);
  };

  const first = await page('limit=2');
  assert.deepEqual(idsOf(first), [r1, r2]);
  assert.notEqual(first.body.nextCursor, null);
  await insertValidation({ ticketId: uuidv7(), tripId: TRIP_1, validatedAt: '2026-07-10T09:00:00Z' }); // newer, after page 1
  const second = await page(`limit=2&cursor=${first.body.nextCursor}`);
  assert.deepEqual(idsOf(second), [r3, r4]);
  const third = await page(`limit=2&cursor=${second.body.nextCursor}`);
  assert.deepEqual(idsOf(third), [r5]);
  assert.equal(third.body.nextCursor, null);

  // Exact multiple: 4 records of T1 and 2 of T2, limit 2 → 2 + 2 and no empty third page.
  await db.pool.query('TRUNCATE ticket_validations');
  // Rejected (already-validated-on-trip): one accepted validation per ticket and trip (DV-01).
  const again = { outcome: 'rejected', reason: 'already-validated-on-trip' } as const;
  for (let minute = 0; minute < 4; minute += 1) await insertValidation({ ticketId: T1, tripId: TRIP_1, validatedAt: `2026-07-10T08:0${minute}:00Z`, ...again });
  for (let minute = 0; minute < 2; minute += 1) await insertValidation({ ticketId: T2, tripId: TRIP_2, validatedAt: `2026-07-10T09:0${minute}:00Z`, ...again });
  const t1First = await page(`ticketId=${T1}&limit=2`);
  const t1Second = await page(`ticketId=${T1}&limit=2&cursor=${t1First.body.nextCursor}`);
  assert.equal(t1First.body.items.length, 2);
  assert.equal(t1Second.body.items.length, 2);
  assert.ok([...t1First.body.items, ...t1Second.body.items].every((i: { ticketId: string }) => i.ticketId === T1));
  assert.equal(t1Second.body.nextCursor, null);

  // Default limit 20 over 25 records.
  for (let n = 0; n < 19; n += 1) await insertValidation({ ticketId: uuidv7(), tripId: TRIP_1, validatedAt: `2026-07-10T10:${String(n).padStart(2, '0')}:00Z` });
  const byDefault = await page('');
  assert.equal(byDefault.body.items.length, 20);
  assert.notEqual(byDefault.body.nextCursor, null);
});

test('should return 401 or 403 when the caller is not authenticated staff (AC-09)', { skip }, async () => {
  await insertValidation({ ticketId: T1, tripId: TRIP_1, validatedAt: '2026-07-10T08:00:00Z' });
  const tokens = await badTokens();
  for (const authorization of [undefined, tokens.garbage, tokens['wrong secret'], tokens.expired, tokens['service token']]) {
    const response = await get('/v1/validations', { authorization });
    assertProblem(response, 401);
    assert.equal(response.headers.get('www-authenticate'), 'Bearer');
  }
  const forbidden = await get('/v1/validations', { token: passenger });
  assertProblem(forbidden, 403);
  assert.match(forbidden.body.type, /forbidden$/);
  assert.equal(forbidden.body.items, undefined);
});

test('should return 400 invalid-request when a query parameter is invalid, repeated, unknown or the cursor does not match (AC-10)', { skip }, async () => {
  for (let minute = 0; minute < 3; minute += 1) {
    await insertValidation({ ticketId: T1, tripId: TRIP_1, validatedAt: `2026-07-10T08:0${minute}:00Z`, outcome: 'rejected', reason: 'already-validated-on-trip' });
  }
  const cursor = (await get(`/v1/validations?ticketId=${T1}&limit=1`, { token: staff })).body.nextCursor;
  assert.ok(cursor);
  const invalid = [
    'ticketId=abc', 'ticketId=', 'tripId=abc', 'tripId=', 'outcome=pending', 'outcome=',
    'limit=0', 'limit=101', 'limit=abc', 'limit=', 'limit=1e2', 'limit=10.5',
    'limit=2&limit=5', 'outcome=accepted&outcome=rejected',
    'cursor=invalido', 'cursor=', `cursor=!!!${cursor}!!!`,
    `ticketId=${T2}&cursor=${cursor}`, `cursor=${cursor}`,
    'offset=0', 'extra=1',
  ];
  for (const query of invalid) {
    const response = await get(`/v1/validations?${query}`, { token: staff });
    assert.equal(response.status, 400, query);
    assertProblem(response, 400, `${PROBLEMS}/invalid-request`);
  }
});

// ---------------------------------------------------------------------------------------------
// AC-12 (a), local part: the X-Trace-Id part is TASK-OCC-06 (R-03).

test('should answer 503 with Retry-After when metro_core is unreachable (AC-12)', { skip }, async () => {
  const deadPool = createPool({ connectionString: 'postgres://nobody:nothing@127.0.0.1:1/none' });
  try {
    const url = await appUrl(deadPool);
    for (const [path, token] of [[occupancy(TRIP_1), undefined], [occupancy(TRIP_1), staff], ['/v1/validations', staff]] as const) {
      const response = await get(path, { token, url });
      assertProblem(response, 503);
      assert.equal(response.headers.get('retry-after'), '5', path);
    }
  } finally {
    await deadPool.end();
  }
});

test('should answer a generic 500 without SQL or table names when the database fails unexpectedly (AC-12)', { skip }, async () => {
  // A schema with no tables: every query fails with 42P01 (undefined_table).
  const url = new URL(connectionString!);
  url.searchParams.set('options', '-c search_path=occ_no_such_schema');
  const brokenPool = createPool({ connectionString: url.toString() });
  try {
    const appBase = await appUrl(brokenPool);
    for (const path of [occupancy(TRIP_1), '/v1/validations']) {
      const response = await get(path, { token: staff, url: appBase });
      assertProblem(response, 500);
      assert.doesNotMatch(JSON.stringify(response.body), /ticket_validations|trip_occupancy|SELECT|relation|stack/i);
    }
  } finally {
    await brokenPool.end();
  }
});
