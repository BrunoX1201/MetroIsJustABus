import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import type { Server } from 'node:http';
import { after, before, test } from 'node:test';
import express from 'express';
import { configureAuth, createRouter, requireRole } from '@metro/shared/auth';
import { createTestAccount } from '../support/accounts.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';

// TASK-ACC-08, DD-08: createTestAccount inserts a real account and returns a token requireRole accepts.
process.env.AUTH_JWT_SECRET ??= randomBytes(32).toString('hex');
configureAuth({ jwtSecret: process.env.AUTH_JWT_SECRET });

const connectionString = process.env.TEST_DATABASE_URL;
const skip = !connectionString && !process.env.CI ? 'Set TEST_DATABASE_URL to run PostgreSQL integration tests' : false;

let db: TestDatabase;
let server: Server;
let baseUrl: string;

before(async () => {
  if (skip) return;
  assert.ok(connectionString, 'TEST_DATABASE_URL is required in CI');
  db = await createTestDatabase(connectionString, 'acc08');

  const router = createRouter();
  router.get('/staff', requireRole('staff'), (request, response) => {
    response.json(request.auth);
  });
  const app = express();
  app.use(router);
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Invalid test address');
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  await db?.drop();
});

test('should create a stored account whose token requireRole accepts (DD-08)', { skip }, async () => {
  const { accountId, token } = await createTestAccount(db.pool, { role: 'staff' });

  const stored = await db.pool.query('SELECT role, password_hash FROM accounts WHERE id = $1', [accountId]);
  assert.equal(stored.rows.length, 1);
  assert.equal(stored.rows[0].role, 'staff');
  assert.match(stored.rows[0].password_hash, /^scrypt\$/);

  const response = await fetch(`${baseUrl}/staff`, { headers: { authorization: `Bearer ${token}` } });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { accountId, role: 'staff' });
});
