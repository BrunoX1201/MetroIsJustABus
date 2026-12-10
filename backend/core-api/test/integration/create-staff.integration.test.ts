import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import type { Server } from 'node:http';
import { after, before, test } from 'node:test';
import { configureAuth } from '@metro/shared/auth';
import { decodeJwt } from 'jose';
import { runCreateStaff } from '../support/create-staff.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';

// TASK-ACC-11: the create-staff script (FD-07, DD-09) against a real PostgreSQL (accounts-access AC-08).
const S = randomBytes(32).toString('hex');
configureAuth({ jwtSecret: S });

const connectionString = process.env.TEST_DATABASE_URL;
const skip = !connectionString && !process.env.CI ? 'Set TEST_DATABASE_URL to run PostgreSQL integration tests' : false;

const PASSWORD = 'pw-valida-1';
const EMAIL_A = 'a@example.test';
const EMAIL_ST = 'st@example.test';

let db: TestDatabase;
let server: Server;
let baseUrl: string;

before(async () => {
  if (skip) return;
  assert.ok(connectionString, 'TEST_DATABASE_URL is required in CI');
  db = await createTestDatabase(connectionString, 'acc11');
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

async function post(path: string, body: unknown) {
  const response = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as { accessToken: string } };
}

async function accounts() {
  return (await db.pool.query('SELECT id, email, role, password_hash FROM accounts ORDER BY email')).rows;
}

function assertNoSecrets(output: string) {
  assert.ok(!output.includes(EMAIL_ST) && !output.includes(EMAIL_A), 'the output must not contain the email');
  assert.ok(!output.includes(PASSWORD), 'the output must not contain the password');
}

test('should create staff once, stay idempotent and refuse bad input without changing accounts (AC-08)', { skip }, async () => {
  const env = { DATABASE_URL: db.url, STAFF_EMAIL: EMAIL_ST, STAFF_PASSWORD: PASSWORD };

  const created = await runCreateStaff(env);
  assert.equal(created.code, 0, 'first run');
  assertNoSecrets(created.output);
  const loggedIn = await post('/v1/auth/login', { email: EMAIL_ST, password: PASSWORD });
  assert.equal(loggedIn.status, 200);
  assert.equal(decodeJwt(loggedIn.body.accessToken).role, 'staff');

  const before = await accounts();
  const again = await runCreateStaff(env);
  assert.equal(again.code, 0, 'second run with the same STAFF_EMAIL');
  assertNoSecrets(again.output);
  assert.deepEqual(await accounts(), before);

  assert.equal((await post('/v1/auth/register', { email: EMAIL_A, password: PASSWORD })).status, 201);
  const withA = await accounts();

  const noPassword = await runCreateStaff({ DATABASE_URL: db.url, STAFF_EMAIL: 'outro@example.test' });
  assert.notEqual(noPassword.code, 0, 'without STAFF_PASSWORD');
  assert.match(noPassword.output, /STAFF_PASSWORD/);

  const passengerEmail = await runCreateStaff({ ...env, STAFF_EMAIL: EMAIL_A });
  assert.notEqual(passengerEmail.code, 0, 'with the email of A');
  assertNoSecrets(passengerEmail.output);

  assert.deepEqual(await accounts(), withA);
  assert.equal(withA.find((row) => row.email === EMAIL_A)?.role, 'passenger');
});
