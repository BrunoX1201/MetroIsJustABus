/**
 * Integration tests of `@metro/shared/events` (TASK-DIS-04) against a real RabbitMQ
 * (`TEST_AMQP_URL`; in CI, the `rabbitmq` service of the pipeline).
 *
 * Every test declares its own queue (bound to `metro.events` with a routing key that only that test
 * publishes), so the tests do not see each other's messages and can run in any order.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import type { Channel, ChannelModel, ConfirmChannel } from 'amqplib';
import {
  ack,
  assertConsumerQueue,
  assertTopology,
  connect,
  consume,
  createEvent,
  deadLetter,
  DEAD_LETTER_EXCHANGE,
  EVENTS_EXCHANGE,
  publish,
  retry,
  type ConsumedMessage,
  type EventEnvelope,
} from '../../src/events/index.js';

const url = process.env.TEST_AMQP_URL;
const skip = !url && !process.env.CI ? 'Set TEST_AMQP_URL to run RabbitMQ integration tests' : false;

let connection: ChannelModel;
let publisher: ConfirmChannel;
let admin: Channel;
const queues: string[] = [];

before(async () => {
  if (skip) return;
  assert.ok(url, 'TEST_AMQP_URL is required in CI');
  connection = await connect(url);
  publisher = await connection.createConfirmChannel();
  admin = await connection.createChannel();
  await assertTopology(publisher);
});

after(async () => {
  if (skip) return;
  for (const queue of queues) {
    await admin.deleteQueue(queue);
    await admin.deleteQueue(`${queue}.dlq`);
  }
  await connection?.close();
});

/** Waits for `condition` to hold, polling every 25 ms, and fails after `timeoutMs` (no fixed sleeps). */
async function waitFor(condition: () => boolean | Promise<boolean>, timeoutMs: number, what: string): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!(await condition())) {
    if (Date.now() > deadline) assert.fail(`timed out after ${timeoutMs} ms waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

/** A fresh queue bound to a routing key used only by the calling test. */
async function freshQueue(): Promise<{ queue: string; eventType: string }> {
  const id = randomUUID();
  const queue = `shared-events-test.${id}`;
  const eventType = `sharedtest.${id.replaceAll('-', '')}.happened`;
  queues.push(queue);
  await assertConsumerQueue(admin, { queue, bindingKeys: [eventType] });
  return { queue, eventType };
}

function testEvent(eventType: string): EventEnvelope<{ value: number }> {
  return createEvent({ eventType, producer: 'shared-test', correlationId: randomUUID(), payload: { value: 42 } });
}

test('should consume the published event with the same eventId when it is published to metro.events', { skip }, async () => {
  const { queue, eventType } = await freshQueue();
  const event = testEvent(eventType);
  const received: ConsumedMessage[] = [];
  const channel = await connection.createChannel();
  const consumer = await consume(channel, queue, async (message) => {
    received.push(message);
    return ack();
  });

  try {
    await publish(publisher, event);
    await waitFor(() => received.length === 1, 5_000, 'the event to be consumed');

    const [message] = received;
    assert.deepEqual(JSON.parse(message.content.toString('utf8')), event);
    assert.equal(message.routingKey, eventType);
    assert.equal(message.messageId, event.eventId);
    assert.equal(message.properties.contentType, 'application/json');
    assert.equal(message.properties.deliveryMode, 2);
    assert.equal(message.redelivered, false);
  } finally {
    await consumer.stop();
    await channel.close();
  }
});

test('should deliver the message again after the delay when the handler returns retry', { skip }, async () => {
  const { queue, eventType } = await freshQueue();
  const deliveries: { at: number; redelivered: boolean }[] = [];
  const channel = await connection.createChannel();
  const consumer = await consume(channel, queue, async (message) => {
    deliveries.push({ at: Date.now(), redelivered: message.redelivered });
    return deliveries.length === 1 ? retry(300) : ack();
  });

  try {
    await publish(publisher, testEvent(eventType));
    await waitFor(() => deliveries.length === 2, 5_000, 'the second delivery');

    assert.ok(deliveries[1].at - deliveries[0].at >= 300, 'the retry waited for the delay');
    assert.equal(deliveries[1].redelivered, true);
    await waitFor(async () => (await admin.checkQueue(queue)).messageCount === 0, 2_000, 'the queue to be empty');
    assert.equal(deliveries.length, 2, 'acked once and not delivered again');
  } finally {
    await consumer.stop();
    await channel.close();
  }
});

// notifications AC-29 (REQ-NOT-11, DD-08): stop() does not wait for a retry delay; the message goes back to the queue.
test('should requeue at once and stop within 5 s when stopped during a retry delay', { skip }, async () => {
  const { queue, eventType } = await freshQueue();
  let deliveries = 0;
  const channel = await connection.createChannel();
  const consumer = await consume(channel, queue, async () => {
    deliveries += 1;
    return retry(30_000);
  });

  try {
    await publish(publisher, testEvent(eventType));
    await waitFor(() => deliveries === 1, 5_000, 'the first delivery');

    const started = Date.now();
    await consumer.stop();
    assert.ok(Date.now() - started < 5_000, `stop() took ${Date.now() - started} ms`);
    await waitFor(async () => (await admin.checkQueue(queue)).messageCount === 1, 2_000, 'the message to be back in the queue');
    assert.equal((await admin.checkQueue(`${queue}.dlq`)).messageCount, 0, 'not dead-lettered');
  } finally {
    await consumer.stop();
    await channel.close().catch(() => undefined);
  }
});

test('should move the message to the dead-letter queue when the handler returns deadLetter', { skip }, async () => {
  const { queue, eventType } = await freshQueue();
  const event = testEvent(eventType);
  let calls = 0;
  const channel = await connection.createChannel();
  const consumer = await consume(channel, queue, async () => {
    calls += 1;
    return deadLetter('invalid event');
  });

  try {
    await publish(publisher, event);
    await waitFor(async () => (await admin.checkQueue(`${queue}.dlq`)).messageCount === 1, 5_000, 'the message in the DLQ');

    const dead = await admin.get(`${queue}.dlq`, { noAck: true });
    assert.ok(dead, 'a message is in the DLQ');
    assert.equal(JSON.parse(dead.content.toString('utf8')).eventId, event.eventId);
    assert.equal(dead.fields.exchange, DEAD_LETTER_EXCHANGE);
    assert.equal(dead.fields.routingKey, queue, 'routed by x-dead-letter-routing-key');
    assert.equal(calls, 1);
    assert.equal((await admin.checkQueue(queue)).messageCount, 0);
  } finally {
    await consumer.stop();
    await channel.close();
  }
});

test('should deliver the message again when the handler throws', { skip }, async () => {
  const { queue, eventType } = await freshQueue();
  let calls = 0;
  const channel = await connection.createChannel();
  const consumer = await consume(
    channel,
    queue,
    async () => {
      calls += 1;
      if (calls === 1) throw new Error('unexpected handler failure');
      return ack();
    },
    { errorRetryDelayMs: 50, log: () => undefined },
  );

  try {
    await publish(publisher, testEvent(eventType));
    await waitFor(() => calls === 2, 5_000, 'the delivery after the failure');
    await waitFor(async () => (await admin.checkQueue(queue)).messageCount === 0, 2_000, 'the queue to be empty');
  } finally {
    await consumer.stop();
    await channel.close();
  }
});

test('should process one message at a time when prefetch is 1', { skip }, async () => {
  const { queue, eventType } = await freshQueue();
  let running = 0;
  let maxRunning = 0;
  let done = 0;
  const channel = await connection.createChannel();
  const consumer = await consume(channel, queue, async () => {
    running += 1;
    maxRunning = Math.max(maxRunning, running);
    await new Promise((resolve) => setTimeout(resolve, 50));
    running -= 1;
    done += 1;
    return ack();
  });

  try {
    await Promise.all([1, 2, 3].map(() => publish(publisher, testEvent(eventType))));
    await waitFor(() => done === 3, 5_000, 'three messages to be processed');
    assert.equal(maxRunning, 1);
  } finally {
    await consumer.stop();
    await channel.close();
  }
});

test('should reject the publish when the broker does not confirm it', { skip }, async () => {
  const channel = await connection.createConfirmChannel();
  channel.on('error', () => undefined); // the broker closes the channel (404 NOT_FOUND)
  const event = testEvent('sharedtest.unrouted.happened');

  await assert.rejects(publish(channel, event, { exchange: `missing-exchange-${randomUUID()}` }));
});

test('should declare metro.events as a durable topic exchange when the topology is asserted', { skip }, async () => {
  // checkExchange fails if the exchange does not exist; assertExchange with other arguments would fail too.
  await admin.checkExchange(EVENTS_EXCHANGE);
  await admin.assertExchange(EVENTS_EXCHANGE, 'topic', { durable: true });
});
