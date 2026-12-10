import { version as sharedVersion } from '@metro/shared';
import { createApp } from './app.js';
import { ConfigError, loadConfig, type Config } from './config.js';
import { createPool } from './infra/db.js';

let config: Config;
try {
  config = loadConfig();
} catch (error) {
  if (!(error instanceof ConfigError)) throw error;
  console.error(`core-api: invalid configuration. ${error.message}`);
  process.exit(1);
}

const pool = createPool({ connectionString: config.databaseUrl });
const server = createApp({ pool }).listen(config.port, config.host, () => {
  console.log(`core-api listening on http://${config.host}:${config.port} (@metro/shared ${sharedVersion})`);
});

const stop = () => server.close(() => void pool.end());
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
