/**
 * Connection and topology for events on RabbitMQ (ADR-0003; `backend/contracts/events/README.md`, Transport).
 * The producer declares only the exchange; each consumer declares its own queue and dead-letter queue.
 */
import amqp, { type Channel, type ChannelModel } from 'amqplib';

/** Durable topic exchange for all domain events; routing key = `eventType`. */
export const EVENTS_EXCHANGE = 'metro.events';
/** Durable direct exchange for dead letters; routing key = name of the consumer queue. */
export const DEAD_LETTER_EXCHANGE = 'metro.dlx';

export interface ConnectOptions {
  /** Socket connect timeout (principle 10). Default 5000 ms. */
  timeoutMs?: number;
  /** AMQP heartbeat in seconds, so a dead broker is noticed. Default 30. */
  heartbeatSeconds?: number;
}

export async function connect(url: string, options: ConnectOptions = {}): Promise<ChannelModel> {
  const target = new URL(url);
  if (!target.searchParams.has('heartbeat')) {
    target.searchParams.set('heartbeat', String(options.heartbeatSeconds ?? 30));
  }
  return amqp.connect(target.toString(), { timeout: options.timeoutMs ?? 5_000 });
}

/** Declares `metro.events` (durable topic). Producers and consumers call it with the same arguments. */
export async function assertTopology(channel: Channel): Promise<void> {
  await channel.assertExchange(EVENTS_EXCHANGE, 'topic', { durable: true });
}

export interface ConsumerQueueOptions {
  /** Durable queue of the consumer, e.g. `notification-service.disruption-events`. */
  queue: string;
  /** Binding keys on `metro.events`, e.g. `['disruption.*']`. */
  bindingKeys: string[];
}

/**
 * Declares the consumer's durable queue bound to `metro.events`, and its dead-letter queue
 * `<queue>.dlq` bound to `metro.dlx` with the key `<queue>`. The queue sets both
 * `x-dead-letter-exchange` and `x-dead-letter-routing-key`: without the routing key a rejected
 * message would keep its original key (`disruption.registered`, …) and never reach the DLQ
 * (`notifications` R-04).
 */
export async function assertConsumerQueue(channel: Channel, options: ConsumerQueueOptions): Promise<void> {
  const deadLetterQueue = `${options.queue}.dlq`;

  await assertTopology(channel);
  await channel.assertExchange(DEAD_LETTER_EXCHANGE, 'direct', { durable: true });
  await channel.assertQueue(deadLetterQueue, { durable: true });
  await channel.bindQueue(deadLetterQueue, DEAD_LETTER_EXCHANGE, options.queue);

  await channel.assertQueue(options.queue, {
    durable: true,
    arguments: {
      'x-dead-letter-exchange': DEAD_LETTER_EXCHANGE,
      'x-dead-letter-routing-key': options.queue,
    },
  });
  for (const key of options.bindingKeys) {
    await channel.bindQueue(options.queue, EVENTS_EXCHANGE, key);
  }
}
