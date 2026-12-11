/** Operational network seed: `node backend/core-api/dist/seed-network.js`. */
import { fileURLToPath } from 'node:url';
import { createPool } from './infra/db.js';
import { installNetworkSeed } from './modules/network/network-seed.js';

const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl) {
  console.error('core-api seed-network: missing required environment variable DATABASE_URL');
  process.exit(1);
}

try {
  const parsed = new URL(databaseUrl);
  if (!/^postgres(?:ql)?:\/\//i.test(databaseUrl) || (!parsed.hostname && parsed.pathname.length <= 1)) {
    throw new Error('Invalid PostgreSQL connection URL');
  }
} catch {
  console.error('core-api seed-network: DATABASE_URL must be a PostgreSQL connection URL');
  process.exit(1);
}

try {
  const pool = createPool({ connectionString: databaseUrl });
  try {
    await installNetworkSeed(pool, {
      sourceDirectory: fileURLToPath(new URL('../seed/metrobus/', import.meta.url)),
      now: () => new Date(),
    });
  } finally {
    await pool.end();
  }
  console.log('core-api seed-network: done');
} catch {
  // Connection and database errors can contain credentials or connection options.
  console.error('core-api seed-network: failed to install or verify the Metrobus catalogue');
  process.exitCode = 1;
}
