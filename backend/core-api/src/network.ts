import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 2000 });

export async function migrateNetwork() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
  const migration = new URL('../migrations/001_network.sql', import.meta.url);
  const sql = await readFile(fileURLToPath(migration), 'utf8');
  await pool.query(sql);
  const ticketing = await readFile(fileURLToPath(new URL('../migrations/002_ticketing.sql', import.meta.url)), 'utf8');
  await pool.query(ticketing);
}

export async function closeNetwork() { await pool.end(); }

export async function listLines() {
  const result = await pool.query(`SELECT l.id, l.number, l.name, l.color,
    COALESCE(json_agg(json_build_object('id',s.id,'name',s.name,'position',ls.position) ORDER BY ls.position) FILTER (WHERE s.id IS NOT NULL),'[]') AS stops
    FROM bus_lines l LEFT JOIN line_stops ls ON ls.line_id=l.id LEFT JOIN stops s ON s.id=ls.stop_id
    GROUP BY l.id ORDER BY l.number`);
  return result.rows;
}

export async function listTrips(date: string, lineId?: string) {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  const result = await pool.query(`SELECT t.id, s.line_id AS "lineId", $1::text AS date, s.service_day AS "serviceDay",
    COALESCE(json_agg(json_build_object('stopId',st.id,'name',st.name,'position',p.position,'plannedTime',to_char(p.planned_time,'HH24:MI')) ORDER BY p.position) FILTER (WHERE p.stop_id IS NOT NULL),'[]') AS passages
    FROM trips t JOIN schedules s ON s.id=t.schedule_id
    LEFT JOIN trip_passages p ON p.trip_id=t.id LEFT JOIN stops st ON st.id=p.stop_id
    WHERE s.active AND s.service_day=$2 AND ($3::text IS NULL OR s.line_id=$3)
    GROUP BY t.id,s.line_id,s.service_day,t.departure ORDER BY t.departure`, [date, day, lineId ?? null]);
  return result.rows;
}
