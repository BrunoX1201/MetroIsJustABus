import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { runner } from 'node-pg-migrate';
import type pg from 'pg';
import { createPool } from '../../src/infra/db.js';

const migrationsDir = fileURLToPath(new URL('../../migrations', import.meta.url));

export interface TestDatabase {
  /** Pool whose connections use only the test schema (search_path). */
  pool: pg.Pool;
  schema: string;
  /** Connection string bound to the test schema, for child processes (create-staff). */
  url: string;
  /** Empties purchases and tickets and puts every seeded ticket type back on sale. */
  reset(): Promise<void>;
  /** Drops the schema and closes the pool. */
  drop(): Promise<void>;
}

/**
 * Creates a fresh schema in TEST_DATABASE_URL, runs every migration in it and returns a pool bound
 * to it. Each test file gets its own schema, so files can run in parallel.
 */
export async function createTestDatabase(connectionString: string, prefix = 'test'): Promise<TestDatabase> {
  const schema = `${prefix}_${randomUUID().replaceAll('-', '')}`;

  await runner({
    databaseUrl: connectionString,
    dir: migrationsDir,
    direction: 'up',
    migrationsTable: 'pgmigrations',
    schema,
    createSchema: true,
    // Test files migrate their own schemas in parallel processes; node-pg-migrate takes one advisory
    // lock per database, so wait for it instead of failing (CI failure of PR #44).
    advisoryLockMode: 'wait',
    log: () => undefined,
  });

  const url = new URL(connectionString);
  url.searchParams.set('options', `-c search_path=${schema}`);
  const pool = createPool({ connectionString: url.toString() });

  return {
    pool,
    schema,
    url: url.toString(),
    async reset() {
      await pool.query('TRUNCATE tickets, ticket_purchases');
      await pool.query('UPDATE ticket_types SET on_sale = true');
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
