/** Migration entry point: `node backend/core-api/dist/migrate.js` (ADR-0010). */
import { runMigrations } from './infra/migrate.js';

const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl) {
  console.error('core-api migrate: missing required environment variable DATABASE_URL');
  process.exit(1);
}

try {
  await runMigrations({ databaseUrl });
  console.log('core-api migrate: done');
} catch (error) {
  console.error(`core-api migrate: failed. ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
