import { configureAuth } from '@metro/shared/auth';
import { configureProblem } from '@metro/shared/problem';
import { ConfigError, loadConfig, type Config } from './config.js';
import { createApp } from './app.js';
import { createPool } from './infra/db.js';
import { startDisruptionEventsConsumer, type DisruptionEventsConsumer } from './modules/disruption-events/consumer.js';

let config: Config;
try {
  config = loadConfig();
} catch (error) {
  if (!(error instanceof ConfigError)) throw error;
  console.error(`notification-service: invalid configuration. ${error.message}`);
  process.exit(1);
}

configureAuth(config.auth);
// The proxy strips /api/notifications (frontend/nginx.conf), so problems show the public path.
configureProblem({ publicPathPrefix: '/api/notifications' });

// The pool connects lazily: the HTTP server starts even when the database is down (AC-24).
const pool = createPool({ connectionString: config.databaseUrl });
const server = createApp({ pool }).listen(config.port, config.host, () => {
  console.log(`notification-service listening on http://${config.host}:${config.port}`);
});

// The consumer reconnects in the background, so a broker outage never stops the HTTP API (NFR-1).
let consumer: DisruptionEventsConsumer | undefined;
if (config.consumerEnabled) {
  consumer = await startDisruptionEventsConsumer({ pool, amqpUrl: config.amqpUrl });
}

let stopping = false;
async function shutdown(): Promise<void> {
  if (stopping) return;
  stopping = true;
  server.close();
  await consumer?.stop().catch(() => undefined);
  await pool.end().catch(() => undefined);
}

process.on('SIGTERM', () => void shutdown());
process.on('SIGINT', () => void shutdown());
