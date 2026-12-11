/**
 * Consumer of `disruption.*` v1 events (TASK-NOT-09; design §5; FD-06, FD-07, FD-10; DD-03..DD-05).
 *
 * Topology: durable queue `notification-service.disruption-events` bound to `metro.events` with
 * `disruption.*`, dead-lettered through `metro.dlx` to `<queue>.dlq` (`assertConsumerQueue`).
 * Prefetch 1. Each event is processed in one transaction that writes the notifications and the
 * processed record before the ack (ADR-0005).
 */
import {
  ack,
  assertConsumerQueue,
  connect,
  consume,
  deadLetter,
  jsonLog,
  retry,
  type Consumer,
  type ConsumedMessage,
  type HandlerResult,
  type LogFn,
} from '@metro/shared/events';
import type { ChannelModel } from 'amqplib';
import type pg from 'pg';
import { isConnectionError, withTransaction, type Tx } from '../../infra/db.js';
import { parseDisruptionEvent, type DisruptionEvent } from './event.schemas.js';
import { messageText } from './message-text.js';
import {
  insertNotifications,
  isProcessed,
  lastVersion,
  lockDisruption,
  recordProcessed,
  selectRecipients,
} from './recipients.repository.js';

export const DEFAULT_QUEUE = 'notification-service.disruption-events';
export const BINDING_KEYS = ['disruption.*'];
/** FD-10 (3): attempts for an error that is not a database outage, per run of the process. */
export const MAX_ATTEMPTS = 5;
/** DD-05: 1, 2, 4, 8, 16 s, at most 30 s. */
export const DEFAULT_BACKOFF = { initialMs: 1_000, maxMs: 30_000 };

export type Outcome = 'notified' | 'stale' | 'duplicate';

/** Design §5, inside one transaction. */
export async function processEvent(tx: Tx, event: DisruptionEvent): Promise<{ outcome: Outcome; notifications: number }> {
  const { disruptionId, version } = event.payload;
  await lockDisruption(tx, disruptionId);

  if (await isProcessed(tx, event.eventId)) return { outcome: 'duplicate', notifications: 0 };

  const last = await lastVersion(tx, disruptionId);
  if (last !== null && version <= last) {
    await recordProcessed(tx, event, 'stale');
    return { outcome: 'stale', notifications: 0 };
  }

  const recipients = await selectRecipients(tx, event);
  const notifications = await insertNotifications(tx, event, recipients, messageText(event));
  await recordProcessed(tx, event, 'notified');
  return { outcome: 'notified', notifications };
}

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

export interface HandlerOptions {
  pool: pg.Pool;
  log: LogFn;
  backoff: { initialMs: number; maxMs: number };
}

/** Classifies each message into ack / retry / deadLetter (design §5, table of FD-10). */
export function createHandler(options: HandlerOptions): (message: ConsumedMessage) => Promise<HandlerResult> {
  const { pool, log, backoff } = options;
  // In memory, per eventId; cleared on ack or dead-letter (DD-05: a restart resets them).
  const failures = new Map<string, { generic: number; total: number }>();

  return async (message) => {
    let raw: unknown;
    try {
      raw = JSON.parse(message.content.toString('utf8'));
    } catch {
      log('warn', 'invalid event: the body is not JSON', { messageId: message.messageId, routingKey: message.routingKey });
      return deadLetter('body is not JSON');
    }

    const parsed = parseDisruptionEvent(raw);
    if (!parsed.success) {
      const eventId = (raw as { eventId?: unknown } | null)?.eventId;
      log('warn', 'invalid event: sent to the dead-letter queue', {
        eventId: typeof eventId === 'string' ? eventId : undefined,
        routingKey: message.routingKey,
        reason: parsed.reason,
      });
      return deadLetter(parsed.reason);
    }

    const event = parsed.event;
    const ids = {
      eventId: event.eventId,
      eventType: event.eventType,
      disruptionId: event.payload.disruptionId,
      version: event.payload.version,
      correlationId: event.correlationId,
    };

    try {
      const result = await withTransaction(pool, (tx) => processEvent(tx, event));
      failures.delete(event.eventId);
      log('info', 'event processed', { ...ids, ...result });
      return ack();
    } catch (error) {
      const count = failures.get(event.eventId) ?? { generic: 0, total: 0 };
      count.total += 1;
      const delayMs = Math.min(backoff.initialMs * 2 ** (count.total - 1), backoff.maxMs);

      if (isConnectionError(error)) {
        failures.set(event.eventId, count);
        log('warn', 'database unavailable; the event will be retried', { ...ids, delayMs, error: errorText(error) });
        return retry(delayMs);
      }

      count.generic += 1;
      if (count.generic >= MAX_ATTEMPTS) {
        failures.delete(event.eventId);
        log('error', `event processing failed (attempt ${count.generic} of ${MAX_ATTEMPTS}); sent to the dead-letter queue`, {
          ...ids,
          error: errorText(error),
        });
        return deadLetter(errorText(error));
      }

      failures.set(event.eventId, count);
      log('warn', `event processing failed (attempt ${count.generic} of ${MAX_ATTEMPTS}); the event will be retried`, {
        ...ids,
        delayMs,
        error: errorText(error),
      });
      return retry(delayMs);
    }
  };
}

export interface DisruptionEventsConsumer {
  /** Registered on the queue (DD-08, `/worker-health`). */
  isReady(): boolean;
  stop(): Promise<void>;
}

export interface ConsumerOptions {
  pool: pg.Pool;
  amqpUrl: string;
  /** Defaults to `notification-service.disruption-events`; tests use their own queue. */
  queue?: string;
  backoff?: { initialMs: number; maxMs: number };
  log?: LogFn;
  /** Wait before reconnecting to RabbitMQ after a failure. Default 5000 ms. */
  reconnectDelayMs?: number;
}

/**
 * Connects, declares the topology and consumes. If RabbitMQ is unreachable or the connection drops,
 * it reconnects in the background, so the HTTP API keeps working (NFR-1). Resolves after the first
 * attempt, successful or not.
 */
export async function startDisruptionEventsConsumer(options: ConsumerOptions): Promise<DisruptionEventsConsumer> {
  const queue = options.queue ?? DEFAULT_QUEUE;
  const log = options.log ?? jsonLog;
  const reconnectDelayMs = options.reconnectDelayMs ?? 5_000;
  const handler = createHandler({ pool: options.pool, log, backoff: options.backoff ?? DEFAULT_BACKOFF });

  let stopping = false;
  let connection: ChannelModel | undefined;
  let consumer: Consumer | undefined;
  let timer: NodeJS.Timeout | undefined;

  const scheduleReconnect = () => {
    if (stopping || timer) return;
    timer = setTimeout(() => {
      timer = undefined;
      void run();
    }, reconnectDelayMs);
  };

  async function run(): Promise<void> {
    try {
      const current = await connect(options.amqpUrl);
      connection = current;
      current.on('error', () => undefined);
      current.on('close', () => {
        if (connection === current) connection = undefined;
        consumer = undefined;
        if (!stopping) {
          log('warn', 'RabbitMQ connection closed; reconnecting', { queue });
          scheduleReconnect();
        }
      });

      const channel = await current.createChannel();
      channel.on('error', () => undefined);
      channel.on('close', () => {
        if (!stopping) void current.close().catch(() => undefined);
      });
      await assertConsumerQueue(channel, { queue, bindingKeys: BINDING_KEYS });
      consumer = await consume(channel, queue, handler, { prefetch: 1, log });
      log('info', 'disruption events consumer started', { queue });
    } catch (error) {
      log('warn', 'could not start the disruption events consumer; retrying', { queue, error: errorText(error) });
      await connection?.close().catch(() => undefined);
      scheduleReconnect();
    }
  }

  await run();

  return {
    isReady: () => !stopping && consumer !== undefined,
    async stop() {
      stopping = true;
      if (timer) clearTimeout(timer);
      await consumer?.stop();
      await connection?.close().catch(() => undefined);
    },
  };
}
