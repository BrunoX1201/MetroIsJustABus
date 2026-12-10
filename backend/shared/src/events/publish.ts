import type { ConfirmChannel } from 'amqplib';
import type { EventEnvelope } from './envelope.js';

// STUB (TASK-DIS-04, red phase).
export async function publish(channel: ConfirmChannel, event: EventEnvelope, options: { exchange?: string } = {}): Promise<void> {
  void channel; void event; void options;
}
