import type pg from 'pg';
import type { LogFn } from '@metro/shared/events';

export interface DisruptionEventsConsumer {
  stop(): Promise<void>;
}

export interface ConsumerOptions {
  pool: pg.Pool;
  amqpUrl: string;
  queue?: string;
  backoff?: { initialMs: number; maxMs: number };
  log?: LogFn;
}

// STUB (TASK-NOT-05, red phase): implemented by TASK-NOT-09.
export async function startDisruptionEventsConsumer(options: ConsumerOptions): Promise<DisruptionEventsConsumer> {
  void options;
  return { stop: async () => undefined };
}
