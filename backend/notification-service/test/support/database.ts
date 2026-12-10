import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { createPool } from '../../src/infra/db.js';
import { runMigrations } from '../../src/infra/migrate.js';

export interface TestDatabase {
  /** Pool whose connections use only the test schema (search_path). */
  pool: pg.Pool;
  schema: string;
  /** Connection string bound to the test schema. */
  url: string;
  /** Empties every table. */
  reset(): Promise<void>;
  /** Drops the schema and closes the pool. */
  drop(): Promise<void>;
}

/**
 * Creates a fresh schema in TEST_DATABASE_URL, runs every migration in it and returns a pool bound to
 * it. Each test file gets its own schema, so files can run in parallel (same as the core-api).
 */
export async function createTestDatabase(connectionString: string, prefix = 'test'): Promise<TestDatabase> {
  const schema = `${prefix}_${randomUUID().replaceAll('-', '')}`;
  await runMigrations({ databaseUrl: connectionString, schema });

  const url = new URL(connectionString);
  url.searchParams.set('options', `-c search_path=${schema}`);
  const pool = createPool({ connectionString: url.toString() });

  return {
    pool,
    schema,
    url: url.toString(),
    async reset() {
      await pool.query('TRUNCATE subscriptions, notification_preferences, processed_events, notifications');
    },
    async drop() {
      try {
        await pool.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
      } finally {
        await pool.end();
      }
    },
  };
}

/** Waits for `condition`, polling every 25 ms; fails after `timeoutMs` (conventions: no fixed sleeps). */
export async function waitFor(
  condition: () => boolean | Promise<boolean>,
  timeoutMs: number,
  what: string,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!(await condition())) {
    if (Date.now() > deadline) assert.fail(`timed out after ${timeoutMs} ms waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}
