import { version as sharedVersion } from '@metro/shared';
import { AuthConfigError, configureAuth, loadAuthConfig, type AuthConfig } from '@metro/shared/auth';
import { configureProblem } from '@metro/shared/problem';
import { createApp } from './app.js';
import { ConfigError, loadConfig, type Config } from './config.js';
import { createPool } from './infra/db.js';

let config: Config;
let auth: AuthConfig;
try {
  config = loadConfig();
  auth = loadAuthConfig(process.env, { serviceToken: 'required' }); // REQ-ACC-09, DD-04
} catch (error) {
  if (!(error instanceof ConfigError || error instanceof AuthConfigError)) throw error;
  console.error(`core-api: invalid configuration. ${error.message}`);
  process.exit(1);
}

configureAuth(auth);
configureProblem({ publicPathPrefix: '/api' }); // the prefix Nginx and Vite strip (DD-06)

const pool = createPool({ connectionString: config.databaseUrl });
const server = createApp({ pool }).listen(config.port, config.host, () => {
  console.log(`core-api listening on http://${config.host}:${config.port} (@metro/shared ${sharedVersion})`);
});

const stop = () => server.close(() => void pool.end());
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
