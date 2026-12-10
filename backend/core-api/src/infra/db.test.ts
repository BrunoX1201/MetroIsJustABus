import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPool, isConnectionError } from './db.js';

function errorWithCode(code: string, message = 'error'): Error {
  return Object.assign(new Error(message), { code });
}

test('should classify network failures as connection errors', () => {
  for (const code of ['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EHOSTUNREACH', 'EPIPE']) {
    assert.equal(isConnectionError(errorWithCode(code)), true, code);
  }
});

test('should classify PostgreSQL connection SQLSTATEs as connection errors', () => {
  // Class 08 (connection exception), 57P01 admin_shutdown, 57P02 crash_shutdown, 57P03 cannot_connect_now.
  for (const code of ['08000', '08001', '08003', '08006', '57P01', '57P02', '57P03']) {
    assert.equal(isConnectionError(errorWithCode(code)), true, code);
  }
});

test('should classify pg pool connection timeouts as connection errors', () => {
  assert.equal(isConnectionError(new Error('timeout exceeded when trying to connect')), true);
  assert.equal(isConnectionError(new Error('Connection terminated due to connection timeout')), true);
  assert.equal(isConnectionError(new Error('Connection terminated unexpectedly')), true);
});

test('should not classify other errors as connection errors', () => {
  assert.equal(isConnectionError(errorWithCode('23505')), false, 'unique_violation');
  assert.equal(isConnectionError(errorWithCode('23514')), false, 'check_violation');
  assert.equal(isConnectionError(new Error('boom')), false);
  assert.equal(isConnectionError('ECONNREFUSED'), false);
  assert.equal(isConnectionError(undefined), false);
});

test('should reject with a connection error within the connection timeout when the database is unreachable', async () => {
  // Port 1 on loopback is closed: the connection is refused at once, so no fixed sleep is needed.
  const pool = createPool({ connectionString: 'postgres://nobody:nothing@127.0.0.1:1/none' });
  const started = Date.now();

  try {
    await assert.rejects(pool.query('SELECT 1'), (error: unknown) => {
      assert.equal(isConnectionError(error), true, `unexpected error: ${String(error)}`);
      return true;
    });
    assert.ok(Date.now() - started < 5_000, 'the request must fail in less than 5 s (TASK-TP-11)');
  } finally {
    await pool.end();
  }
});

test('should configure a 2 s connection timeout and statement timeouts on the pool', async () => {
  const pool = createPool({ connectionString: 'postgres://nobody:nothing@127.0.0.1:1/none' });

  try {
    assert.equal(pool.options.connectionTimeoutMillis, 2_000);
    assert.equal(pool.options.statement_timeout, 5_000);
    assert.equal(pool.options.query_timeout, 5_000);
  } finally {
    await pool.end();
  }
});
