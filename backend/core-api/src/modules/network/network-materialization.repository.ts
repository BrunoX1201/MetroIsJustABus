import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { v7 as uuidv7 } from 'uuid';
import { withTransaction } from '../../infra/db.js';

type Reader = Pool | PoolClient;
type DayVariant = 'weekday' | 'saturday' | 'sunday';
type OccurrenceKey = { scheduleId: string; serviceDate: string };
type SchedulePlan = { scheduleVersionId: string; scheduleId: string; lineId: string } & PlanLabels;
type PlanLabels = { direction: 'P-S' | 'S-P'; finalDestination: string };
type StoredStop = { position: number; stopId: string; plannedAt: string };
type RecurringStop = { position: number; stopId: string; localTime: string; dayOffset: number };

const scheduleLockNamespace = 0x4E455401;

export function withMaterializationTransaction<T>(pool: Pool, work: (tx: PoolClient) => Promise<T>): Promise<T> {
  return withTransaction(pool, async (tx) => {
    // Keep this as the first statement after BEGIN.
    // ADR-0015 requires READ COMMITTED before acquiring
    // the schedule lock and taking any data snapshot.
    await tx.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
    return work(tx);
  });
}

/** ADR-0015. The caller owns an open READ COMMITTED transaction. */
export async function lockNetworkSchedule(tx: PoolClient, scheduleId: string): Promise<void> {
  const key = createHash('sha256').update(scheduleId.toLowerCase(), 'utf8').digest().readInt32BE(0);
  await tx.query('SELECT pg_advisory_xact_lock($1::integer, $2::integer)', [scheduleLockNamespace, key]);
}

const persistedPlanQuery = `
  SELECT t.id, t.schedule_id AS "scheduleId", to_char(t.service_date, 'YYYY-MM-DD') AS "serviceDate",
         t.line_id AS "lineId", v.id AS "tripVersionId",
         sv.direction, sv.final_destination AS "finalDestination", passes."stopTimes"
  FROM trips t
  LEFT JOIN trip_versions v ON v.trip_id = t.id AND v.is_current
  LEFT JOIN schedule_versions sv ON sv.id = v.schedule_version_id
  CROSS JOIN LATERAL (
    SELECT COALESCE(json_agg(json_build_object(
      'position', p.position, 'stopId', p.stop_id, 'plannedAt', p.planned_at
    ) ORDER BY p.position), '[]'::json) AS "stopTimes"
    FROM trip_stop_times p WHERE p.trip_version_id = v.id
  ) passes`;

interface PersistedPlan extends OccurrenceKey, PlanLabels {
  id: string;
  lineId: string;
  tripVersionId: string | null;
  stopTimes: StoredStop[];
}

export async function findPersistedPlan(db: Reader, key: OccurrenceKey | { tripId: string }) {
  const result = 'tripId' in key
    ? await db.query<PersistedPlan>(`${persistedPlanQuery} WHERE t.id = $1`, [key.tripId])
    : await db.query<PersistedPlan>(`${persistedPlanQuery} WHERE t.schedule_id = $1 AND t.service_date = $2`,
      [key.scheduleId, key.serviceDate]);
  return result.rows[0];
}

export async function findPublishedSchedule(db: Reader, key: OccurrenceKey, variant: DayVariant) {
  const { rows } = await db.query<SchedulePlan & { stopTimes: RecurringStop[] }>(`
    SELECT v.id AS "scheduleVersionId", v.schedule_id AS "scheduleId", v.line_id AS "lineId",
           v.direction, v.final_destination AS "finalDestination", passes."stopTimes"
    FROM (
      SELECT id, schedule_id, line_id, direction, final_destination
      FROM schedule_versions
      WHERE schedule_id = $1 AND day_variant = $2 AND effective_from <= $3 AND published_at IS NOT NULL
      ORDER BY effective_from DESC
      LIMIT 1
    ) v
    CROSS JOIN LATERAL (
      SELECT COALESCE(json_agg(json_build_object(
        'position', p.position, 'stopId', p.stop_id, 'localTime', p.local_time, 'dayOffset', p.day_offset
      ) ORDER BY p.position), '[]'::json) AS "stopTimes"
      FROM schedule_stop_times p WHERE p.schedule_version_id = v.id
    ) passes
  `, [key.scheduleId, variant, key.serviceDate]);
  return rows[0];
}

// network-model.md fixes six weekday schedules on D0 and six Saturday schedules on D1.
const referenceSchedules = {
  '2026-07-10': [401, 402, 403, 404, 405, 406],
  '2026-07-11': [407, 408, 409, 410, 411, 412],
} as const;

function referenceOccurrenceKey(scheduleId: string, serviceDate: string): string | undefined {
  const schedules: readonly number[] | undefined = referenceSchedules[serviceDate as keyof typeof referenceSchedules];
  const number = schedules?.find((suffix) =>
    scheduleId === `01900000-0000-7000-8000-${String(suffix).padStart(12, '0')}`);
  if (number === undefined) return undefined;
  return serviceDate.replaceAll('-', '') + String(number - 400).padStart(2, '0');
}

export async function insertInitialPlan(
  tx: PoolClient, schedule: SchedulePlan, serviceDate: string, stopTimes: StoredStop[],
): Promise<string | null> {
  const reference = referenceOccurrenceKey(schedule.scheduleId, serviceDate);
  const tripId = reference ? `01900000-0000-7000-8001-${reference}00` : uuidv7();
  const { rows } = await tx.query<{ id: string }>(`
    INSERT INTO trips (id, line_id, schedule_id, service_date)
    VALUES ($1, $2, $3, $4)
    ON CONFLICT (schedule_id, service_date) DO NOTHING
    RETURNING id
  `, [tripId, schedule.lineId, schedule.scheduleId, serviceDate]);
  if (!rows[0]) return null;

  const versionId = reference ? `01900000-0000-7000-8002-${reference}00` : uuidv7();
  await tx.query(`
    INSERT INTO trip_versions (id, trip_id, schedule_version_id, line_id, schedule_id, service_date, version, is_current)
    VALUES ($1, $2, $3, $4, $5, $6, 1, TRUE)
  `, [versionId, tripId, schedule.scheduleVersionId, schedule.lineId, schedule.scheduleId, serviceDate]);

  await tx.query(`
    INSERT INTO trip_stop_times (id, trip_version_id, stop_id, position, planned_at)
    SELECT p.id, $1, p."stopId", p.position, p."plannedAt"
    FROM jsonb_to_recordset($2::jsonb) AS p(id uuid, "stopId" uuid, position integer, "plannedAt" timestamptz)
  `, [versionId, JSON.stringify(stopTimes.map(({ position, stopId, plannedAt }) => ({
    id: reference ? `01900000-0000-7000-8003-${reference}${String(position).padStart(2, '0')}` : uuidv7(),
    position, stopId, plannedAt,
  })))]);
  return tripId;
}
