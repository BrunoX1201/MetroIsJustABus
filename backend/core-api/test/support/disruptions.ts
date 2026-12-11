/**
 * Harness of the disruptions acceptance tests (TASK-DIS-06): the core-api on port 0 with a real
 * PostgreSQL schema, the in-memory network (R-21), an injected clock (DD-04), ST1/ST2 with
 * accounts (createTestAccount, R-20) and P1 with a passenger token.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Server } from 'node:http';
import { fileURLToPath } from 'node:url';
import { configureAuth } from '@metro/shared/auth';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { v7 as uuidv7 } from 'uuid';
import { createTestAccount } from './accounts.js';
import { signTestToken } from './auth.js';
import { createTestDatabase, type TestDatabase } from './database.js';
import { fakeNetwork, insertFakeNetworkRows, resetNetwork } from './network.js';

process.env.AUTH_JWT_SECRET ??= randomBytes(32).toString('hex');
configureAuth({ jwtSecret: process.env.AUTH_JWT_SECRET });

export const connectionString = process.env.TEST_DATABASE_URL;
export const skip = !connectionString && !process.env.CI ? 'Set TEST_DATABASE_URL to run PostgreSQL integration tests' : false;

/** A weekday (Monday) in winter time, so Lisbon = UTC (see network.ts). */
export const D = '2026-12-14';
export const D_OTHER = '2026-12-16'; // another weekday outside the AC-01 interval
export const SUNDAY = '2026-12-13';

/** The instant `iso` without milliseconds, as the contract's UtcInstant writes it. */
export const at = (instant: Date | number) => new Date(instant).toISOString().replace('.000Z', 'Z');
export const HOUR = 3_600_000;
export const MINUTE = 60_000;

export interface ApiResponse {
  status: number;
  headers: Headers;
  // Untyped JSON on purpose: the assertions are what check its shape against the AC.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any;
}

export interface Harness {
  db: TestDatabase;
  baseUrl: string;
  /** Instant returned by the service clock; tests move it. */
  clock: { now: Date };
  st1: { accountId: string; token: string };
  st2: { accountId: string; token: string };
  p1: string;
  call(method: string, path: string, options?: { token?: string; key?: string; body?: unknown }): Promise<ApiResponse>;
  counts(): Promise<{ disruptions: number; audit: number; outbox: number }>;
  events(eventType?: string): Promise<{ eventType: string; payload: Record<string, unknown> & { affected: Affected; previousAffected?: Affected } }[]>;
  reset(): Promise<void>;
  close(): Promise<void>;
}

export interface Affected {
  lineIds: string[];
  stopIds: string[];
  tripIds: string[];
}

export const DEFAULT_NOW = new Date(`${D}T07:30:00Z`);

export async function startHarness(prefix: string): Promise<Harness> {
  assert.ok(connectionString, 'TEST_DATABASE_URL is required in CI');
  const db = await createTestDatabase(connectionString, prefix);
  await insertFakeNetworkRows(db.pool);
  const clock = { now: DEFAULT_NOW };
  const { createApp } = await import('../../src/app.js');
  const server: Server = createApp({ pool: db.pool, network: fakeNetwork, now: () => clock.now }).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Invalid test address');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const st1 = await createTestAccount(db.pool, { role: 'staff' });
  const st2 = await createTestAccount(db.pool, { role: 'staff' });
  const p1 = await signTestToken({ sub: uuidv7(), role: 'passenger' });

  return {
    db,
    baseUrl,
    clock,
    st1,
    st2,
    p1,
    call: (method, path, options = {}) => call(baseUrl, method, path, options),
    async counts() {
      const { rows } = await db.pool.query<{ d: number; a: number; o: number }>(
        `SELECT (SELECT count(*) FROM disruptions)::int AS d,
                (SELECT count(*) FROM audit_log WHERE entity = 'disruption')::int AS a,
                (SELECT count(*) FROM outbox_events)::int AS o`,
      );
      return { disruptions: rows[0]!.d, audit: rows[0]!.a, outbox: rows[0]!.o };
    },
    async events(eventType) {
      const { rows } = await db.pool.query<{ envelope: never }>(
        `SELECT envelope FROM outbox_events WHERE $1::text IS NULL OR event_type = $1 ORDER BY created_at, id`,
        [eventType ?? null],
      );
      return rows.map((row) => row.envelope);
    },
    async reset() {
      clock.now = DEFAULT_NOW;
      resetNetwork();
      await db.pool.query(
        `TRUNCATE disruption_operations, disruption_lines, disruption_stops, disruption_trips,
                  disruption_not_served_stops, disruptions, outbox_events, audit_log`,
      );
    },
    async close() {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await db.drop();
    },
  };
}

export async function call(
  baseUrl: string,
  method: string,
  path: string,
  options: { token?: string; key?: string; body?: unknown } = {},
): Promise<ApiResponse> {
  const headers: Record<string, string> = {};
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  if (options.key !== undefined) headers['idempotency-key'] = options.key;
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const text = await response.text();
  let body: unknown = text;
  try {
    body = text ? JSON.parse(text) : undefined;
  } catch {
    // keep the raw text: a non-JSON body fails the assertions that read it
  }
  return { status: response.status, headers: response.headers, body };
}

const contracts = fileURLToPath(new URL('../../../contracts/events/', import.meta.url));
const ajv = new Ajv2020({ strict: true, allErrors: true });
const validators = new Map(
  ['disruption.registered', 'disruption.updated', 'disruption.ended'].map((type) => [
    type,
    ajv.compile(JSON.parse(readFileSync(`${contracts}${type}.v1.schema.json`, 'utf8'))),
  ]),
);

/** Asserts that an event validates against its JSON Schema in backend/contracts/events. */
export function assertValidEvent(event: { eventType: string }): void {
  const validate = validators.get(event.eventType);
  assert.ok(validate, `no schema for ${event.eventType}`);
  assert.ok(validate(event), `event does not match its schema: ${ajv.errorsText(validate.errors)}`);
}

/** Waits until `check` stops throwing, or fails with its last assertion after `timeoutMs`. */
export async function eventually(check: () => Promise<void>, timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      return await check();
    } catch (error) {
      if (Date.now() > deadline) throw error;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
}
