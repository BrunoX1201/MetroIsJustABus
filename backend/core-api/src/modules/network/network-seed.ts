import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type pg from 'pg';
import { withTransaction, type Tx } from '../../infra/db.js';
import { splitExtendedTime } from './network-calendar.js';

const linesByCode = {
  U1: { suffix: 101, sourceType: 'urbana', lineType: 'urban' },
  U2: { suffix: 102, sourceType: 'urbana', lineType: 'urban' },
  U3: { suffix: 103, sourceType: 'urbana', lineType: 'urban' },
  S1: { suffix: 104, sourceType: 'suburbana', lineType: 'suburban' },
  S2: { suffix: 105, sourceType: 'suburbana', lineType: 'suburban' },
} as const;
const variants = { DU: 'weekday', Sab: 'saturday', Dom: 'sunday' } as const;
type LineCode = keyof typeof linesByCode;
type DayCode = keyof typeof variants;
type Direction = 'P-S' | 'S-P';

type SourceStop = { number: number; sourceId: string; code: string; name: string; lines: LineCode[] };
type Passage = { stop: SourceStop; localTime: string; dayOffset: number };
type Schedule = { id: string; line: LineCode; direction: Direction; day: DayCode; destination: string; passages: Passage[] };
type Pattern = { line: LineCode; direction: Direction; stops: SourceStop[] };

const timeZone = 'Europe/Lisbon';
const lisbonDate = new Intl.DateTimeFormat('en-GB', {
  timeZone, calendar: 'iso8601', numberingSystem: 'latn', year: 'numeric', month: '2-digit', day: '2-digit',
});

function initialVigency(publishedAt: Date): string {
  const { year, month, day } = Object.fromEntries(lisbonDate.formatToParts(publishedAt).map(({ type, value }) => [type, value]));
  const date = new Date(`${year.padStart(4, '0')}-${month}-${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

function requireSource(condition: unknown, detail: string): asserts condition {
  if (!condition) throw new Error(`Invalid Metrobus source: ${detail}`);
}

function isLineCode(value: unknown): value is LineCode {
  return typeof value === 'string' && Object.hasOwn(linesByCode, value);
}

function record(value: unknown, location: string): Record<string, unknown> {
  requireSource(typeof value === 'object' && value !== null && !Array.isArray(value), location);
  return value as Record<string, unknown>;
}

function field(value: unknown, location: string): string {
  requireSource(typeof value === 'string' && value.trim().length > 0, location);
  return value;
}

async function list(directory: string, file: string): Promise<unknown[]> {
  const value: unknown = JSON.parse(await readFile(join(directory, file), 'utf8'));
  requireSource(Array.isArray(value) && value.length > 0, file);
  return value;
}

function readStop(value: unknown, index: number): SourceStop {
  const location = `stops.json[${index}]`;
  const row = record(value, location);
  const sourceId = field(row.id, `${location}.id`);
  const number = Number(sourceId);
  requireSource(/^\d+$/.test(sourceId) && Number.isSafeInteger(number), `${location}.id`);
  const code = field(row.code, `${location}.code`);
  const name = field(row.name, `${location}.name`);
  const lines = row.lines;
  requireSource(Array.isArray(lines) && lines.length > 0 && lines.every(isLineCode), `${location}.lines`);
  requireSource(new Set(lines).size === lines.length, `${location}.lines contains duplicates`);
  requireSource(row.isSuburbanOnly === lines.every((line) => linesByCode[line].lineType === 'suburban'),
    `${location}.isSuburbanOnly`);
  return { number, sourceId, code, name, lines };
}

function readSchedule(value: unknown, day: DayCode, stopsByName: Map<string, SourceStop>): Schedule {
  const row = record(value, `trips-${day}.json entry`);
  const id = field(row.id, `trips-${day}.json id`);
  const line = row.line;
  const direction = row.direction;
  requireSource(isLineCode(line), `${id}.line`);
  requireSource(direction === 'P-S' || direction === 'S-P', `${id}.direction`);
  requireSource(row.dayType === day && row.lineType === linesByCode[line].sourceType, `${id} variant or line type`);
  const sourceKey = id.match(/^([us]\d+)-(DU|Sab|Dom)-([01])-\d+$/);
  requireSource(sourceKey && sourceKey[1] === line.toLowerCase() && sourceKey[2] === day &&
    sourceKey[3] === (direction === 'P-S' ? '0' : '1'), `${id} disagrees with its line, variant or direction`);
  const destination = field(row.finalDestination, `${id}.finalDestination`);
  const sourcePassages = row.stops;
  requireSource(Array.isArray(sourcePassages) && sourcePassages.length > 0, `${id}.stops`);

  let previous = -1;
  const visited = new Set<number>();
  const passages = sourcePassages.map((value, index) => {
    const location = `${id}.stops[${index}]`;
    const passage = record(value, location);
    const stop = stopsByName.get(field(passage.name, `${location}.name`));
    requireSource(stop && stop.lines.includes(line), `${location} has no matching stop on ${line}`);
    requireSource(!visited.has(stop.number), `${location} repeats a stop`);
    visited.add(stop.number);

    const time = field(passage.time, `${location}.time`);
    const parts = time.match(/^(\d{2,}):([0-5]\d):([0-5]\d)$/);
    requireSource(parts && parts[0] === time, `${location}.time ${JSON.stringify(time)}`);
    const hours = Number(parts[1]);
    requireSource(Number.isSafeInteger(hours) && Math.floor(hours / 24) <= 32767,
      `${location}.time exceeds the stored day offset`);
    const seconds = hours * 3600 + Number(parts[2]) * 60 + Number(parts[3]);
    requireSource(seconds > previous, `${location} is out of source time order`);
    previous = seconds;
    return { stop, ...splitExtendedTime(time) };
  });
  requireSource(passages.at(-1)?.stop.name === destination, `${id} destination disagrees with the last stop`);
  return { id, line, direction, day, destination, passages };
}

async function readSources(directory: string) {
  const stops = (await list(directory, 'stops.json')).map(readStop);
  for (const key of ['number', 'sourceId', 'code', 'name'] as const) {
    requireSource(new Set(stops.map((stop) => stop[key])).size === stops.length, `duplicate stop ${key}`);
  }
  const stopsByName = new Map(stops.map((stop) => [stop.name, stop]));
  const days = await Promise.all((['DU', 'Sab', 'Dom'] as const).map(async (day) =>
    (await list(directory, `trips-${day}.json`)).map((row) => readSchedule(row, day, stopsByName))));
  const schedules = days.flat();
  requireSource(new Set(schedules.map((schedule) => schedule.id)).size === schedules.length, 'duplicate trip ID');
  const served = new Map(stops.map((stop) => [stop.number, new Set<LineCode>()]));
  for (const schedule of schedules) {
    for (const { stop } of schedule.passages) served.get(stop.number)?.add(schedule.line);
  }
  for (const stop of stops) {
    requireSource(served.get(stop.number)?.size === stop.lines.length, `${stop.sourceId} has unmatched lines`);
  }
  return { stops, schedules };
}

const referenceScheduleIds = [
  'u1-DU-0-854', 'u1-DU-1-773', 'u2-DU-0-619', 'u2-DU-1-846', 'u3-DU-0-856', 'u3-DU-1-842',
  'u1-Sab-0-512', 'u1-Sab-1-372', 'u2-Sab-0-463', 'u2-Sab-1-514', 'u3-Sab-0-516', 'u3-Sab-1-351',
  'u1-Dom-0-124', 'u1-Dom-1-263', 'u2-Dom-0-126', 'u2-Dom-1-231', 'u3-Dom-0-210', 'u3-Dom-1-212',
];
const referencePatternKeys = [
  'U1|P-S|273,272,271,270,269,233,234,235,236,237,238,239,240,241,242',
  'U1|S-P|242,241,240,239,238,237,236,235,234,233,269,270,271,272,273',
  'U2|P-S|229,230,231,232,233,234,235,236,237,238,239,240,241,242',
  'U2|S-P|242,241,240,239,238,237,236,235,234,233,232,274,275,276',
  'U3|P-S|273,272,271,270,232,274,275,276',
  'U3|S-P|229,230,231,232,270,271,272,273',
];
const compareText = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const fixedUuid = (suffix: number) => `01900000-0000-7000-8000-${String(suffix).padStart(12, '0')}`;
const stopUuid = (stop: SourceStop) => fixedUuid(200 + stop.number);
const lineUuid = (line: LineCode) => fixedUuid(linesByCode[line].suffix);

function patternKey(pattern: Pattern): string {
  return `${pattern.line}|${pattern.direction}|${pattern.stops.map((stop) => stop.number).join(',')}`;
}

function comparePatterns(left: Pattern, right: Pattern): number {
  const group = compareText(left.line, right.line) || compareText(left.direction, right.direction);
  if (group) return group;
  for (let i = 0; i < Math.min(left.stops.length, right.stops.length); i++) {
    const difference = left.stops[i].number - right.stops[i].number;
    if (difference) return difference;
  }
  return left.stops.length - right.stops.length;
}

function buildSeed({ stops, schedules }: Awaited<ReturnType<typeof readSources>>) {
  const foundPatterns = new Map<string, Pattern>();
  for (const schedule of schedules) {
    const pattern = { line: schedule.line, direction: schedule.direction, stops: schedule.passages.map(({ stop }) => stop) };
    foundPatterns.set(patternKey(pattern), pattern);
  }
  const referencePatterns = referencePatternKeys.map((key) => {
    const pattern = foundPatterns.get(key);
    requireSource(pattern, `missing reference pattern ${key}`);
    foundPatterns.delete(key);
    return pattern;
  });
  const patterns = [...referencePatterns, ...[...foundPatterns.values()].sort(comparePatterns)];
  const patternNumbers = new Map<string, number>();
  const catalogue = patterns.flatMap((pattern, index) => {
    const group = `${pattern.line}|${pattern.direction}`;
    const patternNo = (patternNumbers.get(group) ?? 0) + 1;
    patternNumbers.set(group, patternNo);
    return pattern.stops.map((stop, position) => ({
      id: fixedUuid(6000 + 100 * (index + 1) + position + 1),
      line_id: lineUuid(pattern.line), stop_id: stopUuid(stop), direction: pattern.direction,
      pattern_no: patternNo, position: position + 1,
    }));
  });

  const otherSchedules = new Map(schedules.map((schedule) => [schedule.id, schedule]));
  const references = referenceScheduleIds.map((id, index) => {
    const schedule = otherSchedules.get(id);
    requireSource(schedule, `missing reference schedule ${id}`);
    const key = patternKey({ ...schedule, stops: schedule.passages.map(({ stop }) => stop) });
    requireSource(key === referencePatternKeys[index % 6], `changed reference pattern for ${id}`);
    otherSchedules.delete(id);
    return schedule;
  });
  const schedulesInOrder = [...references, ...[...otherSchedules.values()].sort((a, b) => compareText(a.id, b.id))];
  const versions = schedulesInOrder.map((schedule, index) => {
    const n = index + 1;
    const k = n - referenceScheduleIds.length;
    return {
      id: fixedUuid(k > 0 ? 20000 + k : 500 + n),
      schedule_id: fixedUuid(k > 0 ? 10000 + k : 400 + n),
      line_id: lineUuid(schedule.line), source_trip_id: schedule.id, direction: schedule.direction,
      final_destination: schedule.destination, version: 1, day_variant: variants[schedule.day], time_zone: timeZone,
    };
  });
  const passages = schedulesInOrder.flatMap((schedule, index) => {
    const n = index + 1;
    const k = n - referenceScheduleIds.length;
    const base = k > 0 ? 1000000 + 100 * k : 70000 + 100 * n;
    return schedule.passages.map((passage, position) => ({
      id: fixedUuid(base + position + 1), schedule_version_id: versions[index].id,
      stop_id: stopUuid(passage.stop), position: position + 1,
      local_time: passage.localTime, day_offset: passage.dayOffset,
    }));
  });
  const lines = (Object.keys(linesByCode) as LineCode[]).map((code) => ({
    id: lineUuid(code), source_code: code, line_type: linesByCode[code].lineType, name: code,
  }));
  const stopRows = stops.map((stop) => ({
    id: stopUuid(stop), source_stop_id: stop.sourceId, source_code: stop.code, name: stop.name,
  }));
  const ids = [...lines, ...stopRows, ...catalogue, ...versions, ...passages].map(({ id }) => id);
  ids.push(...versions.map((row) => row.schedule_id));
  requireSource(new Set(ids).size === ids.length, 'fixed IDs collide');
  return { lines, stops: stopRows, catalogue, versions, passages };
}

type Seed = ReturnType<typeof buildSeed>;
type SeedTable = 'lines' | 'stops' | 'line_stops' | 'schedule_versions' | 'schedule_stop_times';
type SeedRow = { id: string } & Record<string, string | number>;

async function insertRows(tx: Tx, table: SeedTable, rows: SeedRow[]) {
  const columns = Object.keys(rows[0]).join(', ');
  await tx.query(`INSERT INTO ${table} (${columns})
    SELECT ${columns} FROM jsonb_populate_recordset(NULL::${table}, $1::jsonb)`, [JSON.stringify(rows)]);
}

function incompatible(detail: string): never {
  throw new Error(`Incompatible Metrobus installation: ${detail}`);
}

function verifyRows<T extends { id: string }>(actual: readonly T[], expected: readonly SeedRow[], table: SeedTable) {
  const byId = new Map(actual.map((row) => [row.id, row]));
  for (const row of expected) {
    const stored = byId.get(row.id);
    for (const [field, value] of Object.entries(row)) {
      if (!stored || stored[field as keyof T] !== value) incompatible(`${table} ${row.id} (${field})`);
    }
  }
}

async function verifyInstallation(tx: Tx, seed: Seed) {
  const lines = await tx.query<SeedRow>('SELECT id, source_code, line_type FROM lines');
  verifyRows(lines.rows, seed.lines.map(({ id, source_code, line_type }) => ({ id, source_code, line_type })), 'lines');
  const stops = await tx.query<SeedRow>('SELECT id, source_stop_id, source_code FROM stops');
  verifyRows(stops.rows, seed.stops.map(({ id, source_stop_id, source_code }) => ({ id, source_stop_id, source_code })), 'stops');

  const bySchedule = new Map(seed.versions.map((row) => [row.schedule_id, row]));
  const byOrigin = new Map(seed.versions.map((row) => [row.source_trip_id, row]));
  const versions = await tx.query<Seed['versions'][number] & {
    effective_from: string; published_at: Date | null; source_trip_id: string | null;
  }>(`SELECT id, schedule_id, line_id, direction, day_variant, source_trip_id, final_destination,
       version, time_zone, effective_from::text, published_at
     FROM schedule_versions WHERE schedule_id = ANY($1::uuid[]) OR source_trip_id = ANY($2::text[])`,
    [[...bySchedule.keys()], [...byOrigin.keys()]]);
  const firstVersions = versions.rows.filter((row) => row.version === 1);
  verifyRows(firstVersions, seed.versions, 'schedule_versions');
  const publishedAt = firstVersions[0]?.published_at;
  if (!publishedAt || firstVersions.length !== seed.versions.length) incompatible('initial versions are missing or unpublished');
  const effectiveFrom = initialVigency(publishedAt);
  for (const row of firstVersions) {
    if (row.published_at?.getTime() !== publishedAt.getTime() || row.effective_from !== effectiveFrom) {
      incompatible(`initial publication or vigency of ${row.id}`);
    }
  }
  for (const row of versions.rows) {
    const expected = bySchedule.get(row.schedule_id);
    if (!expected || row.source_trip_id !== expected.source_trip_id ||
        row.line_id !== expected.line_id || row.day_variant !== expected.day_variant) {
      incompatible(`stable association of ${row.id}`);
    }
  }

  const passages = await tx.query<SeedRow>(`SELECT id, schedule_version_id, stop_id, position, local_time::text, day_offset
    FROM schedule_stop_times WHERE schedule_version_id = ANY($1::uuid[])`, [seed.versions.map(({ id }) => id)]);
  if (passages.rows.length !== seed.passages.length) incompatible('initial passage count');
  verifyRows(passages.rows, seed.passages, 'schedule_stop_times');
}

export async function installNetworkSeed(
  pool: pg.Pool,
  { sourceDirectory, now }: { sourceDirectory: string; now: () => Date },
): Promise<void> {
  const seed = buildSeed(await readSources(sourceDirectory));
  await withTransaction(pool, async (tx) => {
    // Serialize the empty-state decision between installers in the same schema.
    await tx.query('LOCK TABLE lines IN SHARE ROW EXCLUSIVE MODE');
    const { rows: [{ installed }] } = await tx.query<{ installed: boolean }>(`
      SELECT EXISTS (
        SELECT 1 FROM lines UNION ALL SELECT 1 FROM stops UNION ALL SELECT 1 FROM line_stops
        UNION ALL SELECT 1 FROM schedule_versions UNION ALL SELECT 1 FROM schedule_stop_times
        UNION ALL SELECT 1 FROM trips UNION ALL SELECT 1 FROM trip_versions UNION ALL SELECT 1 FROM trip_stop_times
      ) AS installed`);
    if (installed) {
      await verifyInstallation(tx, seed);
      return;
    }

    const publishedAt = now();
    const effectiveFrom = initialVigency(publishedAt);
    await insertRows(tx, 'lines', seed.lines);
    await insertRows(tx, 'stops', seed.stops);
    await insertRows(tx, 'line_stops', seed.catalogue);
    await insertRows(tx, 'schedule_versions', seed.versions.map((row) => ({
      ...row, effective_from: effectiveFrom, published_at: publishedAt.toISOString(),
    })));
    await insertRows(tx, 'schedule_stop_times', seed.passages);
  });
}
