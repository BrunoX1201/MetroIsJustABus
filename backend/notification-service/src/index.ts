import { ConfigError, loadConfig, type Config } from './config.js';
import { createApp } from './app.js';
import { createPool } from './infra/db.js';

let config: Config;
try {
  config = loadConfig();
} catch (error) {
  if (!(error instanceof ConfigError)) throw error;
  console.error(`notification-service: invalid configuration. ${error.message}`);
  process.exit(1);
}

// The pool connects lazily: the HTTP server starts even when the database is down (AC-24).
const pool = createPool({ connectionString: config.databaseUrl });
const server = createApp({ pool, authJwtSecret: config.authJwtSecret }).listen(config.port, config.host, () => {
  console.log(`notification-service listening on http://${config.host}:${config.port}`);
});

async function shutdown(): Promise<void> {
  server.close();
  await pool.end().catch(() => undefined);
}

process.on('SIGTERM', () => void shutdown());
process.on('SIGINT', () => void shutdown());
