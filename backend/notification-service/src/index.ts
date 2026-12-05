import { app } from './app.js';
import { migrate } from './db.js';
import { requireAuthConfiguration } from './notifications.js';
import { startConsumer } from './consumer.js';

const port = Number(process.env.PORT ?? 3003);
const host = process.env.HOST ?? '127.0.0.1';

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be a valid TCP port');
}

requireAuthConfiguration();
await migrate();
const server = app.listen(port, host, () => {
  console.log(`notification-service listening on http://${host}:${port}`);
});
const stopConsumer = startConsumer();

process.on('SIGTERM', () => { stopConsumer(); server.close(); });
process.on('SIGINT', () => { stopConsumer(); server.close(); });

