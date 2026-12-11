import { AuthConfigError, configureAuth, loadAuthConfig, type AuthConfig } from '@metro/shared/auth';
import { configureProblem } from '@metro/shared/problem';
import { createLogger } from '@metro/shared/observability';
import { createApp } from './app.js';
import { ConfigError, loadConfig, loadWorkersConfig, type Config, type WorkersConfig } from './config.js';
import { createPool } from './infra/db.js';
import { startOutboxRelay } from './modules/outbox/outbox.relay.js';

let config: Config;
let auth: AuthConfig;
const logger = createLogger('core-api');
let workers: WorkersConfig;
try {
  config = loadConfig();
  auth = loadAuthConfig(process.env, { serviceToken: 'required' }); // REQ-ACC-09, DD-04
  workers = loadWorkersConfig(); // ADR-0014
} catch (error) {
  if (!(error instanceof ConfigError || error instanceof AuthConfigError)) throw error;
  console.error(JSON.stringify({ timestamp: new Date().toISOString(), level: 'error', service: 'core-api', traceId: null, msg: `Invalid configuration: ${error.message}` }));
  process.exit(1);
}

configureAuth(auth);
configureProblem({ publicPathPrefix: '/api' }); // the prefix Nginx and Vite strip (DD-06)

const pool = createPool({ connectionString: config.databaseUrl });
const server = createApp({ pool }).listen(config.port, config.host, () => {
  logger.info('Core API listening');
});

// The outbox relay runs only where WORKERS=on (ADR-0014; disruptions DD-07).
const relay = workers.enabled ? startOutboxRelay({ pool, amqpUrl: workers.amqpUrl, pollMs: workers.outboxPollMs }) : undefined;

const stop = () => server.close(() => void (relay?.stop() ?? Promise.resolve()).finally(() => pool.end()));
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
