import { configureAuth } from '@metro/shared/auth';
import { createLogger } from '@metro/shared/observability';
import { configureProblem } from '@metro/shared/problem';
import { createApp } from './app.js';
import { ConfigError, loadConfig, type Config } from './config.js';
import { createPool } from './infra/db.js';
import { runMigrations } from './infra/migrate.js';

const logger = createLogger('validation-service');

let config: Config;
try {
  config = loadConfig();
} catch (error) {
  if (!(error instanceof ConfigError)) throw error;
  console.error(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      level: 'error',
      service: 'validation-service',
      traceId: null,
      msg: `Invalid configuration: ${error.message}`,
    }),
  );
  process.exit(1);
}

configureAuth(config.auth);
// The proxy strips /api/validation (FD-07, ADR-0012), so Problem Details show the public path.
configureProblem({ publicPathPrefix: '/api/validation' });

// Development/CI only (ADR-0010): production leaves MIGRATE_ON_START=false and runs migrate-cli.js.
if (config.migrateOnStart) {
  const schema = process.env.MIGRATIONS_SCHEMA?.trim() || undefined;
  try {
    await runMigrations({ databaseUrl: config.databaseUrl, ...(schema ? { schema } : {}) });
  } catch (error) {
    console.error(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        level: 'error',
        service: 'validation-service',
        traceId: null,
        msg: `Startup migration failed: ${error instanceof Error ? error.message : String(error)}`,
      }),
    );
    process.exit(1);
  }
}

const pool = createPool({ connectionString: config.databaseUrl });
const server = createApp({ pool, coreApiUrl: config.coreApiUrl,
  coreTimeoutMs: config.coreTimeoutMs, serviceToken: config.auth.serviceToken }).listen(config.port, config.host, () => {
  logger.info('Validation service listening');
});

let stopping = false;
const stop = () => {
  if (stopping) return;
  stopping = true;
  setTimeout(() => process.exit(1), 25_000).unref();
  void new Promise((resolve) => server.close(resolve)).finally(() => pool.end());
};

process.on('SIGTERM', stop);
process.on('SIGINT', stop);
