import type { Pool, PoolClient } from 'pg';
import { getDayVariant } from './network-calendar.js';

export async function hasTripRow(db: Pool | PoolClient, tripId: string): Promise<boolean> {
  const { rows } = await db.query<{ exists: boolean }>(
    'SELECT EXISTS (SELECT 1 FROM trips WHERE id = $1) AS exists',
    [tripId],
  );
  return rows[0]?.exists === true;
}

interface PlanKey {
  scheduleId: string;
  serviceDate: string;
}

export async function listLinePlanKeys(db: Pool, lineId: string, serviceDate: string) {
  const { rows } = await db.query<PlanKey>(
    `SELECT schedule_id AS "scheduleId", to_char(service_date, 'YYYY-MM-DD') AS "serviceDate"
       FROM trips WHERE line_id = $1 AND service_date = $2::date
     UNION
     SELECT schedule_id, to_char($2::date, 'YYYY-MM-DD') FROM schedule_versions
       WHERE line_id = $1 AND day_variant = $3 AND effective_from <= $2::date AND published_at IS NOT NULL`,
    [lineId, serviceDate, getDayVariant(serviceDate)],
  );
  return rows;
}

export async function listStopPlanKeys(
  db: Pool, stopId: string, civilDate: string, startInclusive: string, endExclusive: string,
) {
  // Published passages nominate candidates. Resolution still checks the current applicable plan.
  const { rows } = await db.query<PlanKey>(
    `SELECT tv.schedule_id AS "scheduleId", to_char(tv.service_date, 'YYYY-MM-DD') AS "serviceDate"
       FROM trip_stop_times p JOIN trip_versions tv ON tv.id = p.trip_version_id
       WHERE p.stop_id = $1 AND p.planned_at >= $3 AND p.planned_at < $4 AND tv.is_current
     UNION
     SELECT sv.schedule_id, to_char(candidate.service_date, 'YYYY-MM-DD')
       FROM schedule_stop_times p JOIN schedule_versions sv ON sv.id = p.schedule_version_id
       CROSS JOIN LATERAL (VALUES ($2::date - p.day_offset)) AS candidate(service_date)
       WHERE p.stop_id = $1 AND sv.published_at IS NOT NULL
         AND sv.effective_from <= candidate.service_date
         AND sv.day_variant = CASE EXTRACT(ISODOW FROM candidate.service_date)
           WHEN 6 THEN 'saturday'
           WHEN 7 THEN 'sunday'
           ELSE 'weekday'
         END`,
    [stopId, civilDate, startInclusive, endExclusive],
  );
  return rows;
}
