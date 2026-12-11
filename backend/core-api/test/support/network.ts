/**
 * In-memory network model for the disruptions tests (TASK-DIS-06), with the common data of
 * `.ai/sdd/specs/disruptions/requirements.md` §7: L1 with S_in and S_in2 (not its first stop),
 * S_out outside L1, T1 and T2 of L1 serving S_in (T1 also S_in2), T3 of L1 not serving S_in,
 * and L2 serving S_in. The network-consultation migrations are not in main yet (R-21), so the
 * tests inject this implementation of `NetworkReader` instead of reading the network tables.
 */
import type { NetworkReader, Occurrence } from '../../src/modules/disruptions/network.js';

export const L1 = '00000000-0000-7000-8000-0000000000a1';
export const L2 = '00000000-0000-7000-8000-0000000000a2';
export const S_FIRST = '00000000-0000-7000-8000-0000000000b0';
export const S_IN = '00000000-0000-7000-8000-0000000000b1';
export const S_IN2 = '00000000-0000-7000-8000-0000000000b2';
export const S_LAST = '00000000-0000-7000-8000-0000000000b3';
export const S_OUT = '00000000-0000-7000-8000-0000000000b4';
export const T1 = '00000000-0000-7000-8000-0000000000c1';
export const T2 = '00000000-0000-7000-8000-0000000000c2';
export const T3 = '00000000-0000-7000-8000-0000000000c3';
export const T4 = '00000000-0000-7000-8000-0000000000c4'; // L2
// L2 on Sundays only: serves S_in but never departs on a weekday (AC-32(b), "partida nesse dia").
export const T5 = '00000000-0000-7000-8000-0000000000c5';

interface Schedule {
  id: string;
  lineId: string;
  departureLocalTime: string;
  /** Route of version 1, valid on every date. */
  stopIds: string[];
  /** Weekday unless stated. */
  dayType?: 'sunday';
}

const lines = [
  { id: L1, code: 'U1' },
  { id: L2, code: 'U2' },
];
const stops = [
  { id: S_FIRST, name: 'Paragem A' },
  { id: S_IN, name: 'Paragem B' },
  { id: S_IN2, name: 'Paragem C' },
  { id: S_LAST, name: 'Paragem D' },
  { id: S_OUT, name: 'Paragem E' },
];
// Weekday schedules except T5: every scenario uses a weekday D (and AC-33 a Sunday, with no T1).
const schedules: Schedule[] = [
  { id: T1, lineId: L1, departureLocalTime: '08:00:00', stopIds: [S_FIRST, S_IN, S_IN2, S_LAST] },
  { id: T2, lineId: L1, departureLocalTime: '09:00:00', stopIds: [S_FIRST, S_IN, S_LAST] },
  { id: T3, lineId: L1, departureLocalTime: '08:30:00', stopIds: [S_FIRST, S_LAST] },
  { id: T4, lineId: L2, departureLocalTime: '08:15:00', stopIds: [S_OUT, S_IN] },
  { id: T5, lineId: L2, departureLocalTime: '10:00:00', stopIds: [S_OUT, S_IN], dayType: 'sunday' },
];
const stopName = new Map(stops.map((stop) => [stop.id, stop.name]));

/** Later published versions per schedule (AC-37, DD-13): the route applies from `effectiveFrom`. */
let versions: { scheduleId: string; effectiveFrom: string; stopIds: string[] }[] = [];

/** Publishes a new version of a schedule's route from a service date on (AC-37). */
export function publishVersion(scheduleId: string, effectiveFrom: string, stopIds: string[]): void {
  versions.push({ scheduleId, effectiveFrom, stopIds });
}

/** Back to version 1 of every schedule. */
export function resetNetwork(): void {
  versions = [];
}

/** Route of the version with the greatest `effectiveFrom` ≤ the service date (network-model.md). */
function routeOn(schedule: Schedule, serviceDate: string): string[] {
  const applicable = versions
    .filter((v) => v.scheduleId === schedule.id && v.effectiveFrom <= serviceDate)
    .sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? 1 : -1));
  return applicable[0]?.stopIds ?? schedule.stopIds;
}

/** Every route of the schedule that applies on some date of `[from, to)`; `to` null = no end. */
function routesBetween(schedule: Schedule, from: Date, to: Date | null): string[][] {
  const fromDate = from.toISOString().slice(0, 10);
  const toDate = to ? new Date(to.getTime() - 1).toISOString().slice(0, 10) : undefined; // `to` is exclusive
  const routes = [routeOn(schedule, fromDate)];
  for (const v of versions) {
    if (v.scheduleId === schedule.id && v.effectiveFrom > fromDate && (toDate === undefined || v.effectiveFrom <= toDate)) routes.push(v.stopIds);
  }
  return [...new Map(routes.map((r) => [r.join(','), r])).values()];
}

const DAY = 86_400_000;

/**
 * UTC departure of a schedule on a service date.
 * shortcut: Lisbon is UTC+0 from late October to late March, so local time = UTC; the scenarios
 * use December dates. A real implementation converts with Europe/Lisbon (DV-11).
 */
export function dep(scheduleId: string, serviceDate: string): Date {
  const schedule = schedules.find((s) => s.id === scheduleId)!;
  return new Date(`${serviceDate}T${schedule.departureLocalTime}Z`);
}

function runsOn(schedule: Schedule, date: Date): boolean {
  const day = date.getUTCDay();
  return schedule.dayType === 'sunday' ? day === 0 : day >= 1 && day <= 5;
}

export const fakeNetwork: NetworkReader = {
  async findLines(_db, ids) {
    return lines.filter((line) => ids.includes(line.id));
  },
  async findStops(_db, ids) {
    return stops.filter((stop) => ids.includes(stop.id));
  },
  async findTrips(_db, ids) {
    return schedules
      .filter((s) => ids.includes(s.id))
      .map((s) => ({
        id: s.id,
        lineId: s.lineId,
        dayType: s.dayType ?? ('weekday' as const),
        departureLocalTime: s.departureLocalTime,
        dayOffset: 0,
        finalDestination: stopName.get(s.stopIds.at(-1)!)!,
      }));
  },
  async lineStopIds(_db, lineId) {
    return [...new Set(schedules.filter((s) => s.lineId === lineId).flatMap((s) => s.stopIds))];
  },
  async tripsOfLine(_db, lineId) {
    return schedules.filter((s) => s.lineId === lineId).map((s) => s.id);
  },
  async tripsServingStop(_db, stopId) {
    return schedules
      .filter((s) => [s.stopIds, ...versions.filter((v) => v.scheduleId === s.id).map((v) => v.stopIds)].some((r) => r.includes(stopId)))
      .map((s) => ({ scheduleId: s.id, lineId: s.lineId }));
  },
  async occurrences(_db, ids, from, to) {
    const result: Occurrence[] = [];
    const firstDay = Math.floor(from.getTime() / DAY) * DAY - DAY;
    for (let day = firstDay; day < to.getTime(); day += DAY) {
      const date = new Date(day);
      const serviceDate = date.toISOString().slice(0, 10);
      for (const s of schedules.filter((schedule) => ids.includes(schedule.id) && runsOn(schedule, date))) {
        const departureAt = dep(s.id, serviceDate);
        if (departureAt >= from && departureAt < to) result.push({ scheduleId: s.id, serviceDate, departureAt, stopIds: routeOn(s, serviceDate) });
      }
    }
    return result;
  },
  async routesInInterval(_db, ids, from, to) {
    return schedules.filter((s) => ids.includes(s.id)).flatMap((s) => routesBetween(s, from, to).map((stopIds) => ({ scheduleId: s.id, stopIds })));
  },
};

/** The occurrence of a schedule on a date, as the trip endpoint passes it to `effectiveFor()`. */
export function plan(scheduleId: string, serviceDate: string) {
  const schedule = schedules.find((s) => s.id === scheduleId)!;
  return {
    scheduleId,
    tripId: null,
    lineId: schedule.lineId,
    serviceDate,
    departureAt: dep(scheduleId, serviceDate).toISOString().replace('.000Z', 'Z'),
    stopIds: routeOn(schedule, serviceDate),
  };
}

/**
 * Inserts the identities of this model into the network tables, so the disruption targets satisfy
 * their foreign keys (migration 1797000000003, R-21); the reads still come from `fakeNetwork`.
 */
export async function insertFakeNetworkRows(pool: { query(sql: string, values?: unknown[]): Promise<unknown> }): Promise<void> {
  await pool.query(
    `INSERT INTO lines (id, source_code, line_type, name) SELECT id, code, 'urban', code FROM jsonb_to_recordset($1::jsonb) AS l(id uuid, code text)`,
    [JSON.stringify(lines)],
  );
  await pool.query(
    `INSERT INTO stops (id, source_stop_id, source_code, name) SELECT id, id::text, id::text, name FROM jsonb_to_recordset($1::jsonb) AS s(id uuid, name text)`,
    [JSON.stringify(stops)],
  );
  await pool.query(
    `INSERT INTO schedule_versions (id, schedule_id, line_id, direction, final_destination, version, day_variant, time_zone, effective_from, published_at)
     SELECT gen_random_uuid(), id, "lineId", 'P-S', 'Fim', 1, coalesce("dayType", 'weekday'), 'Europe/Lisbon', '2026-01-01', now()
       FROM jsonb_to_recordset($1::jsonb) AS t(id uuid, "lineId" uuid, "dayType" text)`,
    [JSON.stringify(schedules)],
  );
}
