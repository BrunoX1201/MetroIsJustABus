import { version as sharedVersion } from '@metro/shared';
import { app } from './app.js';
import { ConfigError, loadConfig, type Config } from './config.js';

let config: Config;
try {
  config = loadConfig();
} catch (error) {
  if (!(error instanceof ConfigError)) throw error;
  console.error(`core-api: invalid configuration. ${error.message}`);
  process.exit(1);
}

const server = app.listen(config.port, config.host, () => {
  console.log(`core-api listening on http://${config.host}:${config.port} (@metro/shared ${sharedVersion})`);
});

process.on('SIGTERM', () => server.close());
process.on('SIGINT', () => server.close());
