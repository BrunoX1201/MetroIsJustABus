import { app } from './app.js';
import { createLogger } from '@metro/shared/observability';

const port = Number(process.env.PORT ?? 3002);
const host = process.env.HOST ?? '127.0.0.1';
const logger = createLogger('validation-service');

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be a valid TCP port');
}

const server = app.listen(port, host, () => {
  logger.info('Validation service listening');
});

process.on('SIGTERM', () => server.close());
process.on('SIGINT', () => server.close());

