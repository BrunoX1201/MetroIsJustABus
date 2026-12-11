// Repository of `disruptions` (design §3, DD-01, DD-02, DD-03, DD-04). Only this file touches its tables.
import { v7 as uuidv7 } from 'uuid';
import type { Tx } from '../../infra/db.js';
import type { Db } from './network.js';
import type { Status } from './disruptions.schemas.js';

export type DisruptionType = 'delay' | 'cancellation' | 'diversion' | 'closure';

export interface DisruptionRow {
  id: string;
  type: DisruptionType;
  starts_at: Date;
  ends_at: Date | null;
  ended_at: Date | null;
  delay_minutes: number | null;
  description: string | null;
  version: number;
  created_at: Date;
  updated_at: Date;
  line_ids: string[];
  stop_ids: string[];
  trip_ids: string[];
  not_served_stop_ids: string[];
}

export type TargetList = 'line_ids' | 'stop_ids' | 'trip_ids' | 'not_served_stop_ids';

const TARGET_TABLES: Record<TargetList, { table: string; column: string }> = {
  line_ids: { table: 'disruption_lines', column: 'line_id' },
  stop_ids: { table: 'disruption_stops', column: 'stop_id' },
  trip_ids: { table: 'disruption_trips', column: 'schedule_id' },
  not_served_stop_ids: { table: 'disruption_not_served_stops', column: 'stop_id' },
};

// Targets in registration order (ids are UUID v7 inserted in list order). text[] so pg parses them.
const SELECT_DISRUPTION = `
  SELECT d.id, d.type, d.starts_at, d.ends_at, d.ended_at, d.delay_minutes, d.description, d.version,
         d.created_at, d.updated_at,
         ${Object.entries(TARGET_TABLES)
           .map(
             ([alias, { table, column }]) =>
               `coalesce((SELECT array_agg(t.${column}::text ORDER BY t.id) FROM ${table} t WHERE t.disruption_id = d.id), '{}') AS ${alias}`,
           )
           .join(',\n         ')}
  FROM disruptions d`;

// ---------- idempotency (DD-02, ADR-0009) ----------

export interface OperationRow {
  request_hash: string;
  response_status: number;
  response_body: unknown;
}

/** Inserts the key at the start of the transaction (R-01); false when the actor already used it. */
export async function insertOperation(
  tx: Tx,
  op: { id: string; actorId: string; key: string; operation: 'register' | 'update' | 'end'; disruptionId: string; requestHash: string; now: Date },
): Promise<boolean> {
  const result = await tx.query(
    `INSERT INTO disruption_operations (id, actor_id, idempotency_key, operation, disruption_id, request_hash, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $7)
     ON CONFLICT (actor_id, idempotency_key) DO NOTHING RETURNING id`,
    [op.id, op.actorId, op.key, op.operation, op.disruptionId, op.requestHash, op.now],
  );
  return result.rowCount === 1;
}

export async function findOperation(db: Db, actorId: string, key: string): Promise<OperationRow | undefined> {
  const { rows } = await db.query<OperationRow>(
    `SELECT request_hash, response_status, response_body FROM disruption_operations
     WHERE actor_id = $1 AND idempotency_key = $2 AND response_status IS NOT NULL`,
    [actorId, key],
  );
  return rows[0];
}

export async function setOperationResponse(tx: Tx, id: string, status: number, body: unknown, now: Date): Promise<void> {
  await tx.query('UPDATE disruption_operations SET response_status = $2, response_body = $3, updated_at = $4 WHERE id = $1', [
    id,
    status,
    JSON.stringify(body),
    now,
  ]);
}

// ---------- disruptions ----------

export async function insertDisruption(
  tx: Tx,
  d: {
    id: string;
    type: DisruptionType;
    startsAt: Date;
    endsAt: Date | null;
    delayMinutes: number | null;
    description: string | null;
    actorId: string;
    now: Date;
  },
): Promise<void> {
  await tx.query(
    `INSERT INTO disruptions (id, type, starts_at, ends_at, delay_minutes, description, version, created_by, updated_by, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, 1, $7, $7, $8, $8)`,
    [d.id, d.type, d.startsAt, d.endsAt, d.delayMinutes, d.description, d.actorId, d.now],
  );
}

/** Replaces one target list (R-09: delete and insert; the history stays in audit_log). */
export async function replaceTargets(tx: Tx, disruptionId: string, list: TargetList, ids: readonly string[], now: Date): Promise<void> {
  const { table, column } = TARGET_TABLES[list];
  await tx.query(`DELETE FROM ${table} WHERE disruption_id = $1`, [disruptionId]);
  if (ids.length === 0) return;
  await tx.query(
    `INSERT INTO ${table} (id, disruption_id, ${column}, created_at)
     SELECT ids.id, $1, ids.target, $2 FROM unnest($3::uuid[], $4::uuid[]) WITH ORDINALITY AS ids(id, target, n) ORDER BY n`,
    [disruptionId, now, ids.map(() => uuidv7()), ids],
  );
}

export async function findDisruption(db: Db, id: string): Promise<DisruptionRow | undefined> {
  const { rows } = await db.query<DisruptionRow>(`${SELECT_DISRUPTION} WHERE d.id = $1`, [id]);
  return rows[0];
}

/** DD-03: optimistic update; false when the version moved or the disruption ended meanwhile. */
export async function updateVersioned(
  tx: Tx,
  id: string,
  expectedVersion: number,
  fields: { startsAt: Date; endsAt: Date | null; endedAt: Date | null; delayMinutes: number | null; description: string | null },
  actorId: string,
  now: Date,
): Promise<boolean> {
  const result = await tx.query(
    `UPDATE disruptions SET starts_at = $3, ends_at = $4, ended_at = $5, delay_minutes = $6, description = $7,
            version = version + 1, updated_by = $8, updated_at = $9
     WHERE id = $1 AND version = $2 AND ended_at IS NULL`,
    [id, expectedVersion, fields.startsAt, fields.endsAt, fields.endedAt, fields.delayMinutes, fields.description, actorId, now],
  );
  return result.rowCount === 1;
}

// FD-06 in SQL, with `now` as a parameter (DD-04).
const STATUS_SQL: Record<Status, string> = {
  ended: 'd.ended_at IS NOT NULL',
  expired: 'd.ended_at IS NULL AND d.ends_at <= $1',
  scheduled: 'd.ended_at IS NULL AND (d.ends_at IS NULL OR d.ends_at > $1) AND d.starts_at > $1',
  active: 'd.ended_at IS NULL AND (d.ends_at IS NULL OR d.ends_at > $1) AND d.starts_at <= $1',
};

/** Newest startsAt first, then id (core-api.yaml); filters on the registered targets, combined with AND. */
export async function listDisruptions(
  db: Db,
  query: {
    now: Date;
    statuses: readonly Status[];
    lineId?: string;
    stopId?: string;
    tripId?: string;
    after?: { startsAt: Date; id: string };
    limit: number;
  },
): Promise<DisruptionRow[]> {
  const params: unknown[] = [query.now];
  const where = [`(${query.statuses.map((s) => `(${STATUS_SQL[s]})`).join(' OR ')})`];
  const target = (list: TargetList, value: string | undefined) => {
    if (value === undefined) return;
    params.push(value);
    const { table, column } = TARGET_TABLES[list];
    where.push(`EXISTS (SELECT 1 FROM ${table} t WHERE t.disruption_id = d.id AND t.${column} = $${params.length})`);
  };
  target('line_ids', query.lineId);
  target('stop_ids', query.stopId);
  target('trip_ids', query.tripId);
  if (query.after) {
    params.push(query.after.startsAt, query.after.id);
    where.push(`(d.starts_at, d.id) < ($${params.length - 1}, $${params.length}::uuid)`);
  }
  params.push(query.limit);
  const { rows } = await db.query<DisruptionRow>(
    `${SELECT_DISRUPTION} WHERE ${where.join(' AND ')} ORDER BY d.starts_at DESC, d.id DESC LIMIT $${params.length}`,
    params,
  );
  return rows;
}

/**
 * Disruptions whose targets touch the given schedules, lines or stops (closures and diversions by
 * stop) and whose effective interval may contain a departure in [from, to] (design §5.4).
 */
export async function findTouching(
  db: Db,
  q: { scheduleIds: string[]; lineIds: string[]; stopIds: string[]; from: Date; to: Date },
): Promise<DisruptionRow[]> {
  const { rows } = await db.query<DisruptionRow>(
    `${SELECT_DISRUPTION}
     WHERE d.starts_at <= $5
       AND (d.ends_at IS NULL OR d.ends_at > $4)
       AND (d.ended_at IS NULL OR d.ended_at > $4)
       AND (EXISTS (SELECT 1 FROM disruption_trips t WHERE t.disruption_id = d.id AND t.schedule_id = ANY($1::uuid[]))
         OR EXISTS (SELECT 1 FROM disruption_lines t WHERE t.disruption_id = d.id AND t.line_id = ANY($2::uuid[]))
         OR EXISTS (SELECT 1 FROM disruption_stops t WHERE t.disruption_id = d.id AND t.stop_id = ANY($3::uuid[])))`,
    [q.scheduleIds, q.lineIds, q.stopIds, q.from, q.to],
  );
  return rows;
}
