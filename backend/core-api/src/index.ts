import { version as sharedVersion } from '@metro/shared';
import { AuthConfigError, configureAuth, loadAuthConfig, type AuthConfig } from '@metro/shared/auth';
import { configureProblem } from '@metro/shared/problem';
import { createApp } from './app.js';
import { ConfigError, loadConfig, loadWorkersConfig, type Config, type WorkersConfig } from './config.js';
import { createPool } from './infra/db.js';
import { startOutboxRelay } from './modules/outbox/outbox.relay.js';

let config: Config;
let auth: AuthConfig;
let workers: WorkersConfig;
try {
  config = loadConfig();
  auth = loadAuthConfig(process.env, { serviceToken: 'required' }); // REQ-ACC-09, DD-04
  workers = loadWorkersConfig(); // ADR-0014
} catch (error) {
  if (!(error instanceof ConfigError || error instanceof AuthConfigError)) throw error;
  console.error(`core-api: invalid configuration. ${error.message}`);
  process.exit(1);
}

configureAuth(auth);
configureProblem({ publicPathPrefix: '/api' }); // the prefix Nginx and Vite strip (DD-06)

const pool = createPool({ connectionString: config.databaseUrl });

// The outbox relay runs only where WORKERS=on (ADR-0014; disruptions DD-07).
const relay = workers.enabled ? startOutboxRelay({ pool, amqpUrl: workers.amqpUrl, pollMs: workers.outboxPollMs }) : undefined;

const server = createApp({ pool, workers: relay }).listen(config.port, config.host, () => {
  console.log(`core-api listening on http://${config.host}:${config.port} (@metro/shared ${sharedVersion})`);
});

// Drain (DD-15): the relay stops at once, not after the HTTP connections close; forced exit before docker stop -t 30.
let stopping = false;
const stop = () => {
  if (stopping) return;
  stopping = true;
  setTimeout(() => process.exit(1), 25_000).unref();
  void Promise.allSettled([new Promise((resolve) => server.close(resolve)), relay?.stop()]).finally(() => pool.end());
};
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
