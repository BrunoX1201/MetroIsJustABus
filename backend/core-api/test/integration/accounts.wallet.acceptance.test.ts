/**
 * Acceptance test of AC-11 of `accounts-access` (TASK-ACC-12, the FR-18 test of Requirements.md):
 * passengers registered and logged in through the real API, so the tokens come from the login and
 * not from signTestToken, used against the wallet of `ticket-purchase`. Real PostgreSQL.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import type { Server } from 'node:http';
import { after, before, test } from 'node:test';
import { configureAuth } from '@metro/shared/auth';
import { configureProblem } from '@metro/shared/problem';
import { createTestDatabase, type TestDatabase } from '../support/database.js';

// index.ts does this at startup; tests that build the app with createApp do it here.
const S = randomBytes(32).toString('hex');
process.env.AUTH_JWT_SECRET = S;
configureAuth({ jwtSecret: S, serviceToken: randomBytes(32).toString('hex') });
configureProblem({ publicPathPrefix: '/api' });

const connectionString = process.env.TEST_DATABASE_URL;
const skip = !connectionString && !process.env.CI ? 'Set TEST_DATABASE_URL to run PostgreSQL integration tests' : false;

// Common data of requirements.md §7.
const PASSWORD = 'pw-valida-1';
const T_SINGLE = '01938a52-7c00-7000-8000-000000000001'; // FD-03 seed of ticket-purchase

let db: TestDatabase;
let server: Server;
let baseUrl: string;

before(async () => {
  if (skip) return;
  assert.ok(connectionString, 'TEST_DATABASE_URL is required in CI');
  db = await createTestDatabase(connectionString, 'acc12');
  const { createApp } = await import('../../src/app.js');
  server = createApp({ pool: db.pool }).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Invalid test address');
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  await db?.drop();
});

// Untyped JSON on purpose: the assertions are what check its shape against the AC.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function request(method: string, path: string, options: { body?: unknown; token?: string; key?: string } = {}): Promise<{ status: number; body: any }> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  if (options.key) headers['idempotency-key'] = options.key;
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const text = await response.text();
  return { status: response.status, body: /json/.test(response.headers.get('content-type') ?? '') && text ? JSON.parse(text) : text };
}

/** Registers the passenger and returns the token its login gives back. */
async function loginToken(email: string): Promise<string> {
  assert.equal((await request('POST', '/v1/auth/register', { body: { email, password: PASSWORD } })).status, 201, `register ${email}`);
  const loggedIn = await request('POST', '/v1/auth/login', { body: { email, password: PASSWORD } });
  assert.equal(loggedIn.status, 200, `login ${email}`);
  return loggedIn.body.accessToken;
}

test("should hide A's ticket from B and show it to A when both use tokens from the real login (AC-11)", { skip }, async () => {
  const tA = await loginToken('a@example.test');
  const tB = await loginToken('b@example.test');
  const bought = await request('POST', '/v1/ticket-purchases', { token: tA, key: 'acc12-wallet-a', body: { ticketTypeId: T_SINGLE } });
  assert.equal(bought.status, 201);
  const ticketId = bought.body.ticket.id;

  const listB = await request('GET', '/v1/me/tickets', { token: tB });
  const detailB = await request('GET', `/v1/me/tickets/${ticketId}`, { token: tB });
  assert.equal(listB.status, 200);
  assert.deepEqual(listB.body.items, []);
  assert.equal(detailB.status, 404);

  const listA = await request('GET', '/v1/me/tickets', { token: tA });
  const detailA = await request('GET', `/v1/me/tickets/${ticketId}`, { token: tA });
  assert.equal(listA.status, 200);
  assert.deepEqual(listA.body.items.map((item: { id: string }) => item.id), [ticketId]);
  assert.equal(detailA.status, 200);
  assert.equal(detailA.body.id, ticketId);
});
