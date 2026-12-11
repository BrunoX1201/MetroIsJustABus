// Outbox relay (TASK-DIS-07). Stub for the red tests of TASK-DIS-06.
import type pg from 'pg';

export interface OutboxRelayOptions {
  pool: pg.Pool;
  amqpUrl: string;
  /** Polling period (design §5.3, OUTBOX_POLL_MS). Default 1000 ms. */
  pollMs?: number;
  /** Reconnection backoff bounds (design §5.3: 1 s to 30 s). */
  minBackoffMs?: number;
  maxBackoffMs?: number;
}

export interface OutboxRelay {
  stop(): Promise<void>;
}

export function startOutboxRelay(_options: OutboxRelayOptions): OutboxRelay {
  return { stop: async () => undefined };
}
