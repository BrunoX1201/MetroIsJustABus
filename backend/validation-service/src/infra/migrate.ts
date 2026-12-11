/**
 * Migrations of metro_validation with node-pg-migrate (TASK-VAL-03, DD-08).
 * Run as a dedicated one-shot step in production (`npm run migrate` or
 * `node backend/validation-service/dist/migrate-cli.js`), never on application startup (ADR-0010).
 */
import { fileURLToPath } from 'node:url';
import { runner } from 'node-pg-migrate';

export const MIGRATIONS_DIR = fileURLToPath(new URL('../../migrations', import.meta.url));

export async function runMigrations(options: { databaseUrl: string; schema?: string }): Promise<void> {
  await runner({
    databaseUrl: options.databaseUrl,
    dir: MIGRATIONS_DIR,
    direction: 'up',
    migrationsTable: 'pgmigrations',
    ...(options.schema ? { schema: options.schema, createSchema: true } : {}),
    // One writer at a time; a concurrent migrator waits instead of applying twice (ADR-0010).
    advisoryLockMode: 'wait',
    log: () => undefined,
  });
}
