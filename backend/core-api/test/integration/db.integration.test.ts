import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import type { Pool } from 'pg';
import { createPool, withTransaction } from '../../src/infra/db.js';

const connectionString = process.env.TEST_DATABASE_URL;
const skip = !connectionString && !process.env.CI ? 'Set TEST_DATABASE_URL to run PostgreSQL integration tests' : false;
const table = `tp03_tx_${randomUUID().replaceAll('-', '')}`;
let pool: Pool;

before(async () => {
  if (skip) return;
  assert.ok(connectionString, 'TEST_DATABASE_URL is required in CI');
  pool = createPool({ connectionString });
  await pool.query(`CREATE TABLE ${table} (value text NOT NULL)`);
});

after(async () => {
  if (skip) return;
  await pool.query(`DROP TABLE IF EXISTS ${table}`);
  await pool.end();
});

async function values(): Promise<string[]> {
  const result = await pool.query<{ value: string }>(`SELECT value FROM ${table} ORDER BY value`);
  return result.rows.map((row) => row.value);
}

test('should commit the work and return its result when the callback succeeds', { skip }, async () => {
  await pool.query(`TRUNCATE ${table}`);

  const result = await withTransaction(pool, async (tx) => {
    await tx.query(`INSERT INTO ${table} (value) VALUES ('committed')`);
    return 'done';
  });

  assert.equal(result, 'done');
  assert.deepEqual(await values(), ['committed']);
});

test('should roll back every write and rethrow when the callback fails', { skip }, async () => {
  await pool.query(`TRUNCATE ${table}`);
  const failure = new Error('fail after the first insert');

  await assert.rejects(
    withTransaction(pool, async (tx) => {
      await tx.query(`INSERT INTO ${table} (value) VALUES ('rolled-back')`);
      throw failure;
    }),
    (error: unknown) => error === failure,
  );

  assert.deepEqual(await values(), []);
});

test('should return the client to the pool after commit and after rollback', { skip }, async () => {
  await withTransaction(pool, async () => undefined);
  await withTransaction(pool, async () => {
    throw new Error('rollback');
  }).catch(() => undefined);

  assert.equal(pool.totalCount - pool.idleCount, 0, 'no client may stay checked out');
});
