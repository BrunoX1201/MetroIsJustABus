/**
 * SQL of the consumer (design §5, DD-04): lock per disruption, deduplication, version check,
 * recipient selection (FD-06, FD-07) and writes. Runs inside one transaction.
 */
import { v7 as uuidv7 } from 'uuid';
import type { Tx } from '../../infra/db.js';
import type { DisruptionEvent, DisruptionType } from './event.schemas.js';
import type { MessageText } from './message-text.js';

/** Closed list: the preference column is never interpolated from the event (design §5). */
const PREFERENCE_COLUMN: Record<DisruptionType, string> = {
  delay: 'p.delay',
  cancellation: 'p.cancellation',
  diversion: 'p.diversion',
  closure: 'p.closure',
};

/** Two messages of the same disruption are never evaluated in parallel, even with two instances. */
export async function lockDisruption(tx: Tx, disruptionId: string): Promise<void> {
  await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [disruptionId]);
}

export async function isProcessed(tx: Tx, eventId: string): Promise<boolean> {
  const { rowCount } = await tx.query('SELECT 1 FROM processed_events WHERE event_id = $1', [eventId]);
  return rowCount === 1;
}

export async function lastVersion(tx: Tx, disruptionId: string): Promise<number | null> {
  const { rows } = await tx.query<{ max: number | null }>(
    'SELECT max(version) AS max FROM processed_events WHERE disruption_id = $1',
    [disruptionId],
  );
  return rows[0]?.max ?? null;
}

/** FD-06: passengers with an active subscription to a target in `affected` and the type enabled. */
export async function selectRecipients(tx: Tx, event: DisruptionEvent): Promise<string[]> {
  const { affected, type } = event.payload;
  const { rows } = await tx.query<{ passenger_id: string }>(
    `SELECT DISTINCT s.passenger_id
     FROM subscriptions s
     LEFT JOIN notification_preferences p ON p.passenger_id = s.passenger_id
     WHERE s.cancelled_at IS NULL
       AND ((s.target_type = 'line' AND s.target_id = ANY($1::uuid[]))
         OR (s.target_type = 'stop' AND s.target_id = ANY($2::uuid[]))
         OR (s.target_type = 'trip' AND s.target_id = ANY($3::uuid[])))
       AND COALESCE(${PREFERENCE_COLUMN[type]}, true)`,
    [affected.lineIds, affected.stopIds, affected.tripIds],
  );
  return rows.map((row) => row.passenger_id);
}

/** At most one notification per (event, passenger) (REQ-NOT-05). */
export async function insertNotifications(
  tx: Tx,
  event: DisruptionEvent,
  passengerIds: string[],
  text: MessageText,
): Promise<number> {
  if (passengerIds.length === 0) return 0;
  const ids = passengerIds.map(() => uuidv7());
  const { rowCount } = await tx.query(
    `INSERT INTO notifications (id, passenger_id, event_id, disruption_id, event_type, disruption_type, version, title, body)
     SELECT id, passenger_id, $3, $4, $5, $6, $7, $8, $9
     FROM unnest($1::uuid[], $2::uuid[]) AS recipients(id, passenger_id)
     ON CONFLICT (event_id, passenger_id) DO NOTHING`,
    [
      ids,
      passengerIds,
      event.eventId,
      event.payload.disruptionId,
      event.eventType,
      event.payload.type,
      event.payload.version,
      text.title,
      text.body,
    ],
  );
  return rowCount ?? 0;
}

export async function recordProcessed(tx: Tx, event: DisruptionEvent, outcome: 'notified' | 'stale'): Promise<void> {
  await tx.query(
    `INSERT INTO processed_events (id, event_id, event_type, disruption_id, version, outcome, processed_at)
     VALUES ($1, $2, $3, $4, $5, $6, now())`,
    [uuidv7(), event.eventId, event.eventType, event.payload.disruptionId, event.payload.version, outcome],
  );
}
