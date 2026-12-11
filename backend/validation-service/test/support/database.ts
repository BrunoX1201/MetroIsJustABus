import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { createPool } from '../../src/infra/db.js';
import { runMigrations } from '../../src/infra/migrate.js';

export interface TestDatabase {
  /** Pool whose connections use only the isolated test schema (search_path). */
  pool: pg.Pool;
  schema: string;
  /** Connection string bound to the test schema. */
  url: string;
  /** Empties validation_attempts. */
  reset(): Promise<void>;
  /** Drops the schema and closes the pool. */
  drop(): Promise<void>;
}

/**
 * DD-06: prefers TEST_VALIDATION_DATABASE_URL, falling back to an isolated schema inside
 * TEST_DATABASE_URL (used by CI source-checks).
 */
export function resolveValidationDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string | undefined {
  return env.TEST_VALIDATION_DATABASE_URL?.trim() || env.TEST_DATABASE_URL?.trim() || undefined;
}

export async function createTestDatabase(connectionString: string, prefix = 'val'): Promise<TestDatabase> {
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
      await pool.query('TRUNCATE validation_attempts');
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
