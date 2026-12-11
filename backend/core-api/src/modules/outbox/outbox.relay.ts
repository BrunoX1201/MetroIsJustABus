// Outbox relay (TASK-DIS-07; disruptions design §5.3, DD-07; ADR-0005, ADR-0014).
// Polls outbox_events in the core-api process, publishes each row with publisher confirms and marks
// it published in the same transaction that locked it (FOR UPDATE SKIP LOCKED). Without RabbitMQ it
// reconnects with a bounded exponential backoff and never blocks the HTTP requests (NFR-1).
import { assertTopology, connect, jsonLog, publish } from '@metro/shared/events';
import type pg from 'pg';
import { withTransaction } from '../../infra/db.js';
import { claimBatch, markFailed, markPublished } from './outbox.repository.js';

type Connection = Awaited<ReturnType<typeof connect>>;
type ConfirmChannel = Awaited<ReturnType<Connection['createConfirmChannel']>>;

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
  /** Channel open and the last cycle ended without error (disruptions DD-15, `/worker-health`). */
  isReady(): boolean;
  stop(): Promise<void>;
}

const BATCH_SIZE = 50;

const errorName = (error: unknown) =>
  (error as { code?: unknown }).code?.toString() ?? (error instanceof Error ? error.name : 'unknown');

export function startOutboxRelay(options: OutboxRelayOptions): OutboxRelay {
  const pollMs = options.pollMs ?? 1_000;
  const minBackoffMs = options.minBackoffMs ?? 1_000;
  const maxBackoffMs = options.maxBackoffMs ?? 30_000;
  let backoffMs = minBackoffMs;
  let stopped = false;
  let cycleOk = false;
  let timer: NodeJS.Timeout | undefined;
  let connection: Connection | undefined;
  let channel: ConfirmChannel | undefined;
  let running: Promise<void> = Promise.resolve();

  function dropConnection(): void {
    const old = connection;
    connection = undefined;
    channel = undefined;
    old?.close().catch(() => undefined);
  }

  async function ensureChannel(): Promise<ConfirmChannel> {
    if (channel) return channel;
    const opened = await connect(options.amqpUrl);
    // A lost broker emits 'error' then 'close'; the next cycle reconnects.
    opened.on('error', () => undefined);
    opened.on('close', () => {
      if (connection === opened) {
        connection = undefined;
        channel = undefined;
      }
    });
    try {
      const confirm = await opened.createConfirmChannel();
      confirm.on('error', () => undefined);
      await assertTopology(confirm);
      connection = opened;
      channel = confirm;
      return confirm;
    } catch (error) {
      opened.close().catch(() => undefined);
      throw error;
    }
  }

  /** One cycle; returns the delay before the next one. */
  async function cycle(): Promise<number> {
    let confirm: ConfirmChannel;
    try {
      confirm = await ensureChannel();
      backoffMs = minBackoffMs;
    } catch (error) {
      const delay = backoffMs;
      backoffMs = Math.min(backoffMs * 2, maxBackoffMs);
      cycleOk = false;
      jsonLog('warn', 'outbox relay: RabbitMQ unavailable', { error: errorName(error), retryInMs: delay });
      return delay;
    }

    await withTransaction(options.pool, async (tx) => {
      for (const row of await claimBatch(tx, BATCH_SIZE)) {
        try {
          await publish(confirm, row.envelope);
          await markPublished(tx, row.id);
          jsonLog('info', 'outbox relay: event published', {
            eventId: row.id,
            correlationId: row.envelope.correlationId,
          });
        } catch (error) {
          // Stop the cycle so the creation order holds as far as possible (design §5.3).
          await markFailed(tx, row.id, errorName(error));
          dropConnection();
          jsonLog('warn', 'outbox relay: publish failed', {
            eventId: row.id,
            correlationId: row.envelope.correlationId,
            error: errorName(error),
          });
          break;
        }
      }
    });
    cycleOk = true;
    return pollMs;
  }

  async function tick(): Promise<void> {
    if (stopped) return;
    let delay = pollMs;
    try {
      delay = await cycle();
    } catch (error) {
      cycleOk = false;
      jsonLog('error', 'outbox relay: cycle failed', { error: errorName(error) }); // e.g. database down
    }
    if (!stopped) timer = setTimeout(() => (running = tick()), delay);
  }

  running = tick();

  return {
    isReady: () => !stopped && cycleOk && channel !== undefined,
    async stop() {
      stopped = true;
      clearTimeout(timer);
      await running;
      dropConnection();
    },
  };
}
