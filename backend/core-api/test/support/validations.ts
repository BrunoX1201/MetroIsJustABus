/**
 * Shared test harness and JSON Schema (Ajv2020) validators for `ticket-validation` on `core-api`
 * (TASK-VAL-04; `.ai/sdd/specs/ticket-validation/requirements.md` §7, `design.md` §3.2, §4, §8).
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Server } from 'node:http';
import { fileURLToPath } from 'node:url';
import { configureAuth } from '@metro/shared/auth';
import { configureProblem } from '@metro/shared/problem';
import { Ajv2020, type ValidateFunction } from 'ajv/dist/2020.js';
import type pg from 'pg';
import { v7 as uuidv7 } from 'uuid';
import { createTestAccount } from './accounts.js';
import { signTestToken } from './auth.js';
import { createTestDatabase, type TestDatabase } from './database.js';
import { insertFakeNetworkRows, L1, T1, T2 } from './network.js';

export const connectionString = process.env.TEST_DATABASE_URL;
export const skip =
  !connectionString && !process.env.CI
    ? 'Set TEST_DATABASE_URL to run PostgreSQL integration tests'
    : false;

// Common test data (`.ai/sdd/specs/ticket-validation/requirements.md` §7).
export const TRIP_1 = '01900000-0000-7000-8001-202607100100';
export const TRIP_2 = '01900000-0000-7000-8001-202607100200';
export const TRIP_MISSING = '01900000-0000-7000-8001-202607109999';
export const VALIDATOR = 'VAL-01';
export const T0 = new Date('2026-07-10T08:00:00.000Z');
export const CLIENT_T0 = '2026-07-10T08:00:00Z';
export const CLIENT_T0_NORMALIZED = '2026-07-10T08:00:00.000Z';
export const MINUTE_MS = 60_000;
export const HOUR_MS = 3_600_000;
export const DAY_MINUTES = 1440;

// Seeded ticket type IDs (migrations/001_ticketing.sql, FD-03).
const T_SINGLE_TYPE = '01938a52-7c00-7000-8000-000000000001';
const T_DAY_TYPE = '01938a52-7c00-7000-8000-000000000002';
const DEFAULT_PASSENGER_ID = '01938a70-0000-7000-8000-0000000000a1';

export const PROBLEMS = 'https://metroisjustabus.example/problems';
export const TRACE_ID_PATTERN = /^(?!0{32}$)[0-9a-f]{32}$/;
export const UUID_V7_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function keyFor(n: number): string {
  return `val-op-k${String(n).padStart(2, '0')}`;
}

export interface ApiResponse {
  status: number;
  headers: Headers;
  // Untyped JSON on purpose: the assertions check its shape against the ACs and JSON Schemas.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any;
}

export interface TicketSeed {
  kind: 'journeys' | 'duration';
  journeys?: number;
  status: 'issued' | 'active' | 'exhausted';
  journeysUsed?: number;
  activatedAt?: Date;
  expiresAt?: Date;
}

export interface CoreValidationHarness {
  db: TestDatabase;
  baseUrl: string;
  jwtSecret: string;
  serviceToken: string;
  clock: { now: Date };
  staff1: { accountId: string; token: string };
  staff2: { accountId: string; token: string };
  staffOrphan: { accountId: string; token: string };
  pass1: { accountId: string; token: string };
  callInternal(options?: {
    token?: string | null;
    key?: string;
    traceId?: string;
    body?: unknown;
    url?: string;
  }): Promise<ApiResponse>;
  insertTicket(seed: TicketSeed): Promise<string>;
  getTicket(ticketId: string): Promise<{
    status: string;
    journeys_used: number;
    activated_at: Date | null;
    expires_at: Date | null;
  }>;
  getOccupancy(tripId: string): Promise<number>;
  getValidations(operationId?: string): Promise<Array<{
    id: string;
    operation_id: string;
    ticket_id: string;
    trip_id: string;
    validator_id: string;
    staff_account_id: string;
    client_time: Date;
    validated_at: Date;
    outcome: string;
    reason: string | null;
    response_body: unknown;
  }>>;
  getAuditRows(entityId?: string): Promise<Array<{
    actor_id: string;
    action: string;
    entity: string;
    entity_id: string;
    after: unknown;
  }>>;
  reset(): Promise<void>;
  close(): Promise<void>;
}

export async function callJson(
  url: string,
  method: string,
  path: string,
  options: { token?: string | null; key?: string; traceId?: string; body?: unknown } = {},
): Promise<ApiResponse> {
  const headers: Record<string, string> = {};
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  if (options.key !== undefined) headers['idempotency-key'] = options.key;
  if (options.traceId !== undefined) headers['x-trace-id'] = options.traceId;
  if (options.body !== undefined) headers['content-type'] = 'application/json';

  const response = await fetch(`${url}${path}`, {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const text = await response.text();
  let body: unknown = text;
  try {
    body = text ? JSON.parse(text) : undefined;
  } catch {
    // Keep raw text so assertions surface non-JSON failures clearly.
  }
  return { status: response.status, headers: response.headers, body };
}

export function assertProblem(response: ApiResponse, status: number, typeSuffix?: string, label = ''): void {
  const prefix = label ? `${label}: ` : '';
  assert.equal(response.status, status, `${prefix}expected HTTP ${status}, got ${response.status} (${JSON.stringify(response.body)})`);
  assert.match(response.headers.get('content-type') ?? '', /^application\/problem\+json/, `${prefix}expected application/problem+json`);
  assert.equal(response.body?.status, status, `${prefix}problem.status mismatch`);
  if (typeSuffix) {
    assert.equal(response.body?.type, `${PROBLEMS}/${typeSuffix}`, `${prefix}expected problem type ${typeSuffix}`);
  }
}

export async function insertTicketRow(pool: pg.Pool, seed: TicketSeed): Promise<string> {
  const purchaseId = uuidv7();
  const ticketId = uuidv7();
  const typeId = seed.kind === 'journeys' ? T_SINGLE_TYPE : T_DAY_TYPE;
  const priceCents = seed.kind === 'journeys' ? 200 : 550;
  const name = seed.kind === 'journeys' ? 'Bilhete simples' : 'Passe diário';

  await pool.query(
    `INSERT INTO ticket_purchases
       (id, passenger_id, idempotency_key, request_hash, ticket_type_id, ticket_type_version,
        amount_cents, currency, payment_method, payment_status)
     VALUES ($1, $2, $3, $4, $5, 1, $6, 'EUR', 'simulated', 'approved')`,
    [purchaseId, DEFAULT_PASSENGER_ID, `seed-${ticketId}`, 'c'.repeat(64), typeId, priceCents],
  );
  await pool.query(
    `INSERT INTO tickets
       (id, passenger_id, purchase_id, ticket_type_id, ticket_type_version, name, price_paid_cents, currency,
        validity_kind, journeys, duration_minutes, status, journeys_used, activated_at, expires_at, purchased_at)
     VALUES ($1, $2, $3, $4, 1, $5, $6, 'EUR', $7, $8, $9, $10, $11, $12, $13, $14)`,
    [
      ticketId,
      DEFAULT_PASSENGER_ID,
      purchaseId,
      typeId,
      name,
      priceCents,
      seed.kind,
      seed.kind === 'journeys' ? (seed.journeys ?? 1) : null,
      seed.kind === 'duration' ? DAY_MINUTES : null,
      seed.status,
      seed.journeysUsed ?? 0,
      seed.activatedAt ?? null,
      seed.expiresAt ?? null,
      new Date(T0.getTime() - 24 * HOUR_MS),
    ],
  );
  return ticketId;
}

export async function startCoreValidationHarness(prefix: string): Promise<CoreValidationHarness> {
  assert.ok(connectionString, 'TEST_DATABASE_URL is required in CI');

  const previousJwtSecret = process.env.AUTH_JWT_SECRET;
  const previousServiceToken = process.env.SERVICE_TOKEN;
  const jwtSecret = randomBytes(32).toString('hex');
  const serviceToken = randomBytes(32).toString('hex');
  process.env.AUTH_JWT_SECRET = jwtSecret;
  process.env.SERVICE_TOKEN = serviceToken;
  configureAuth({ jwtSecret, serviceToken });
  configureProblem({ publicPathPrefix: '/api' });

  const db = await createTestDatabase(connectionString, prefix);
  await insertFakeNetworkRows(db.pool);
  await db.pool.query(
    `INSERT INTO trips (id, line_id, schedule_id, service_date)
     VALUES ($1, $3, $4, '2026-07-10'), ($2, $3, $5, '2026-07-10')`,
    [TRIP_1, TRIP_2, L1, T1, T2],
  );

  const staff1 = await createTestAccount(db.pool, { role: 'staff' });
  const staff2 = await createTestAccount(db.pool, { role: 'staff' });
  const staffOrphanId = uuidv7();
  const staffOrphan = {
    accountId: staffOrphanId,
    token: await signTestToken({ sub: staffOrphanId, role: 'staff', secret: jwtSecret }),
  };
  const pass1Id = uuidv7();
  const pass1 = {
    accountId: pass1Id,
    token: await signTestToken({ sub: pass1Id, role: 'passenger', secret: jwtSecret }),
  };

  const clock = { now: new Date(T0.getTime()) };
  const { createApp } = await import('../../src/app.js');
  const server: Server = createApp({ pool: db.pool, now: () => clock.now }).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Invalid test server address');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  return {
    db,
    baseUrl,
    jwtSecret,
    serviceToken,
    clock,
    staff1,
    staff2,
    staffOrphan,
    pass1,
    callInternal(options = {}) {
      const token = options.token === undefined ? serviceToken : options.token;
      return callJson(options.url ?? baseUrl, 'POST', '/v1/internal/validations', {
        token,
        key: options.key,
        traceId: options.traceId,
        body: options.body,
      });
    },
    insertTicket(seed) {
      return insertTicketRow(db.pool, seed);
    },
    async getTicket(ticketId) {
      const { rows } = await db.pool.query<{
        status: string;
        journeys_used: number;
        activated_at: Date | null;
        expires_at: Date | null;
      }>('SELECT status, journeys_used, activated_at, expires_at FROM tickets WHERE id = $1', [ticketId]);
      assert.equal(rows.length, 1, `expected ticket ${ticketId} to exist`);
      return rows[0]!;
    },
    async getOccupancy(tripId) {
      const { rows } = await db.pool.query<{ accepted_validations: number }>(
        'SELECT accepted_validations FROM trip_occupancy WHERE trip_id = $1',
        [tripId],
      );
      return rows[0]?.accepted_validations ?? 0;
    },
    async getValidations(operationId) {
      const { rows } = await db.pool.query<{
        id: string;
        operation_id: string;
        ticket_id: string;
        trip_id: string;
        validator_id: string;
        staff_account_id: string;
        client_time: Date;
        validated_at: Date;
        outcome: string;
        reason: string | null;
        response_body: unknown;
      }>(
        `SELECT id, operation_id, ticket_id, trip_id, validator_id, staff_account_id,
                client_time, validated_at, outcome, reason, response_body
           FROM ticket_validations
          WHERE $1::text IS NULL OR operation_id = $1
          ORDER BY created_at, id`,
        [operationId ?? null],
      );
      return rows;
    },
    async getAuditRows(entityId) {
      const { rows } = await db.pool.query<{
        actor_id: string;
        action: string;
        entity: string;
        entity_id: string;
        after: unknown;
      }>(
        `SELECT actor_id, action, entity, entity_id, after
           FROM audit_log
          WHERE $1::uuid IS NULL OR entity_id = $1
          ORDER BY at, id`,
        [entityId ?? null],
      );
      return rows;
    },
    async reset() {
      clock.now = new Date(T0.getTime());
      await db.pool.query('TRUNCATE ticket_validations, trip_occupancy, tickets, ticket_purchases, audit_log');
    },
    async close() {
      try {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      } finally {
        await db.drop();
        if (previousJwtSecret === undefined) delete process.env.AUTH_JWT_SECRET;
        else process.env.AUTH_JWT_SECRET = previousJwtSecret;
        if (previousServiceToken === undefined) delete process.env.SERVICE_TOKEN;
        else process.env.SERVICE_TOKEN = previousServiceToken;
      }
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Contract schema validators (Ajv2020 strict + manual uuid/date-time formats; DD-07, R-06)

const UUID_FORMAT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_TIME_FORMAT =
  /^(\d{4})-(\d{2})-(\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(?:[Zz]|[+-](\d{2}):(\d{2}))$/;

export function isValidIsoDateTime(value: string): boolean {
  const match = DATE_TIME_FORMAT.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  if (month < 1 || month > 12 || day < 1 || hour > 23 || minute > 59 || second > 59) return false;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day > daysInMonth) return false;
  if (match[7] !== undefined && match[8] !== undefined) {
    const tzHour = Number(match[7]);
    const tzMinute = Number(match[8]);
    if (tzHour > 23 || tzMinute > 59) return false;
  }
  return !Number.isNaN(Date.parse(value));
}

const schemasDir = fileURLToPath(new URL('../../../contracts/openapi/schemas/ticket-validation/', import.meta.url));

function loadSchema(filename: string): Record<string, unknown> {
  return JSON.parse(readFileSync(`${schemasDir}${filename}`, 'utf8')) as Record<string, unknown>;
}

export interface TicketValidationContractValidators {
  ajv: Ajv2020;
  internalRequest: ValidateFunction;
  result: ValidateFunction;
  problem: ValidateFunction;
  headers: {
    idempotencyKey: ValidateFunction;
    traceId: ValidateFunction;
    idempotencyReplayed: ValidateFunction;
    retryAfter: ValidateFunction;
    wwwAuthenticate: ValidateFunction;
  };
  assertValid(validator: ValidateFunction, data: unknown, label: string): void;
}

export function createCoreContractValidators(): TicketValidationContractValidators {
  const ajv = new Ajv2020({ strict: true, allErrors: true });
  ajv.addFormat('uuid', UUID_FORMAT);
  ajv.addFormat('date-time', isValidIsoDateTime);

  const headersSchema = loadSchema('headers.schema.json');
  const headersId = String(headersSchema.$id);
  ajv.addSchema(headersSchema);

  return {
    ajv,
    internalRequest: ajv.compile(loadSchema('internal-validation-request.schema.json')),
    result: ajv.compile(loadSchema('validation-result.schema.json')),
    problem: ajv.compile(loadSchema('problem.schema.json')),
    headers: {
      idempotencyKey: ajv.compile({ $ref: `${headersId}#/$defs/idempotencyKey` }),
      traceId: ajv.compile({ $ref: `${headersId}#/$defs/traceId` }),
      idempotencyReplayed: ajv.compile({ $ref: `${headersId}#/$defs/idempotencyReplayed` }),
      retryAfter: ajv.compile({ $ref: `${headersId}#/$defs/retryAfter` }),
      wwwAuthenticate: ajv.compile({ $ref: `${headersId}#/$defs/wwwAuthenticate` }),
    },
    assertValid(validator, data, label) {
      assert.ok(
        validator(data),
        `${label} does not match JSON Schema: ${ajv.errorsText(validator.errors)} (value=${JSON.stringify(data)})`,
      );
    },
  };
}
