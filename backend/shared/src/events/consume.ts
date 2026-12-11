/**
 * Consumption with manual acknowledgement (ADR-0005; `notifications` design §5 and DD-05).
 *
 * The handler classifies each message and returns:
 * - `ack()`: processed, repeated or stale → `ack`;
 * - `retry(delayMs)`: wait `delayMs`, then `nack` with requeue (the message comes back, `redelivered`);
 * - `deadLetter(reason)`: `nack` without requeue → the queue's dead-letter exchange.
 * A handler that throws is treated as `retry(errorRetryDelayMs)`; the handler is expected to
 * classify its own errors, so this is only a safety net.
 */
import type { Channel, ConsumeMessage, MessageProperties } from 'amqplib';

export type HandlerResult =
  | { kind: 'ack' }
  | { kind: 'retry'; delayMs: number }
  | { kind: 'deadLetter'; reason: string };

export const ack = (): HandlerResult => ({ kind: 'ack' });
export const retry = (delayMs: number): HandlerResult => ({ kind: 'retry', delayMs: Math.max(0, delayMs) });
export const deadLetter = (reason: string): HandlerResult => ({ kind: 'deadLetter', reason });

export interface ConsumedMessage {
  /** Raw body; the handler parses and validates it. */
  content: Buffer;
  routingKey: string;
  messageId: string | undefined;
  /** True when the broker delivered it before (e.g. after `retry`). */
  redelivered: boolean;
  properties: MessageProperties;
}

export type LogFn = (level: 'info' | 'warn' | 'error', message: string, fields?: Record<string, unknown>) => void;

/** One JSON line per log entry on stdout/stderr. */
export const jsonLog: LogFn = (level, message, fields = {}) => {
  const line = JSON.stringify({ level, time: new Date().toISOString(), message, ...fields });
  if (level === 'error') console.error(line);
  else console.log(line);
};

export interface ConsumeOptions {
  /** Messages in flight per consumer. Default 1 (DD-05). */
  prefetch?: number;
  /** Delay before requeueing a message whose handler threw. Default 1000 ms. */
  errorRetryDelayMs?: number;
  log?: LogFn;
}

export interface Consumer {
  /** Cancels the consumer and waits for the message being handled, if any. */
  stop(): Promise<void>;
}

export async function consume(
  channel: Channel,
  queue: string,
  handler: (message: ConsumedMessage) => Promise<HandlerResult>,
  options: ConsumeOptions = {},
): Promise<Consumer> {
  const log = options.log ?? jsonLog;
  const errorRetryDelayMs = options.errorRetryDelayMs ?? 1_000;
  const inFlight = new Set<Promise<void>>();
  const waits = new Set<() => void>(); // retry delays that stop() ends at once (notifications DD-08)
  let stopping = false;

  await channel.prefetch(options.prefetch ?? 1);

  const settle = async (message: ConsumeMessage) => {
    const fields = { queue, messageId: message.properties.messageId, routingKey: message.fields.routingKey };
    let result: HandlerResult;
    try {
      result = await handler({
        content: message.content,
        routingKey: message.fields.routingKey,
        messageId: message.properties.messageId,
        redelivered: message.fields.redelivered,
        properties: message.properties,
      });
    } catch (error) {
      log('error', 'event handler failed; the message will be delivered again', {
        ...fields,
        error: error instanceof Error ? error.message : String(error),
      });
      result = retry(errorRetryDelayMs);
    }

    try {
      if (result.kind === 'ack') {
        channel.ack(message);
      } else if (result.kind === 'deadLetter') {
        log('warn', 'message sent to the dead-letter queue', { ...fields, reason: result.reason });
        channel.nack(message, false, false);
      } else {
        if (result.delayMs > 0 && !stopping) {
          await new Promise<void>((resolve) => {
            const done = () => {
              clearTimeout(timer);
              waits.delete(done);
              resolve();
            };
            const timer = setTimeout(done, result.delayMs);
            waits.add(done);
          });
        }
        channel.nack(message, false, true);
      }
    } catch (error) {
      // The channel closed meanwhile: the broker requeues every unacknowledged message itself.
      log('warn', 'could not settle the message; the broker will deliver it again', {
        ...fields,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  };

  const { consumerTag } = await channel.consume(
    queue,
    (message) => {
      if (message === null) {
        log('warn', 'consumer cancelled by the broker', { queue });
        return;
      }
      const work = settle(message).finally(() => inFlight.delete(work));
      inFlight.add(work);
    },
    { noAck: false },
  );

  return {
    async stop() {
      if (stopping) return;
      stopping = true;
      try {
        await channel.cancel(consumerTag);
      } catch {
        // Channel already closed: nothing to cancel.
      }
      for (const done of [...waits]) done();
      await Promise.allSettled([...inFlight]);
    },
  };
}
