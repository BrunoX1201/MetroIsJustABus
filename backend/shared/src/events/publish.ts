/**
 * Publication with publisher confirms (ADR-0003, ADR-0005): the promise resolves only when the
 * broker has taken responsibility for the message, so the outbox relay marks an event as published
 * only after that.
 */
import type { ConfirmChannel } from 'amqplib';
import { EVENTS_EXCHANGE } from './amqp.js';
import type { EventEnvelope } from './envelope.js';

export interface PublishOptions {
  /** Defaults to `metro.events`. */
  exchange?: string;
  /** Time to wait for the broker's confirmation (principle 10). Default 5000 ms. */
  timeoutMs?: number;
}

export async function publish(channel: ConfirmChannel, event: EventEnvelope, options: PublishOptions = {}): Promise<void> {
  const exchange = options.exchange ?? EVENTS_EXCHANGE;
  const timeoutMs = options.timeoutMs ?? 5_000;
  const content = Buffer.from(JSON.stringify(event), 'utf8');

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      channel.removeListener('close', onClose);
      if (error) reject(error);
      else resolve();
    };
    const onClose = () => finish(new Error(`Channel closed before the broker confirmed event ${event.eventId}`));
    const timer = setTimeout(
      () => finish(new Error(`Broker did not confirm event ${event.eventId} within ${timeoutMs} ms`)),
      timeoutMs,
    );
    channel.once('close', onClose);

    try {
      channel.publish(
        exchange,
        event.eventType,
        content,
        {
          persistent: true,
          contentType: 'application/json',
          messageId: event.eventId,
          type: event.eventType,
          correlationId: event.correlationId,
          timestamp: Math.floor(Date.parse(event.occurredAt) / 1000),
        },
        (error: unknown) => finish(error ? (error instanceof Error ? error : new Error(String(error))) : undefined),
      );
    } catch (error) {
      finish(error instanceof Error ? error : new Error(String(error)));
    }
  });
}
