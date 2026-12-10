import type { Channel, MessageProperties } from 'amqplib';

export type HandlerResult =
  | { kind: 'ack' }
  | { kind: 'retry'; delayMs: number }
  | { kind: 'deadLetter'; reason: string };

export const ack = (): HandlerResult => ({ kind: 'ack' });
export const retry = (delayMs: number): HandlerResult => ({ kind: 'retry', delayMs });
export const deadLetter = (reason: string): HandlerResult => ({ kind: 'deadLetter', reason });

export interface ConsumedMessage {
  content: Buffer;
  routingKey: string;
  messageId: string | undefined;
  redelivered: boolean;
  properties: MessageProperties;
}

export type LogFn = (level: 'info' | 'warn' | 'error', message: string, fields?: Record<string, unknown>) => void;

export interface ConsumeOptions {
  prefetch?: number;
  errorRetryDelayMs?: number;
  log?: LogFn;
}

export interface Consumer {
  stop(): Promise<void>;
}

// STUB (TASK-DIS-04, red phase).
export async function consume(
  channel: Channel,
  queue: string,
  handler: (message: ConsumedMessage) => Promise<HandlerResult>,
  options: ConsumeOptions = {},
): Promise<Consumer> {
  void channel; void queue; void handler; void options;
  return { stop: async () => undefined };
}
