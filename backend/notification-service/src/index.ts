import { createLogger } from '@metro/shared/observability';
const logger = createLogger('notification-service');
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
  logger.error('Invalid configuration', { code: error.name });
  process.exit(1);
}

configureAuth(config.auth);
// The proxy strips /api/notifications (frontend/nginx.conf), so problems show the public path.
configureProblem({ publicPathPrefix: '/api/notifications' });

// The pool connects lazily: the HTTP server starts even when the database is down (AC-24).
const pool = createPool({ connectionString: config.databaseUrl });
// Late-bound: the consumer starts after the server, so a broker outage never delays the HTTP API.
const workers = config.workers ? { isReady: () => consumer?.isReady() ?? false } : undefined;
const server = createApp({ pool, workers }).listen(config.port, config.host, () => {
  logger.info('Notification service listening');
});

// The consumer reconnects in the background, so a broker outage never stops the HTTP API (NFR-1).
let consumer: DisruptionEventsConsumer | undefined;
if (config.workers) {
  consumer = await startDisruptionEventsConsumer({ pool, amqpUrl: config.amqpUrl });
}

let stopping = false;
async function shutdown(): Promise<void> {
  if (stopping) return;
  stopping = true;
  setTimeout(() => process.exit(1), 25_000).unref(); // DD-08: forced exit before docker stop -t 30
  server.close();
  await consumer?.stop().catch(() => undefined);
  await pool.end().catch(() => undefined);
}

process.on('SIGTERM', () => void shutdown());
process.on('SIGINT', () => void shutdown());
