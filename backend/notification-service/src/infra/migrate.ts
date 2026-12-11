/**
 * Migrations of metro_notifications with node-pg-migrate (TASK-NOT-03). Run as a dedicated step
 * (`npm run migrate`, or `node dist/migrate.js` in the image), never on application startup in
 * production (ADR-0010).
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
