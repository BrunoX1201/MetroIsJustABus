// Transactional outbox of the core-api (TASK-DIS-07, ADR-0005; disruptions design §3, §5.3, DD-07).
// Only this repository touches outbox_events.
import type { EventEnvelope } from '@metro/shared/events';
import type { Tx } from '../../infra/db.js';

export interface OutboxRow {
  id: string;
  envelope: EventEnvelope;
}

export const outbox = {
  /** Writes the event in the caller's transaction; it is published only if that transaction commits. */
  async add(tx: Tx, event: EventEnvelope): Promise<void> {
    await tx.query('INSERT INTO outbox_events (id, event_type, envelope, occurred_at) VALUES ($1, $2, $3, $4)', [
      event.eventId,
      event.eventType,
      JSON.stringify(event),
      event.occurredAt,
    ]);
  },
};

/** Locks up to `limit` unpublished rows, oldest first; another relay skips them (design §5.3). */
export async function claimBatch(tx: Tx, limit: number): Promise<OutboxRow[]> {
  const { rows } = await tx.query<OutboxRow>(
    `SELECT id, envelope FROM outbox_events
     WHERE published_at IS NULL ORDER BY created_at, id LIMIT $1 FOR UPDATE SKIP LOCKED`,
    [limit],
  );
  return rows;
}

export async function markPublished(tx: Tx, id: string): Promise<void> {
  await tx.query('UPDATE outbox_events SET published_at = now(), updated_at = now() WHERE id = $1', [id]);
}

export async function markFailed(tx: Tx, id: string, error: string): Promise<void> {
  await tx.query('UPDATE outbox_events SET attempts = attempts + 1, last_error = $2, updated_at = now() WHERE id = $1', [
    id,
    error.slice(0, 500),
  ]);
}
