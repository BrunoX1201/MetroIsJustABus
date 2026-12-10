import { AuthConfigError, configureAuth, loadAuthConfig, type AuthConfig } from '@metro/shared/auth';
import { configureProblem } from '@metro/shared/problem';
import { createLogger } from '@metro/shared/observability';
import { createApp } from './app.js';
import { ConfigError, loadConfig, type Config } from './config.js';
import { createPool } from './infra/db.js';

let config: Config;
let auth: AuthConfig;
const logger = createLogger('core-api');
try {
  config = loadConfig();
  auth = loadAuthConfig(process.env, { serviceToken: 'required' }); // REQ-ACC-09, DD-04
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

const stop = () => server.close(() => void pool.end());
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
