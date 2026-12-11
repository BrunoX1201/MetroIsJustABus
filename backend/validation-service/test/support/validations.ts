/**
 * Shared test harness, Core HTTP boundary double (port 0) and Ajv2020 contract validators for
 * `ticket-validation` on `validation-service` (TASK-VAL-04; `requirements.md` §7, `design.md` §3.1, §4, §8).
 *
 * Uses real PostgreSQL (`metro_validation` via `createTestDatabase`) and a local HTTP double only
 * at the external `core-api` boundary (`POST /v1/internal/validations`). Restores `process.env`
 * cleanly on close.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import http, { type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { Socket } from 'node:net';
import { fileURLToPath } from 'node:url';
import { configureAuth, signTestToken } from '@metro/shared/auth';
import { configureProblem } from '@metro/shared/problem';
import { Ajv2020, type ValidateFunction } from 'ajv/dist/2020.js';
import { v7 as uuidv7 } from 'uuid';
import { createTestDatabase, resolveValidationDatabaseUrl, type TestDatabase } from './database.js';

export const connectionString = resolveValidationDatabaseUrl();
export const skip =
  !connectionString && !process.env.CI
    ? 'Set TEST_VALIDATION_DATABASE_URL or TEST_DATABASE_URL to run PostgreSQL integration tests'
    : false;

// Common test data (`.ai/sdd/specs/ticket-validation/requirements.md` §7).
export const TRIP_1 = '01900000-0000-7000-8001-202607100100';
export const TRIP_2 = '01900000-0000-7000-8001-202607100200';
export const TRIP_MISSING = '01900000-0000-7000-8001-202607109999';
export const VALIDATOR = 'VAL-01';
export const T0 = '2026-07-10T08:00:00.000Z';
export const CLIENT_T0 = '2026-07-10T08:00:00Z';
export const CLIENT_T0_NORMALIZED = '2026-07-10T08:00:00.000Z';

export const PROBLEMS = 'https://metroisjustabus.example/problems';
export const TRACE_ID_PATTERN = /^(?!0{32}$)[0-9a-f]{32}$/;

export function keyFor(n: number): string {
  return `val-op-k${String(n).padStart(2, '0')}`;
}

export interface ApiResponse {
  status: number;
  headers: Headers;
  // Untyped JSON on purpose: the assertions verify its exact shape against the ACs and schemas.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any;
}

export interface CapturedCoreRequest {
  method: string;
  url: string;
  headers: http.IncomingHttpHeaders;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any;
}

export type CoreDoubleHandler = (
  request: IncomingMessage,
  response: ServerResponse,
  captured: CapturedCoreRequest,
) => void | Promise<void>;

export interface CoreDouble {
  baseUrl: string;
  calls: CapturedCoreRequest[];
  setHandler(handler: CoreDoubleHandler): void;
  reset(): void;
  close(): Promise<void>;
}

export interface ValidationAttemptRow {
  id: string;
  operation_id: string;
  request_hash: string;
  ticket_id: string;
  trip_id: string;
  validator_id: string;
  staff_account_id: string;
  client_time: Date;
  attempt_count: number;
  status: string;
  last_http_status: number | null;
  last_validation_id: string | null;
  last_outcome: string | null;
  last_reason: string | null;
  last_trace_id: string;
  created_at: Date;
  updated_at: Date;
}

export interface ValidationServiceHarness {
  db: TestDatabase;
  baseUrl: string;
  core: CoreDouble;
  jwtSecret: string;
  serviceToken: string;
  staff1: { accountId: string; token: string };
  staff2: { accountId: string; token: string };
  staffOrphan: { accountId: string; token: string };
  pass1: { accountId: string; token: string };
  callPublic(options?: {
    token?: string | null;
    key?: string;
    traceId?: string;
    body?: unknown;
    url?: string;
  }): Promise<ApiResponse>;
  getAttempt(operationId: string): Promise<ValidationAttemptRow | undefined>;
  countAttempts(): Promise<number>;
  reset(): Promise<void>;
  close(): Promise<void>;
}

export function buildAcceptedResult(overrides: {
  validationId?: string;
  ticketId: string;
  tripId?: string;
  validatorId?: string;
  clientTime?: string;
  validatedAt?: string;
  ticketStatus?: 'active' | 'exhausted';
  journeysUsed?: number;
  activatedAt?: string;
  expiresAt?: string | null;
}) {
  const validatedAt = overrides.validatedAt ?? T0;
  return {
    validationId: overrides.validationId ?? uuidv7(),
    outcome: 'accepted' as const,
    reason: null,
    ticketId: overrides.ticketId.toLowerCase(),
    tripId: (overrides.tripId ?? TRIP_1).toLowerCase(),
    validatorId: overrides.validatorId ?? VALIDATOR,
    clientTime: new Date(overrides.clientTime ?? CLIENT_T0).toISOString(),
    validatedAt,
    ticket: {
      id: overrides.ticketId.toLowerCase(),
      status: overrides.ticketStatus ?? 'exhausted',
      journeysUsed: overrides.journeysUsed ?? 1,
      activatedAt: overrides.activatedAt ?? validatedAt,
      expiresAt: overrides.expiresAt === undefined ? null : overrides.expiresAt,
    },
  };
}

export function buildRejectedResult(overrides: {
  validationId?: string;
  reason: 'already-validated-on-trip' | 'ticket-not-found' | 'ticket-exhausted' | 'ticket-expired';
  ticketId: string;
  tripId?: string;
  validatorId?: string;
  clientTime?: string;
  validatedAt?: string;
}) {
  return {
    validationId: overrides.validationId ?? uuidv7(),
    outcome: 'rejected' as const,
    reason: overrides.reason,
    ticketId: overrides.ticketId.toLowerCase(),
    tripId: (overrides.tripId ?? TRIP_1).toLowerCase(),
    validatorId: overrides.validatorId ?? VALIDATOR,
    clientTime: new Date(overrides.clientTime ?? CLIENT_T0).toISOString(),
    validatedAt: overrides.validatedAt ?? T0,
    ticket: null,
  };
}

export function sendCoreJson(
  response: ServerResponse,
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): void {
  const contentType = headers['content-type'] ?? (status >= 400 ? 'application/problem+json' : 'application/json');
  response.writeHead(status, { ...headers, 'content-type': contentType });
  response.end(JSON.stringify(body));
}

function defaultCoreHandler(
  _request: IncomingMessage,
  response: ServerResponse,
  captured: CapturedCoreRequest,
): void {
  const traceId = typeof captured.headers['x-trace-id'] === 'string'
    ? captured.headers['x-trace-id']
    : '4bf92f3577b34da6a3ce929d0e0e4736';
  const payload = captured.body as {
    ticketId?: string;
    tripId?: string;
    validatorId?: string;
    clientTime?: string;
  };
  sendCoreJson(
    response,
    200,
    buildAcceptedResult({
      ticketId: payload.ticketId ?? uuidv7(),
      tripId: payload.tripId ?? TRIP_1,
      validatorId: payload.validatorId ?? VALIDATOR,
      clientTime: payload.clientTime ?? CLIENT_T0,
    }),
    { 'x-trace-id': traceId },
  );
}

async function startCoreDouble(): Promise<CoreDouble> {
  const calls: CapturedCoreRequest[] = [];
  const sockets = new Set<Socket>();
  let handler: CoreDoubleHandler = defaultCoreHandler;

  const server = http.createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      let body: unknown = raw;
      try {
        body = raw ? JSON.parse(raw) : undefined;
      } catch {
        // Keep raw text for debugging.
      }
      const captured: CapturedCoreRequest = {
        method: request.method ?? 'GET',
        url: request.url ?? '/',
        headers: request.headers,
        body,
      };
      calls.push(captured);
      void Promise.resolve(handler(request, response, captured)).catch((error) => {
        if (!response.headersSent) {
          sendCoreJson(response, 500, {
            type: `${PROBLEMS}/internal-error`,
            title: 'Internal error',
            status: 500,
            detail: String(error),
          });
        }
      });
    });
  });

  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Invalid core double address');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  return {
    baseUrl,
    calls,
    setHandler(next) {
      handler = next;
    },
    reset() {
      calls.length = 0;
      handler = defaultCoreHandler;
    },
    async close() {
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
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

export async function startValidationServiceHarness(prefix: string): Promise<ValidationServiceHarness> {
  assert.ok(connectionString, 'TEST_VALIDATION_DATABASE_URL or TEST_DATABASE_URL is required in CI');

  const previousEnv = {
    AUTH_JWT_SECRET: process.env.AUTH_JWT_SECRET,
    SERVICE_TOKEN: process.env.SERVICE_TOKEN,
    CORE_API_URL: process.env.CORE_API_URL,
    CORE_TIMEOUT_MS: process.env.CORE_TIMEOUT_MS,
  };

  const core = await startCoreDouble();
  const jwtSecret = randomBytes(32).toString('hex');
  const serviceToken = randomBytes(32).toString('hex');

  process.env.AUTH_JWT_SECRET = jwtSecret;
  process.env.SERVICE_TOKEN = serviceToken;
  process.env.CORE_API_URL = core.baseUrl;
  process.env.CORE_TIMEOUT_MS = '3000';
  configureAuth({ jwtSecret, serviceToken });
  configureProblem({ publicPathPrefix: '/api/validation' });

  const db = await createTestDatabase(connectionString, prefix);

  const staff1Id = uuidv7();
  const staff2Id = uuidv7();
  const staffOrphanId = uuidv7();
  const pass1Id = uuidv7();
  const [staff1Token, staff2Token, staffOrphanToken, pass1Token] = await Promise.all([
    signTestToken({ sub: staff1Id, role: 'staff', secret: jwtSecret }),
    signTestToken({ sub: staff2Id, role: 'staff', secret: jwtSecret }),
    signTestToken({ sub: staffOrphanId, role: 'staff', secret: jwtSecret }),
    signTestToken({ sub: pass1Id, role: 'passenger', secret: jwtSecret }),
  ]);

  const { createApp } = await import('../../src/app.js');
  const server: Server = createApp({ pool: db.pool }).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Invalid validation-service test address');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  return {
    db,
    baseUrl,
    core,
    jwtSecret,
    serviceToken,
    staff1: { accountId: staff1Id, token: staff1Token },
    staff2: { accountId: staff2Id, token: staff2Token },
    staffOrphan: { accountId: staffOrphanId, token: staffOrphanToken },
    pass1: { accountId: pass1Id, token: pass1Token },
    callPublic(options = {}) {
      const token = options.token === undefined ? staff1Token : options.token;
      return callJson(options.url ?? baseUrl, 'POST', '/v1/validations', {
        token,
        key: options.key,
        traceId: options.traceId,
        body: options.body,
      });
    },
    async getAttempt(operationId) {
      const { rows } = await db.pool.query<ValidationAttemptRow>(
        'SELECT * FROM validation_attempts WHERE operation_id = $1',
        [operationId],
      );
      return rows[0];
    },
    async countAttempts() {
      const { rows } = await db.pool.query<{ n: number }>('SELECT count(*)::int AS n FROM validation_attempts');
      return rows[0]!.n;
    },
    async reset() {
      core.reset();
      await db.reset();
    },
    async close() {
      try {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      } finally {
        await core.close();
        await db.drop();
        for (const [key, value] of Object.entries(previousEnv)) {
          if (value === undefined) delete process.env[key];
          else process.env[key] = value;
        }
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

export interface ValidationServiceContractValidators {
  ajv: Ajv2020;
  publicRequest: ValidateFunction;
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

export function createValidationServiceContractValidators(): ValidationServiceContractValidators {
  const ajv = new Ajv2020({ strict: true, allErrors: true });
  ajv.addFormat('uuid', UUID_FORMAT);
  ajv.addFormat('date-time', isValidIsoDateTime);

  const headersSchema = loadSchema('headers.schema.json');
  const headersId = String(headersSchema.$id);
  ajv.addSchema(headersSchema);

  return {
    ajv,
    publicRequest: ajv.compile(loadSchema('validation-request.schema.json')),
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
