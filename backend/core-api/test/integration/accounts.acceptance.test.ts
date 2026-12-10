/**
 * Acceptance tests of `accounts-access` (TASK-ACC-07): one test per AC of
 * `.ai/sdd/specs/accounts-access/requirements.md` §7 (AC-01 to AC-07, AC-09, AC-10, AC-20, AC-22),
 * through the HTTP API with a real PostgreSQL. AC-08 is in create-staff.integration.test.ts (TASK-ACC-11).
 *
 * Paths are the ones the core-api mounts (`/v1/...`); the browser reaches them under `/api`.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import type { Server } from 'node:http';
import { after, before, test } from 'node:test';
import { configureAuth, signTestToken } from '@metro/shared/auth';
import { configureProblem } from '@metro/shared/problem';
import { decodeJwt, decodeProtectedHeader, jwtVerify } from 'jose';
import type express from 'express';
import { v7 as uuidv7 } from 'uuid';
import { createPool } from '../../src/infra/db.js';
import { runCreateStaff } from '../support/create-staff.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';

// Common data (§7): S and T, two different test values of 32 bytes or more, generated here.
const S = randomBytes(32).toString('hex');
const T = randomBytes(32).toString('hex');
process.env.AUTH_JWT_SECRET = S;
// AC-20 needs NODE_ENV other than test: Express logs error stacks only outside test, and reads it when the app is built.
process.env.NODE_ENV = 'production';
// index.ts does this at startup (TASK-ACC-05); tests that build the app with createApp do it here.
configureAuth({ jwtSecret: S, serviceToken: T });
configureProblem({ publicPathPrefix: '/api' });

const connectionString = process.env.TEST_DATABASE_URL;
const skip = !connectionString && !process.env.CI ? 'Set TEST_DATABASE_URL to run PostgreSQL integration tests' : false;

const PASSWORD = 'pw-valida-1';
const EMAIL_A = 'a@example.test';
const EMAIL_B = 'b@example.test';
const EMAIL_ST = 'st@example.test';
const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
const UNAUTHENTICATED = {
  type: 'https://metroisjustabus.example/problems/unauthenticated',
  title: 'Authentication required',
  status: 401,
  detail: 'A valid access token is required.',
};

let db: TestDatabase;
let server: Server;
let baseUrl: string;

async function listen(app: express.Express): Promise<{ server: Server; url: string }> {
  const listening = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => listening.once('listening', resolve));
  const address = listening.address();
  if (!address || typeof address === 'string') throw new Error('Invalid test address');
  return { server: listening, url: `http://127.0.0.1:${address.port}` };
}

before(async () => {
  if (skip) return;
  assert.ok(connectionString, 'TEST_DATABASE_URL is required in CI');
  db = await createTestDatabase(connectionString, 'acc07');
  const { createApp } = await import('../../src/app.js');
  ({ server, url: baseUrl } = await listen(createApp({ pool: db.pool })));
});

after(async () => {
  if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  await db?.drop();
});

// ---------------------------------------------------------------------------------------------
// Helpers

interface ApiResponse {
  status: number;
  headers: Headers;
  // Untyped JSON on purpose: the assertions are what check its shape against the AC.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any;
}

async function request(
  method: string,
  path: string,
  options: { body?: unknown; rawBody?: string; token?: string; url?: string } = {},
): Promise<ApiResponse> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined || options.rawBody !== undefined) headers['content-type'] = 'application/json';
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  const response = await fetch(`${options.url ?? baseUrl}${path}`, {
    method,
    headers,
    body: options.rawBody ?? (options.body === undefined ? undefined : JSON.stringify(options.body)),
  });
  const text = await response.text();
  const json = /json/.test(response.headers.get('content-type') ?? '');
  return { status: response.status, headers: response.headers, body: json && text ? JSON.parse(text) : text };
}

const register = (body: unknown) => request('POST', '/v1/auth/register', { body });
const login = (email: string, password = PASSWORD) => request('POST', '/v1/auth/login', { body: { email, password } });

async function countAccounts(email?: string): Promise<number> {
  const result = email
    ? await db.pool.query<{ n: number }>('SELECT count(*)::int AS n FROM accounts WHERE email = $1', [email])
    : await db.pool.query<{ n: number }>('SELECT count(*)::int AS n FROM accounts');
  return result.rows[0]!.n;
}

/** Registers the passenger once (common data) and returns its login token. */
const passengers = new Map<string, { accountId: string; token: string }>();
async function passenger(email: string): Promise<{ accountId: string; token: string }> {
  if (!passengers.has(email)) {
    const registered = await register({ email, password: PASSWORD });
    assert.equal(registered.status, 201, `register ${email}`);
    const loggedIn = await login(email);
    assert.equal(loggedIn.status, 200, `login ${email}`);
    passengers.set(email, { accountId: registered.body.accountId, token: loggedIn.body.accessToken });
  }
  return passengers.get(email)!;
}

function withoutRequestFields(body: Record<string, unknown>) {
  const rest = { ...body };
  delete rest.instance;
  delete rest.traceId;
  return rest;
}

// ---------------------------------------------------------------------------------------------
// Registration

test('should create a passenger account with the normalised email and no secret in the body (AC-01)', { skip }, async () => {
  const response = await register({ email: '  Ana@Example.TEST ', password: PASSWORD });

  assert.equal(response.status, 201);
  assert.deepEqual(Object.keys(response.body).sort(), ['accountId', 'createdAt', 'email', 'role']);
  assert.match(response.body.accountId, UUID_V7);
  assert.equal(response.body.email, 'ana@example.test');
  assert.equal(response.body.role, 'passenger');
  assert.match(response.body.createdAt, UTC);
  assert.equal(await countAccounts('ana@example.test'), 1);
});

test('should answer 409 and keep the original account when the email is registered again (AC-02)', { skip }, async () => {
  const original = await db.pool.query('SELECT id, password_hash FROM accounts WHERE email = $1', ['ana@example.test']);
  assert.equal(original.rows.length, 1, 'AC-01 must have run first');

  for (const email of ['ana@example.test', 'ANA@example.test']) {
    const response = await register({ email, password: 'outra-password-9' });
    assert.equal(response.status, 409, email);
    assert.match(response.headers.get('content-type') ?? '', /^application\/problem\+json/);
    assert.match(response.body.type, /email-already-registered$/);
  }
  const after = await db.pool.query('SELECT id, password_hash FROM accounts WHERE email = $1', ['ana@example.test']);
  assert.deepEqual(after.rows, original.rows);
});

test('should answer 400 in Problem Details and create nothing when the body is invalid (AC-03)', { skip }, async () => {
  const before = await countAccounts();
  const cases: Record<string, { body?: unknown; rawBody?: string }> = {
    'password with 7 characters': { body: { email: 'c@example.test', password: '1234567' } },
    'password with 129 characters': { body: { email: 'c@example.test', password: 'x'.repeat(129) } },
    'email without @': { body: { email: 'c.example.test', password: PASSWORD } },
    'no email': { body: { password: PASSWORD } },
    'no password': { body: { email: 'c@example.test' } },
    'extra role': { body: { email: 'c@example.test', password: PASSWORD, role: 'staff' } },
    'malformed JSON': { rawBody: '{"email":"c@example.test","password":pw-valida-1}' },
  };

  for (const [name, options] of Object.entries(cases)) {
    const response = await request('POST', '/v1/auth/register', options);
    assert.equal(response.status, 400, name);
    assert.match(response.headers.get('content-type') ?? '', /^application\/problem\+json/, name);
    assert.equal(response.body.status, 400, name);
  }
  assert.equal(await countAccounts(), before);
});

test('should create exactly one account when two registrations of the same email run at once (AC-04)', { skip }, async () => {
  const email = `${uuidv7()}@example.test`;

  const responses = await Promise.all([
    register({ email, password: PASSWORD }),
    register({ email, password: PASSWORD }),
  ]);

  assert.deepEqual(responses.map((response) => response.status).sort(), [201, 409]);
  assert.equal(await countAccounts(email), 1);
});

test('should store only distinct salted hashes when two passengers use the same password (AC-05)', { skip }, async () => {
  await passenger(EMAIL_A);
  await passenger(EMAIL_B);

  const rows = await db.pool.query('SELECT * FROM accounts WHERE email IN ($1, $2)', [EMAIL_A, EMAIL_B]);
  assert.equal(rows.rows.length, 2);
  for (const row of rows.rows) {
    for (const value of Object.values(row)) assert.ok(!String(value).includes(PASSWORD), 'no column holds the password');
  }
  assert.notEqual(rows.rows[0].password_hash, rows.rows[1].password_hash);
});

// ---------------------------------------------------------------------------------------------
// Login

test('should return the contract token when a passenger logs in with the email in other case (AC-06)', { skip }, async () => {
  const { accountId } = await passenger(EMAIL_A);

  const response = await login('A@EXAMPLE.TEST');

  assert.equal(response.status, 200);
  assert.equal(response.body.tokenType, 'Bearer');
  assert.equal(response.body.expiresIn, 900);
  const token: string = response.body.accessToken;
  assert.deepEqual(decodeProtectedHeader(token), { alg: 'HS256', typ: 'JWT' });
  await jwtVerify(token, new TextEncoder().encode(S), { algorithms: ['HS256'] });
  const payload = decodeJwt(token);
  assert.deepEqual(Object.keys(payload).sort(), ['exp', 'iat', 'role', 'sub']);
  assert.equal(payload.sub, accountId);
  assert.equal(payload.role, 'passenger');
  assert.equal(payload.exp, payload.iat! + 900);
});

test('should answer the same 401 without a token when the password is wrong or the email is unknown (AC-07)', { skip }, async () => {
  await passenger(EMAIL_A);

  const wrongPassword = await login(EMAIL_A, 'password-errada');
  const unknownEmail = await login('ninguem@example.test');

  for (const response of [wrongPassword, unknownEmail]) {
    assert.equal(response.status, 401);
    assert.match(response.body.type, /invalid-credentials$/);
    assert.equal(response.body.accessToken, undefined);
  }
  assert.deepEqual(withoutRequestFields(wrongPassword.body), withoutRequestFields(unknownEmail.body));
});

// ---------------------------------------------------------------------------------------------
// GET /v1/me

test('should return the data of the account of the token and 401 without a token or an account (AC-09)', { skip }, async () => {
  const a = await passenger(EMAIL_A);
  const b = await passenger(EMAIL_B);

  const meA = await request('GET', '/v1/me', { token: a.token });
  assert.equal(meA.status, 200);
  assert.deepEqual(meA.body, { accountId: a.accountId, email: EMAIL_A, role: 'passenger' });
  const meB = await request('GET', '/v1/me', { token: b.token });
  assert.equal(meB.status, 200);
  assert.deepEqual(meB.body, { accountId: b.accountId, email: EMAIL_B, role: 'passenger' });

  const anonymous = await request('GET', '/v1/me');
  assert.equal(anonymous.status, 401);

  const orphan = await signTestToken({ sub: uuidv7(), role: 'passenger', secret: S });
  const noAccount = await request('GET', '/v1/me', { token: orphan });
  assert.equal(noAccount.status, 401);
  assert.equal(noAccount.headers.get('www-authenticate'), 'Bearer');
  assert.deepEqual(withoutRequestFields(noAccount.body), UNAUTHENTICATED);
});

test('should return the staff account with role staff when ST logs in after create-staff (AC-09)', { skip }, async () => {
  const created = await runCreateStaff({ DATABASE_URL: db.url, STAFF_EMAIL: EMAIL_ST, STAFF_PASSWORD: PASSWORD });
  assert.equal(created.code, 0);
  const loggedIn = await login(EMAIL_ST);
  assert.equal(loggedIn.status, 200);

  const me = await request('GET', '/v1/me', { token: loggedIn.body.accessToken });

  assert.equal(me.status, 200);
  assert.equal(me.body.email, EMAIL_ST);
  assert.equal(me.body.role, 'staff');
});

test('should ignore an accountId in the query string and return only the account of the token (AC-10)', { skip }, async () => {
  const a = await passenger(EMAIL_A);
  const b = await passenger(EMAIL_B);

  const response = await request('GET', `/v1/me?accountId=${b.accountId}`, { token: a.token });

  assert.equal(response.status, 200);
  assert.deepEqual(response.body, { accountId: a.accountId, email: EMAIL_A, role: 'passenger' });
});

// ---------------------------------------------------------------------------------------------
// Logs (AC-20) and database down (AC-22)

test('should not log tokens, secrets, passwords, hashes or emails during the account requests (AC-20)', { skip }, async () => {
  const captured: string[] = [];
  const writes = { out: process.stdout.write, err: process.stderr.write };
  // Record and pass through: under node --test, stdout also carries the runner's own messages.
  const recorder = (original: typeof process.stdout.write) =>
    function (this: NodeJS.WriteStream, chunk: unknown, ...rest: unknown[]) {
      captured.push(String(chunk));
      return (original as (...args: unknown[]) => boolean).call(this, chunk, ...rest);
    } as typeof process.stdout.write;
  const tokens: string[] = [];
  const statuses: number[] = [];
  const email = `${uuidv7()}@example.test`;
  process.stdout.write = recorder(writes.out);
  process.stderr.write = recorder(writes.err);
  try {
    statuses.push((await register({ email, password: PASSWORD })).status); // AC-01
    const loggedIn = await login(email); // AC-06
    statuses.push(loggedIn.status);
    tokens.push(loggedIn.body.accessToken ?? '');
    statuses.push((await login(email, 'password-errada')).status); // AC-07
    statuses.push((await login('ninguem@example.test')).status);
    const expired = await signTestToken({ sub: uuidv7(), role: 'passenger', secret: S, expiresInSeconds: -1 });
    tokens.push(expired);
    statuses.push((await request('GET', '/v1/me', { token: expired })).status); // AC-12
    statuses.push((await request('POST', '/v1/auth/register', { rawBody: `{"email":"${email}","password":pw-valida-1}` })).status); // AC-03
  } finally {
    process.stdout.write = writes.out;
    process.stderr.write = writes.err;
  }

  assert.deepEqual(statuses, [201, 200, 401, 401, 401, 400], 'the requests must have run as in their AC');
  const hashes = await db.pool.query<{ password_hash: string }>('SELECT password_hash FROM accounts');
  const output = captured.join('');
  const forbidden = [...tokens.filter(Boolean), S, T, PASSWORD, email, 'ninguem@example.test', ...hashes.rows.map((row) => row.password_hash)];
  for (const value of forbidden) assert.ok(!output.includes(value), 'a secret or personal value reached the logs');
});

test('should answer 503 with Retry-After and create nothing when the database is unreachable (AC-22)', { skip }, async () => {
  const a = await passenger(EMAIL_A);
  const { createApp } = await import('../../src/app.js');
  const deadPool = createPool({ connectionString: 'postgres://metro_core:metro_core_dev@127.0.0.1:1/metro_core' });
  const down = await listen(createApp({ pool: deadPool }));
  const email = `${uuidv7()}@example.test`;
  try {
    const responses = [
      await request('POST', '/v1/auth/register', { body: { email, password: PASSWORD }, url: down.url }),
      await request('POST', '/v1/auth/login', { body: { email: EMAIL_A, password: PASSWORD }, url: down.url }),
      await request('GET', '/v1/me', { token: a.token, url: down.url }),
    ];
    for (const response of responses) {
      assert.equal(response.status, 503);
      assert.ok(Number(response.headers.get('retry-after')) >= 1, 'Retry-After');
      assert.equal(response.body.accessToken, undefined);
    }
  } finally {
    await new Promise<void>((resolve) => down.server.close(() => resolve()));
    await deadPool.end();
  }
  assert.equal(await countAccounts(email), 0);
});
