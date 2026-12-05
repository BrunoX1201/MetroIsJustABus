import { app } from './app.js';
import { migrateNetwork } from './network.js';
import { requireAuthConfiguration } from './ticketing.js';
import { startOutboxRelay } from './outbox.js';

const port = Number(process.env.PORT ?? 3001);
const host = process.env.HOST ?? '127.0.0.1';

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be a valid TCP port');
}

requireAuthConfiguration();
await migrateNetwork();
const server = app.listen(port, host, () => {
  console.log(`core-api listening on http://${host}:${port}`);
});
const stopRelay = startOutboxRelay();

process.on('SIGTERM', () => { stopRelay(); server.close(); });
process.on('SIGINT', () => { stopRelay(); server.close(); });

