/**
 * Event envelope of `.ai/steering/conventions.md` (Events) and `backend/contracts/events/README.md`.
 * The payload of each event type and version is defined by its JSON Schema in `backend/contracts/events/`.
 */
import { v7 as uuidv7 } from 'uuid';

export interface EventEnvelope<TPayload = unknown> {
  /** UUID v7; also the AMQP `messageId` and the consumers' idempotency key. */
  eventId: string;
  /** `<aggregate>.<past-fact>`; also the routing key on `metro.events`. */
  eventType: string;
  schemaVersion: number;
  /** UTC instant, ISO 8601 with `Z`. */
  occurredAt: string;
  producer: string;
  correlationId: string;
  payload: TPayload;
}

export interface CreateEventInput<TPayload> {
  eventType: string;
  /** Defaults to 1. */
  schemaVersion?: number;
  producer: string;
  /** 1–128 characters (contract); usually the request's correlation id. */
  correlationId: string;
  payload: TPayload;
  /** Defaults to a new UUID v7. */
  eventId?: string;
  /** Clock for `occurredAt`; defaults to now. */
  now?: Date;
}

export function createEvent<TPayload>(input: CreateEventInput<TPayload>): EventEnvelope<TPayload> {
  if (input.correlationId.length < 1 || input.correlationId.length > 128) {
    throw new RangeError('correlationId must have between 1 and 128 characters');
  }

  return {
    eventId: input.eventId ?? uuidv7(),
    eventType: input.eventType,
    schemaVersion: input.schemaVersion ?? 1,
    occurredAt: (input.now ?? new Date()).toISOString(),
    producer: input.producer,
    correlationId: input.correlationId,
    payload: input.payload,
  };
}
