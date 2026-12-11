/** One-shot migration CLI: `npm run migrate --workspace backend/validation-service` or `node dist/migrate-cli.js` (ADR-0010). */
import { runMigrations } from './infra/migrate.js';

const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl) {
  console.error('validation-service migrate: missing required environment variable DATABASE_URL');
  process.exit(1);
}

const schema = process.env.MIGRATIONS_SCHEMA?.trim() || undefined;

try {
  await runMigrations({ databaseUrl, ...(schema ? { schema } : {}) });
  console.log('validation-service migrate: done');
} catch (error) {
  console.error(`validation-service migrate: failed. ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
