/**
 * AC-28 of `notifications` (REQ-NOT-11, DD-08; ADR-0014): `/worker-health` follows `isReady()` of the
 * consumer, with real PostgreSQL and RabbitMQ.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { createApp } from '../../src/app.js';
import { startDisruptionEventsConsumer, type DisruptionEventsConsumer } from '../../src/modules/disruption-events/consumer.js';
import { createTestDatabase, waitFor, type TestDatabase } from '../support/database.js';

const databaseUrl = process.env.TEST_DATABASE_URL;
const amqpUrl = process.env.TEST_AMQP_URL;
const skip =
  (!databaseUrl || !amqpUrl) && !process.env.CI
    ? 'Set TEST_DATABASE_URL and TEST_AMQP_URL to run the notification-service integration tests'
    : false;

let db: TestDatabase;
const consumers: DisruptionEventsConsumer[] = [];
const queue = `notification-service-test.worker-health.${randomUUID()}`;

before(async () => {
  if (skip) return;
  assert.ok(databaseUrl && amqpUrl, 'TEST_DATABASE_URL and TEST_AMQP_URL are required in CI');
  db = await createTestDatabase(databaseUrl, 'not16wh');
});

after(async () => {
  if (skip) return;
  await Promise.all(consumers.map((consumer) => consumer.stop()));
  await db?.drop();
});

async function start(url: string): Promise<DisruptionEventsConsumer> {
  const consumer = await startDisruptionEventsConsumer({ pool: db.pool, amqpUrl: url, queue, reconnectDelayMs: 100, log: () => undefined });
  consumers.push(consumer);
  return consumer;
}

async function getStatus(workers: DisruptionEventsConsumer | undefined, path: string): Promise<{ status: number; body: unknown }> {
  const server = createApp({ pool: db.pool, workers }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const { port } = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${port}${path}`);
    const json = response.headers.get('content-type')?.includes('json');
    return { status: response.status, body: json ? await response.json() : await response.text() };
  } finally {
    server.close();
  }
}

test('should answer /worker-health 503 while the consumer cannot reach RabbitMQ (AC-28)', { skip }, async () => {
  const consumer = await start('amqp://metro:metro@127.0.0.1:1');
  assert.deepEqual(await getStatus(consumer, '/worker-health'), { status: 503, body: { status: 'not_ready' } });
  assert.equal(consumer.isReady(), false);
  assert.equal((await getStatus(consumer, '/health')).status, 200);
});

test('should answer /worker-health 200 once the consumer is registered, and 503 after stop (AC-28)', { skip }, async () => {
  const consumer = await start(amqpUrl!);
  await waitFor(async () => (await getStatus(consumer, '/worker-health')).status === 200, 5_000, '/worker-health 200');
  assert.deepEqual(await getStatus(consumer, '/worker-health'), { status: 200, body: { status: 'ok' } });
  await consumer.stop();
  assert.equal((await getStatus(consumer, '/worker-health')).status, 503);
});

test('should answer /worker-health 503 with WORKERS=off while /health answers 200 (AC-28)', { skip }, async () => {
  assert.deepEqual(await getStatus(undefined, '/worker-health'), { status: 503, body: { status: 'workers_off' } });
  assert.equal((await getStatus(undefined, '/health')).status, 200);
});
