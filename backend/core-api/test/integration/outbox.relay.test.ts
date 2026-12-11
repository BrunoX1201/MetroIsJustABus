/**
 * Acceptance tests AC-22 and AC-23 of `disruptions` (TASK-DIS-06, TASK-DIS-07): the outbox relay
 * with a real PostgreSQL and RabbitMQ (DD-07, DD-12). AC-23 stops the broker with a TCP proxy that
 * the test controls (R-13), so the relay keeps the same AMQP URL.
 */
import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, test } from 'node:test';
import { assertTopology, connect, createEvent, EVENTS_EXCHANGE, type EventEnvelope } from '@metro/shared/events';
import type { Channel, ChannelModel } from 'amqplib';
import { createApp } from '../../src/app.js';
import { withTransaction } from '../../src/infra/db.js';
import { outbox } from '../../src/modules/outbox/outbox.repository.js';
import { startOutboxRelay, type OutboxRelay } from '../../src/modules/outbox/outbox.relay.js';
import { at, D, eventually, HOUR, startHarness, type Harness } from '../support/disruptions.js';
import { dep, T1 } from '../support/network.js';
import { startTcpProxy, type TcpProxy } from '../support/tcp-proxy.js';

const amqpUrl = process.env.TEST_AMQP_URL;
const skip =
  (!process.env.TEST_DATABASE_URL || !amqpUrl) && !process.env.CI
    ? 'Set TEST_DATABASE_URL and TEST_AMQP_URL to run the outbox relay tests'
    : false;

let h: Harness;
let connection: ChannelModel;
let channel: Channel;
let queue: string;
let proxy: TcpProxy;
const received: EventEnvelope[] = [];
const relays: OutboxRelay[] = [];

const FAST = { pollMs: 100, minBackoffMs: 100, maxBackoffMs: 500 };

before(async () => {
  if (skip) return;
  assert.ok(amqpUrl, 'TEST_AMQP_URL is required in CI');
  h = await startHarness('dis07');
  connection = await connect(amqpUrl);
  channel = await connection.createChannel();
  await assertTopology(channel);
  ({ queue } = await channel.assertQueue('', { exclusive: true, autoDelete: true }));
  await channel.bindQueue(queue, EVENTS_EXCHANGE, 'disruption.registered');
  await channel.consume(queue, (message) => {
    if (message) received.push(JSON.parse(message.content.toString('utf8')) as EventEnvelope);
  }, { noAck: true });
  const target = new URL(amqpUrl);
  proxy = await startTcpProxy({ host: target.hostname, port: Number(target.port || 5672) });
});

after(async () => {
  if (skip) return;
  await Promise.all(relays.map((relay) => relay.stop()));
  await proxy?.close();
  await connection?.close();
  await h?.close();
});

beforeEach(async () => {
  if (skip) return;
  await Promise.all(relays.splice(0).map((relay) => relay.stop()));
  proxy.resume();
  received.length = 0;
  await h.reset();
});

function testEvent(): EventEnvelope {
  return createEvent({ eventType: 'disruption.registered', producer: 'core-api', correlationId: 'outbox-relay-test', payload: {} });
}

function relay(url = amqpUrl!): OutboxRelay {
  const started = startOutboxRelay({ pool: h.db.pool, amqpUrl: url, ...FAST });
  relays.push(started);
  return started;
}

async function publishedAt(eventId: string): Promise<Date | null | undefined> {
  const { rows } = await h.db.pool.query<{ published_at: Date | null }>('SELECT published_at FROM outbox_events WHERE id = $1', [eventId]);
  return rows[0]?.published_at;
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test('should publish only the committed event, mark it published, and publish after a relay restart (AC-22)', { skip }, async () => {
  const committed = testEvent();
  const aborted = testEvent();
  await withTransaction(h.db.pool, (tx) => outbox.add(tx, committed));
  await assert.rejects(
    withTransaction(h.db.pool, async (tx) => {
      await outbox.add(tx, aborted);
      throw new Error('abort');
    }),
  );

  const first = relay();
  await eventually(async () => {
    assert.ok(received.some((event) => event.eventId === committed.eventId), 'the committed event did not reach the queue');
    assert.ok(await publishedAt(committed.eventId), 'published_at is not set');
  });
  await pause(500);
  assert.ok(!received.some((event) => event.eventId === aborted.eventId), 'the aborted event was published');
  assert.equal(await publishedAt(aborted.eventId), undefined);

  await first.stop();
  const later = testEvent();
  await withTransaction(h.db.pool, (tx) => outbox.add(tx, later));
  await pause(500);
  assert.ok(!received.some((event) => event.eventId === later.eventId), 'published while the relay was stopped');
  relay();
  await eventually(async () => {
    assert.ok(received.some((event) => event.eventId === later.eventId), 'not published after the relay restarted');
  });
});

test('should accept a registration while RabbitMQ is down and publish it when it comes back (AC-23)', { skip }, async () => {
  relay(proxy.url(amqpUrl!));
  proxy.pause(); // the broker is "stopped" for the relay

  const response = await h.call('POST', '/v1/disruptions', {
    token: h.st1.token,
    key: 'dis-key-K6',
    body: {
      type: 'delay',
      tripIds: [T1],
      startsAt: at(dep(T1, D).getTime() - HOUR),
      endsAt: at(dep(T1, D).getTime() + HOUR),
      delayMinutes: 10,
    },
  });

  assert.equal(response.status, 201, JSON.stringify(response.body));
  const [event] = await h.events('disruption.registered');
  assert.ok(event, 'no event in the outbox');
  const eventId = (event as unknown as EventEnvelope).eventId;
  await pause(1_000);
  assert.equal(await publishedAt(eventId), null);

  proxy.resume();
  await eventually(async () => {
    assert.ok(received.some((e) => e.eventId === eventId), 'the event was not published after RabbitMQ came back');
    assert.ok(await publishedAt(eventId), 'published_at is not set');
  }, 30_000);
});

/** GET `path` on a `createApp` built with `workers` (undefined = WORKERS=off), listening on port 0. */
async function getStatus(workers: OutboxRelay | undefined, path: string): Promise<{ status: number; body: unknown }> {
  const server = createApp({ pool: h.db.pool, workers }).listen(0, '127.0.0.1');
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

test('should answer /worker-health 503 until the relay has a channel and a clean cycle, then 200 (AC-38)', { skip }, async () => {
  proxy.pause(); // RabbitMQ unreachable while the relay starts
  const started = relay(proxy.url(amqpUrl!));
  await pause(300);

  assert.deepEqual(await getStatus(started, '/worker-health'), { status: 503, body: { status: 'not_ready' } });
  assert.equal(started.isReady(), false);
  assert.equal((await getStatus(started, '/health')).status, 200);

  proxy.resume();
  await eventually(async () => assert.equal((await getStatus(started, '/worker-health')).status, 200), 10_000);
  assert.equal(started.isReady(), true);
});

test('should answer /worker-health 503 with WORKERS=off while /health answers 200 (AC-38)', { skip }, async () => {
  assert.deepEqual(await getStatus(undefined, '/worker-health'), { status: 503, body: { status: 'workers_off' } });
  assert.equal((await getStatus(undefined, '/health')).status, 200);
});
