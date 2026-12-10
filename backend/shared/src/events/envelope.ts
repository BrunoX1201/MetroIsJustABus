export interface EventEnvelope<TPayload = unknown> {
  eventId: string;
  eventType: string;
  schemaVersion: number;
  occurredAt: string;
  producer: string;
  correlationId: string;
  payload: TPayload;
}

export interface CreateEventInput<TPayload> {
  eventType: string;
  schemaVersion?: number;
  producer: string;
  correlationId: string;
  payload: TPayload;
  eventId?: string;
  now?: Date;
}

// STUB (TASK-DIS-04, red phase).
export function createEvent<TPayload>(input: CreateEventInput<TPayload>): EventEnvelope<TPayload> {
  void input;
  return {} as EventEnvelope<TPayload>;
}
