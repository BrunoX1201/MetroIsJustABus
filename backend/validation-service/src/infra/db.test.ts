import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CONNECTION_TIMEOUT_MS, createPool, isConnectionError, STATEMENT_TIMEOUT_MS } from './db.js';

function errorWithCode(code: string, message = 'error'): Error {
  return Object.assign(new Error(message), { code });
}

test('should classify network failures as connection errors', () => {
  for (const code of ['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EHOSTUNREACH', 'EPIPE']) {
    assert.equal(isConnectionError(errorWithCode(code)), true, code);
  }
});

test('should classify PostgreSQL connection and unavailable SQLSTATEs as connection errors', () => {
  for (const code of ['08000', '08001', '08003', '08006', '57P01', '57P02', '57P03', '53300']) {
    assert.equal(isConnectionError(errorWithCode(code)), true, code);
  }
});

test('should classify pg pool connection timeouts and wrapped causes as connection errors', () => {
  assert.equal(isConnectionError(new Error('timeout exceeded when trying to connect')), true);
  assert.equal(isConnectionError(new Error('Connection terminated due to connection timeout')), true);
  assert.equal(isConnectionError(new Error('Connection terminated unexpectedly')), true);
  assert.equal(isConnectionError(new Error('outer', { cause: errorWithCode('ECONNREFUSED') })), true);
});

test('should not classify constraint violations or generic errors as connection errors', () => {
  assert.equal(isConnectionError(errorWithCode('23505')), false, 'unique_violation');
  assert.equal(isConnectionError(errorWithCode('23514')), false, 'check_violation');
  assert.equal(isConnectionError(new Error('boom')), false);
  assert.equal(isConnectionError('ECONNREFUSED'), false);
  assert.equal(isConnectionError(undefined), false);
});

test('should reject with a connection error within the connection timeout when the database is unreachable', async () => {
  const pool = createPool({ connectionString: 'postgres://nobody:nothing@127.0.0.1:1/none' });
  const started = Date.now();

  try {
    await assert.rejects(pool.query('SELECT 1'), (error: unknown) => {
      assert.equal(isConnectionError(error), true, `unexpected error: ${String(error)}`);
      return true;
    });
    assert.ok(Date.now() - started < 3_500, 'connection failure must finish within the NFR-2 budget');
  } finally {
    await pool.end();
  }
});

test('should configure connection and statement timeouts on the pool', async () => {
  const pool = createPool({ connectionString: 'postgres://nobody:nothing@127.0.0.1:1/none' });

  try {
    assert.equal(pool.options.connectionTimeoutMillis, CONNECTION_TIMEOUT_MS);
    assert.equal(pool.options.statement_timeout, STATEMENT_TIMEOUT_MS);
    assert.equal(pool.options.query_timeout, STATEMENT_TIMEOUT_MS + 1_000);
  } finally {
    await pool.end();
  }
});
