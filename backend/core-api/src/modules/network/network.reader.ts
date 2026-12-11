// The eight network reads that `disruptions` needs (disruptions design §4.3, DD-13, DD-14), over the
// tables of migration 1797000000002_network.sql. Read-only: forecasts are computed, never materialized
// (network-model.md). Written for R-21 on 2026-12-11; to be reviewed by David (owner of `network`).
import type { Db, NetworkReader, Occurrence, ScheduleLabel } from '../disruptions/network.js';
import { getDayVariant, resolvePassageTime } from './network-calendar.js';

interface VersionRow {
  schedule_id: string;
  line_id: string;
  day_variant: ScheduleLabel['dayType'];
  effective_from: string;
  final_destination: string;
  stop_ids: string[];
  first_time: string;
  first_offset: number;
}

interface PlanRow {
  schedule_id: string;
  service_date: string;
  stop_ids: string[];
  departure_at: Date;
}

const lisbonDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit' });
/** Civil date in Lisbon (`YYYY-MM-DD`) of an instant. */
const lisbonDate = (instant: Date) => lisbonDay.format(instant);
const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** Published versions of the schedules, oldest vigency first, with their ordered route. */
async function publishedVersions(db: Db, scheduleIds: readonly string[]): Promise<Map<string, VersionRow[]>> {
  const { rows } = await db.query<VersionRow>(
    `SELECT sv.schedule_id, sv.line_id, sv.day_variant, sv.effective_from::text, sv.final_destination,
            array_agg(sst.stop_id::text ORDER BY sst.position) AS stop_ids,
            (array_agg(sst.local_time::text ORDER BY sst.position))[1] AS first_time,
            (array_agg(sst.day_offset ORDER BY sst.position))[1] AS first_offset
       FROM schedule_versions sv JOIN schedule_stop_times sst ON sst.schedule_version_id = sv.id
      WHERE sv.schedule_id = ANY($1::uuid[]) AND sv.published_at IS NOT NULL
      GROUP BY sv.id ORDER BY sv.schedule_id, sv.effective_from`,
    [scheduleIds],
  );
  const bySchedule = new Map<string, VersionRow[]>();
  for (const row of rows) bySchedule.set(row.schedule_id, [...(bySchedule.get(row.schedule_id) ?? []), row]);
  return bySchedule;
}

/** Current persisted plans (`trip_versions.is_current`) with service date in `[from, to]`; `to` null = no end. */
async function persistedPlans(db: Db, scheduleIds: readonly string[], from: string, to: string | null): Promise<Map<string, PlanRow>> {
  const { rows } = await db.query<PlanRow>(
    `SELECT tv.schedule_id, tv.service_date::text,
            array_agg(tst.stop_id::text ORDER BY tst.position) AS stop_ids,
            (array_agg(tst.planned_at ORDER BY tst.position))[1] AS departure_at
       FROM trip_versions tv JOIN trip_stop_times tst ON tst.trip_version_id = tv.id
      WHERE tv.is_current AND tv.schedule_id = ANY($1::uuid[])
        AND tv.service_date >= $2::date AND ($3::date IS NULL OR tv.service_date <= $3::date)
      GROUP BY tv.id`,
    [scheduleIds, from, to],
  );
  return new Map(rows.map((row) => [`${row.schedule_id}|${row.service_date}`, row]));
}

/** Published version applicable to a service date: greatest `effective_from` ≤ date, of the date's variant. */
function versionOn(versions: readonly VersionRow[], serviceDate: string): VersionRow | undefined {
  const applicable = versions.filter((v) => v.effective_from <= serviceDate).at(-1);
  return applicable?.day_variant === getDayVariant(serviceDate) ? applicable : undefined;
}

export const networkReader: NetworkReader = {
  async findLines(db, ids) {
    const { rows } = await db.query<{ id: string; code: string }>('SELECT id, source_code AS code FROM lines WHERE id = ANY($1::uuid[])', [ids]);
    return rows;
  },

  async findStops(db, ids) {
    const { rows } = await db.query<{ id: string; name: string }>('SELECT id, name FROM stops WHERE id = ANY($1::uuid[])', [ids]);
    return rows;
  },

  async findTrips(db, scheduleIds) {
    const today = lisbonDate(new Date());
    return [...(await publishedVersions(db, scheduleIds)).values()].map((versions) => {
      // Labels of the version in force today; a schedule published only for the future uses its first version.
      const v = versions.filter((row) => row.effective_from <= today).at(-1) ?? versions[0];
      return {
        id: v.schedule_id,
        lineId: v.line_id,
        dayType: v.day_variant,
        departureLocalTime: v.first_time,
        dayOffset: v.first_offset,
        finalDestination: v.final_destination,
      };
    });
  },

  async lineStopIds(db, lineId) {
    const { rows } = await db.query<{ stop_id: string }>(
      'SELECT stop_id FROM line_stops WHERE line_id = $1 ORDER BY direction, pattern_no, position',
      [lineId],
    );
    return [...new Set(rows.map((row) => row.stop_id))];
  },

  async tripsOfLine(db, lineId) {
    const { rows } = await db.query<{ schedule_id: string }>(
      'SELECT DISTINCT schedule_id FROM schedule_versions WHERE line_id = $1 AND published_at IS NOT NULL ORDER BY schedule_id',
      [lineId],
    );
    return rows.map((row) => row.schedule_id);
  },

  async tripsServingStop(db, stopId) {
    const { rows } = await db.query<{ schedule_id: string; line_id: string }>(
      `SELECT sv.schedule_id, sv.line_id FROM schedule_versions sv
         JOIN schedule_stop_times sst ON sst.schedule_version_id = sv.id
        WHERE sst.stop_id = $1 AND sv.published_at IS NOT NULL
       UNION
       SELECT tv.schedule_id, tv.line_id FROM trip_versions tv
         JOIN trip_stop_times tst ON tst.trip_version_id = tv.id
        WHERE tst.stop_id = $1 AND tv.is_current`,
      [stopId],
    );
    return rows.map((row) => ({ scheduleId: row.schedule_id, lineId: row.line_id }));
  },

  async occurrences(db, scheduleIds, from, to) {
    const versions = await publishedVersions(db, scheduleIds);
    const maxOffset = Math.max(0, ...[...versions.values()].flat().map((v) => v.first_offset));
    // A service date d departs on d + offset (Lisbon), so earlier dates can still depart inside [from, to).
    const first = addDays(lisbonDate(from), -maxOffset);
    const last = lisbonDate(to);
    const plans = await persistedPlans(db, scheduleIds, first, last);
    const result: Occurrence[] = [];
    for (let serviceDate = first; serviceDate <= last; serviceDate = addDays(serviceDate, 1)) {
      for (const scheduleId of scheduleIds) {
        const plan = plans.get(`${scheduleId}|${serviceDate}`);
        const version = plan ? undefined : versionOn(versions.get(scheduleId) ?? [], serviceDate);
        const departureAt = plan
          ? plan.departure_at
          : version && new Date(resolvePassageTime(serviceDate, version.first_time, version.first_offset).plannedAt);
        if (departureAt && departureAt >= from && departureAt < to) {
          result.push({ scheduleId, serviceDate, departureAt, stopIds: plan?.stop_ids ?? version!.stop_ids });
        }
      }
    }
    return result;
  },

  async routesInInterval(db, scheduleIds, from, to) {
    // Service dates of [from, to): the Lisbon civil dates the interval touches (DD-14).
    const first = lisbonDate(from);
    const last = to ? lisbonDate(new Date(to.getTime() - 1)) : null;
    const versions = await publishedVersions(db, scheduleIds);
    const plans = await persistedPlans(db, scheduleIds, first, last);
    const routes = new Map<string, { scheduleId: string; stopIds: string[] }>();
    const add = (scheduleId: string, stopIds: string[]) => routes.set(`${scheduleId}|${stopIds.join()}`, { scheduleId, stopIds });

    for (const plan of plans.values()) add(plan.schedule_id, plan.stop_ids);
    for (const [scheduleId, list] of versions) {
      list.forEach((v, i) => {
        // Vigency segment of the version inside the interval; a version applies to a date of its variant without a persisted plan.
        const next = list[i + 1]?.effective_from;
        const segmentEnd = [next && addDays(next, -1), last].filter((d): d is string => !!d).sort()[0] ?? null;
        // Terminates without an end: persisted plans are finite and every variant recurs weekly.
        for (let date = v.effective_from > first ? v.effective_from : first; segmentEnd === null || date <= segmentEnd; date = addDays(date, 1)) {
          if (getDayVariant(date) === v.day_variant && !plans.has(`${scheduleId}|${date}`)) {
            add(scheduleId, v.stop_ids);
            break;
          }
        }
      });
    }
    return [...routes.values()];
  },
};
