import assert from 'node:assert/strict';
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setImmediate } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import pg from 'pg';
import { v7 as uuidv7 } from 'uuid';
import { getDayVariant, resolvePassageTime } from '../../src/modules/network/network-calendar.js';
import { installNetworkSeed } from '../../src/modules/network/network-seed.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';

const tables = [
  'lines', 'stops', 'line_stops', 'schedule_versions', 'schedule_stop_times',
  'trips', 'trip_versions', 'trip_stop_times',
] as const;
type Table = (typeof tables)[number];
type Row = Record<string, string | number | boolean | null>;

const schemaColumns: Record<Table, string[]> = {
  lines: ['source_code:text', 'line_type:text', 'name:text'],
  stops: ['source_stop_id:text', 'source_code:text', 'name:text'],
  line_stops: ['line_id:uuid', 'stop_id:uuid', 'direction:text', 'pattern_no:integer', 'position:integer'],
  schedule_versions: [
    'schedule_id:uuid', 'line_id:uuid', 'source_trip_id:text?', 'direction:text',
    'final_destination:text', 'version:integer', 'day_variant:text', 'time_zone:text',
    'effective_from:date', 'published_at:timestamp with time zone?',
  ],
  schedule_stop_times: [
    'schedule_version_id:uuid', 'stop_id:uuid', 'position:integer',
    'local_time:time(0) without time zone', 'day_offset:smallint=0',
  ],
  trips: ['line_id:uuid', 'service_date:date', 'schedule_id:uuid'],
  trip_versions: [
    'trip_id:uuid', 'schedule_version_id:uuid', 'line_id:uuid', 'schedule_id:uuid',
    'version:integer', 'service_date:date', 'is_current:boolean=false',
  ],
  trip_stop_times: [
    'trip_version_id:uuid', 'stop_id:uuid', 'position:integer', 'planned_at:timestamp(0) with time zone',
  ],
};

const keys: Record<Table, string[]> = {
  lines: ['source_code'],
  stops: ['source_stop_id', 'source_code'],
  line_stops: ['line_id, direction, pattern_no, position'],
  schedule_versions: ['id, line_id, schedule_id', 'schedule_id, version'],
  schedule_stop_times: ['schedule_version_id, position'],
  trips: ['id, line_id, schedule_id, service_date', 'schedule_id, service_date'],
  trip_versions: ['trip_id, version'],
  trip_stop_times: ['trip_version_id, position'],
};

const foreignKeys = [
  'line_stops:line_id->lines:id',
  'line_stops:stop_id->stops:id',
  'schedule_versions:line_id->lines:id',
  'schedule_stop_times:schedule_version_id->schedule_versions:id',
  'schedule_stop_times:stop_id->stops:id',
  'trips:line_id->lines:id',
  'trip_stop_times:trip_version_id->trip_versions:id',
  'trip_stop_times:stop_id->stops:id',
  'trip_versions:trip_id, line_id, schedule_id, service_date->trips:id, line_id, schedule_id, service_date',
  'trip_versions:schedule_version_id, line_id, schedule_id->schedule_versions:id, line_id, schedule_id',
];

const options = {
  skip: !process.env.TEST_DATABASE_URL && !process.env.CI
    ? 'Set TEST_DATABASE_URL to run the PostgreSQL tests'
    : false,
};

async function assertNetworkSchema(pool: pg.Pool, schema: string) {
  const { rows } = await pool.query<{ table_name: string }>(
    'SELECT table_name FROM information_schema.tables WHERE table_schema = $1 AND table_name = ANY($2) AND table_type = $3',
    [schema, tables, 'BASE TABLE'],
  );
  assert.deepEqual(rows.map(({ table_name }) => table_name).sort(), [...tables].sort(), 'NET base tables');
}

function storageTest(name: string, work: (db: TestDatabase) => Promise<void>) {
  test(name, options, async () => {
    const connectionString = process.env.TEST_DATABASE_URL;
    if (!connectionString) throw new Error('TEST_DATABASE_URL must point to a disposable PostgreSQL instance');
    const db = await createTestDatabase(connectionString, 'network_storage');
    try {
      await assertNetworkSchema(db.pool, db.schema);
      await work(db);
    } finally {
      await db.drop();
    }
  });
}

async function expectSqlState(operation: Promise<unknown>, code: string) {
  await assert.rejects(operation, { code });
}

const sourceDirectory = fileURLToPath(new URL('../../seed/metrobus/', import.meta.url));

type Day = 'DU' | 'Sab' | 'Dom';
type SourceStop = { id: string; code: string; name: string };
type SourceTrip = {
  id: string;
  line: string;
  dayType: Day;
  direction: string;
  finalDestination: string;
  stops: { name: string; time: string }[];
};

const variants = { DU: 'weekday', Sab: 'saturday', Dom: 'sunday' } as const;
const lineCodes = ['U1', 'U2', 'U3', 'S1', 'S2'];
const referenceIds = [
  'u1-DU-0-854', 'u1-DU-1-773', 'u2-DU-0-619', 'u2-DU-1-846', 'u3-DU-0-856', 'u3-DU-1-842',
  'u1-Sab-0-512', 'u1-Sab-1-372', 'u2-Sab-0-463', 'u2-Sab-1-514', 'u3-Sab-0-516', 'u3-Sab-1-351',
  'u1-Dom-0-124', 'u1-Dom-1-263', 'u2-Dom-0-126', 'u2-Dom-1-231', 'u3-Dom-0-210', 'u3-Dom-1-212',
];
const referenceRoutes = [
  [273, 272, 271, 270, 269, 233, 234, 235, 236, 237, 238, 239, 240, 241, 242],
  [242, 241, 240, 239, 238, 237, 236, 235, 234, 233, 269, 270, 271, 272, 273],
  [229, 230, 231, 232, 233, 234, 235, 236, 237, 238, 239, 240, 241, 242],
  [242, 241, 240, 239, 238, 237, 236, 235, 234, 233, 232, 274, 275, 276],
  [273, 272, 271, 270, 232, 274, 275, 276],
  [229, 230, 231, 232, 270, 271, 272, 273],
];
const fixedUuid = (suffix: number) => `01900000-0000-7000-8000-${String(suffix).padStart(12, '0')}`;
const uuidV7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const firstInstall = new Date('2026-07-09T23:30:00Z');
const firstVigency = '2026-07-09';
const laterInstall = new Date('2026-07-14T12:00:00Z');
const serviceDates = ['2026-07-10', '2026-07-11'];

async function readOriginals() {
  const stops = JSON.parse(await readFile(resolve(sourceDirectory, 'stops.json'), 'utf8')) as SourceStop[];
  const days = await Promise.all((['DU', 'Sab', 'Dom'] as const).map(async (day) => {
    const trips = JSON.parse(await readFile(resolve(sourceDirectory, `trips-${day}.json`), 'utf8')) as SourceTrip[];
    assert.ok(trips.every((trip) => trip.dayType === day));
    return trips;
  }));
  assert.deepEqual(days.map((trips) => [trips.length, trips.reduce((n, trip) => n + trip.stops.length, 0)]),
    [[459, 7461], [302, 4654], [264, 4047]]);
  assert.equal(stops.length, 39);
  return { stops, trips: days.flat() };
}

async function readNetworkState(pool: pg.Pool | pg.PoolClient) {
  const state: Row[][] = [];
  for (const table of tables) {
    const { rows } = await pool.query<{ row: Row }>(`SELECT to_jsonb(t) AS row FROM ${table} t ORDER BY t.id`);
    state.push(rows.map(({ row }) => row));
  }
  return state;
}

async function compareRows(pool: pg.Pool, table: Table, expected: Row[]) {
  const { rows } = await pool.query<{ row: Row }>(`SELECT to_jsonb(t) AS row FROM ${table} t ORDER BY t.id`);
  const byId = new Map(rows.map(({ row }) => [row.id, row]));
  assert.equal(rows.length, expected.length, table);
  for (const row of expected) {
    const persisted = byId.get(row.id);
    assert.ok(persisted, `${table}: ${row.id}`);
    for (const [field, value] of Object.entries(row)) {
      const observed: Row[string] = persisted[field];
      const normalized: Row[string] = (field === 'planned_at' || field === 'published_at') && typeof observed === 'string'
        ? new Date(observed).toISOString()
        : observed;
      assert.equal(normalized, value, `${table}: ${row.id}.${field}`);
    }
    assert.match(String(persisted.id), uuidV7);
  }
}

function expectedNetwork({ stops, trips }: Awaited<ReturnType<typeof readOriginals>>, reduced = false) {
  const stopByName = new Map(stops.map((stop) => [stop.name, stop]));
  assert.equal(stopByName.size, stops.length);
  const stopFor = (name: string) => {
    const stop = stopByName.get(name);
    assert.ok(stop, name);
    return stop;
  };
  const path = (trip: SourceTrip) => trip.stops.map(({ name }) => Number(stopFor(name).id));
  const signature = (trip: SourceTrip) => JSON.stringify([trip.line, trip.direction, path(trip)]);
  const tripById = new Map(trips.map((trip) => [trip.id, trip]));
  assert.equal(tripById.size, 1025);
  const referenceTrips = referenceIds.map((id) => {
    const trip = tripById.get(id);
    assert.ok(trip, id);
    return trip;
  });
  const referenceKeys = referenceTrips.slice(0, 6).map(signature);
  for (const [index, trip] of referenceTrips.entries()) {
    assert.deepEqual(path(trip), referenceRoutes[index % 6], trip.id);
  }
  const routeTrips = new Map(trips.map((trip) => [signature(trip), trip]));
  const extras = [...routeTrips.values()].filter((trip) => !referenceKeys.includes(signature(trip)));
  const compareText = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
  extras.sort((a, b) => {
    const group = compareText(a.line, b.line) || compareText(a.direction, b.direction);
    if (group) return group;
    const left = path(a);
    const right = path(b);
    for (let i = 0; i < Math.min(left.length, right.length); i++) {
      if (left[i] !== right[i]) return left[i] - right[i];
    }
    return left.length - right.length;
  });
  const routes = [...referenceTrips.slice(0, 6), ...extras];
  assert.equal(routes.length, 18);
  const selectedRoutes = reduced ? routes.slice(0, 6) : routes;
  const selectedTrips = reduced ? referenceTrips : [
    ...referenceTrips,
    ...trips.filter((trip) => !referenceIds.includes(trip.id)).sort((a, b) => compareText(a.id, b.id)),
  ];
  const usedStops = new Set(selectedRoutes.flatMap((trip) => path(trip)));
  const lineId = (code: string) => {
    assert.ok(lineCodes.includes(code), code);
    return fixedUuid(101 + lineCodes.indexOf(code));
  };
  const lines = (reduced ? lineCodes.slice(0, 3) : lineCodes).map((code) => ({
    id: lineId(code), source_code: code, line_type: code.startsWith('U') ? 'urban' : 'suburban', name: code,
  }));
  const stopRows = stops.filter((stop) => usedStops.has(Number(stop.id))).map((stop) => ({
    id: fixedUuid(200 + Number(stop.id)), source_stop_id: stop.id, source_code: stop.code, name: stop.name,
  }));
  const routeRows = selectedRoutes.flatMap((trip, index) => {
    const pattern = selectedRoutes.slice(0, index + 1)
      .filter((other) => other.line === trip.line && other.direction === trip.direction).length;
    return path(trip).map((stopId, position) => ({
      id: fixedUuid(6000 + 100 * (index + 1) + position + 1), line_id: lineId(trip.line),
      stop_id: fixedUuid(200 + stopId), direction: trip.direction, pattern_no: pattern, position: position + 1,
    }));
  });
  const schedules = selectedTrips.map((trip, index) => {
    const n = index + 1;
    const k = n - referenceIds.length;
    return {
      id: fixedUuid(k > 0 ? 20000 + k : 500 + n),
      schedule_id: fixedUuid(k > 0 ? 10000 + k : 400 + n),
      line_id: lineId(trip.line), source_trip_id: trip.id, direction: trip.direction,
      final_destination: trip.finalDestination, version: 1, day_variant: variants[trip.dayType],
      time_zone: 'Europe/Lisbon', effective_from: firstVigency,
    };
  });
  const recurring = selectedTrips.flatMap((trip, index) => {
    const n = index + 1;
    const k = n - referenceIds.length;
    return trip.stops.map(({ name, time }, position) => {
      const [hour, minute, second] = time.split(':');
      const hours = Number(hour);
      return {
        id: fixedUuid((k > 0 ? 1000000 + 100 * k : 70000 + 100 * n) + position + 1),
        schedule_version_id: schedules[index].id, stop_id: fixedUuid(200 + Number(stopFor(name).id)),
        position: position + 1, local_time: `${String(hours % 24).padStart(2, '0')}:${minute}:${second}`,
        day_offset: Math.floor(hours / 24),
      };
    });
  });
  const fixture = { lines, stops: stopRows, line_stops: routeRows, schedule_versions: schedules, schedule_stop_times: recurring };
  const ids = [...Object.values(fixture).flatMap((rows) => rows.map((row) => row.id)), ...schedules.map((row) => row.schedule_id)];
  assert.equal(new Set(ids).size, ids.length, 'globally distinct fixed UUIDs');
  assert.deepEqual(Object.values(fixture).map((rows) => rows.length), reduced
    ? [3, 22, 74, 18, 222]
    : [5, 39, 412, 1025, 16162]);
  return fixture;
}

async function assertOperationalState(pool: pg.Pool, expected: ReturnType<typeof expectedNetwork>) {
  await compareRows(pool, 'lines', expected.lines);
  await compareRows(pool, 'stops', expected.stops);
  await compareRows(pool, 'line_stops', expected.line_stops);
  await compareRows(pool, 'schedule_versions', expected.schedule_versions);
  await compareRows(pool, 'schedule_stop_times', expected.schedule_stop_times);
  const publication = await pool.query('SELECT id FROM schedule_versions WHERE published_at IS NULL');
  assert.equal(publication.rowCount, 0, 'all first versions published');
  for (const table of ['trips', 'trip_versions', 'trip_stop_times'] as const) {
    await compareRows(pool, table, []);
  }
}

async function insertFixtureRows(pool: pg.Pool | pg.PoolClient, table: Table, rows: Row[]) {
  if (!rows.length) return;
  const fields = Object.keys(rows[0]).join(', ');
  await pool.query(`INSERT INTO ${table} (${fields})
    SELECT ${fields} FROM jsonb_populate_recordset(NULL::${table}, $1::jsonb)`, [JSON.stringify(rows)]);
}

async function prepareReferenceFixture(pool: pg.Pool) {
  const fixture = expectedNetwork(await readOriginals(), true);
  await insertFixtureRows(pool, 'lines', fixture.lines);
  await insertFixtureRows(pool, 'stops', fixture.stops);
  await insertFixtureRows(pool, 'line_stops', fixture.line_stops);
  const published = fixture.schedule_versions.map((row) => ({ ...row, published_at: firstInstall.toISOString() }));
  await insertFixtureRows(pool, 'schedule_versions', published);
  await insertFixtureRows(pool, 'schedule_stop_times', fixture.schedule_stop_times);

  const trips: Row[] = [];
  const revisions: Row[] = [];
  const passages: Row[] = [];
  for (const date of serviceDates) {
    for (const [index, schedule] of fixture.schedule_versions.entries()) {
      if (schedule.day_variant !== getDayVariant(date)) continue;
      const suffix = date.replaceAll('-', '') + String(index + 1).padStart(2, '0');
      const tripId = `01900000-0000-7000-8001-${suffix}00`;
      const revisionId = `01900000-0000-7000-8002-${suffix}00`;
      const identity = { line_id: schedule.line_id, schedule_id: schedule.schedule_id, service_date: date };
      trips.push({ id: tripId, ...identity });
      revisions.push({
        id: revisionId, trip_id: tripId, schedule_version_id: schedule.id, ...identity, version: 1, is_current: true,
      });
      for (const passage of fixture.schedule_stop_times.filter((row) => row.schedule_version_id === schedule.id)) {
        const planned = resolvePassageTime(date, passage.local_time, passage.day_offset);
        passages.push({
          id: `01900000-0000-7000-8003-${suffix}${String(passage.position).padStart(2, '0')}`,
          trip_version_id: revisionId, stop_id: passage.stop_id, position: passage.position,
          planned_at: new Date(planned.plannedAt).toISOString(),
        });
      }
    }
  }
  await insertFixtureRows(pool, 'trips', trips);
  await insertFixtureRows(pool, 'trip_versions', revisions);
  await insertFixtureRows(pool, 'trip_stop_times', passages);
  return { ...fixture, schedule_versions: published, trips, trip_versions: revisions, trip_stop_times: passages };
}

storageTest('should apply the NET tables, columns, keys and query indexes (A, AC-07/15/20)', async ({ pool, schema }) => {
  const columns = await pool.query<{ table_name: Table; definition: string }>(`
    SELECT t.relname AS table_name,
      a.attname || ':' || format_type(a.atttypid, a.atttypmod) ||
      CASE WHEN a.attnotnull THEN '' ELSE '?' END ||
      COALESCE('=' || CASE WHEN pg_get_expr(d.adbin, d.adrelid) = 'now()' THEN 'CURRENT_TIMESTAMP'
        ELSE pg_get_expr(d.adbin, d.adrelid) END, '') AS definition
    FROM pg_class t
    JOIN pg_namespace n ON n.oid = t.relnamespace
    JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum > 0 AND NOT a.attisdropped
    LEFT JOIN pg_attrdef d ON d.adrelid = t.oid AND d.adnum = a.attnum
    WHERE n.nspname = $1 AND t.relname = ANY($2)`, [schema, tables]);
  for (const table of tables) {
    const common = ['id:uuid', 'created_at:timestamp with time zone=CURRENT_TIMESTAMP', 'updated_at:timestamp with time zone=CURRENT_TIMESTAMP'];
    assert.deepEqual(columns.rows.filter((row) => row.table_name === table).map((row) => row.definition).sort(),
      [...common, ...schemaColumns[table]].sort(), table);
  }

  const constraints = await pool.query<{
    table_name: Table; kind: string; definition: string; key_columns: string; on_delete: string; on_update: string;
  }>(`
    SELECT t.relname AS table_name, c.contype AS kind, pg_get_constraintdef(c.oid) AS definition,
      (SELECT string_agg(a.attname, ', ' ORDER BY k.ordinality)
       FROM unnest(c.conkey) WITH ORDINALITY AS k(attnum, ordinality)
       JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = k.attnum) AS key_columns,
      c.confdeltype AS on_delete, c.confupdtype AS on_update
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = $1 AND t.relname = ANY($2)`, [schema, tables]);
  for (const table of tables) {
    const definitions = constraints.rows.filter((row) => row.table_name === table);
    assert.deepEqual(definitions.filter((row) => row.kind === 'p').map((row) => row.definition), ['PRIMARY KEY (id)']);
    const unique = definitions.filter((row) => row.kind === 'u').map((row) => row.key_columns);
    for (const key of keys[table]) assert.ok(unique.includes(key), `${table}: ${key}`);
  }

  const fks = constraints.rows.filter((row) => row.kind === 'f').map((row) => {
    assert.equal(row.on_delete, 'a', row.definition);
    assert.equal(row.on_update, 'a', row.definition);
    const match = row.definition.match(/^FOREIGN KEY \(([^)]+)\) REFERENCES (?:\w+\.)?(\w+)\(([^)]+)\)/);
    assert.ok(match, row.definition);
    return `${row.table_name}:${match[1]}->${match[2]}:${match[3]}`;
  });
  assert.deepEqual(fks.sort(), [...foreignKeys].sort());

  const indexes = await pool.query<{ name: string; unique_key: boolean; columns: string[]; predicate: string | null }>(`
    SELECT t.relname AS name, i.indisunique AS unique_key,
      ARRAY(SELECT (SELECT a.attname FROM pg_attribute a
                    WHERE a.attrelid = t.oid AND a.attnum = i.indkey[pos - 1]) ||
                   CASE WHEN (i.indoption[pos - 1] & 1) = 1 THEN ' DESC' ELSE '' END
            FROM generate_series(1, i.indnkeyatts) AS pos) AS columns,
      pg_get_expr(i.indpred, i.indrelid) AS predicate
    FROM pg_index i JOIN pg_class t ON t.oid = i.indrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = $1 AND t.relname = ANY($2) AND i.indisvalid`, [schema, tables]);
  const definitions = indexes.rows.map((row) => ({
    ...row, predicate: row.predicate?.replace(/[()]/g, '') ?? null,
  }));
  const expected = [
    { name: 'schedule_versions', unique_key: true, columns: ['schedule_id', 'effective_from DESC'], predicate: 'published_at IS NOT NULL' },
    { name: 'schedule_versions', unique_key: false, columns: ['line_id', 'day_variant', 'schedule_id', 'effective_from DESC'], predicate: 'published_at IS NOT NULL' },
    { name: 'trip_versions', unique_key: true, columns: ['trip_id'], predicate: 'is_current' },
    { name: 'trip_versions', unique_key: false, columns: ['line_id', 'service_date'], predicate: 'is_current' },
    { name: 'trip_stop_times', unique_key: false, columns: ['stop_id', 'planned_at'], predicate: null },
  ];
  for (const index of expected) assert.ok(definitions.some((row) =>
    row.name === index.name && row.unique_key === index.unique_key && row.predicate === index.predicate &&
    row.columns.join(',') === index.columns.join(',')), JSON.stringify(index));
});

storageTest('should enforce approved constraints and allow the matching positive controls (A, AC-07/20)', async ({ pool }) => {
  const fixture = await prepareReferenceFixture(pool);
  const schedule = fixture.schedule_versions[0];
  const trip = fixture.trips[0];
  const revision = fixture.trip_versions[0];
  const rowWithNewId = (row: Row) => ({ ...row, id: uuidv7() });
  const conflicts = [
    ['line_stops', fixture.line_stops[0]], ['schedule_stop_times', fixture.schedule_stop_times[0]],
    ['trip_stop_times', fixture.trip_stop_times[0]], ['schedule_versions', schedule],
    ['trips', trip], ['trip_versions', revision],
  ] as const;
  for (const [table, row] of conflicts) {
    await expectSqlState(insertFixtureRows(pool, table, [rowWithNewId(row)]), '23505');
  }
  await expectSqlState(insertFixtureRows(pool, 'trip_versions', [{ ...rowWithNewId(revision), version: 2 }]), '23505');
  await expectSqlState(insertFixtureRows(pool, 'schedule_versions', [{ ...rowWithNewId(schedule), version: 2 }]), '23505');
  const draft = { ...rowWithNewId(schedule), version: 2, published_at: null };
  await insertFixtureRows(pool, 'schedule_versions', [draft]);
  await insertFixtureRows(pool, 'schedule_stop_times', [{
    ...rowWithNewId(fixture.schedule_stop_times[0]), schedule_version_id: draft.id,
  }]);
  await insertFixtureRows(pool, 'trips', [{ ...rowWithNewId(trip), service_date: '2026-07-13' }]);
  const history = {
    id: uuidv7(), trip_id: revision.trip_id, schedule_version_id: revision.schedule_version_id,
    line_id: revision.line_id, schedule_id: revision.schedule_id, service_date: revision.service_date, version: 2,
  };
  await insertFixtureRows(pool, 'trip_versions', [history]);
  assert.equal((await pool.query('SELECT is_current FROM trip_versions WHERE id = $1', [history.id])).rows[0].is_current, false);
  await insertFixtureRows(pool, 'trip_stop_times', [{
    ...rowWithNewId(fixture.trip_stop_times[0]), trip_version_id: history.id,
  }]);

  for (const [column, value] of [
    ['trip_id', uuidv7()], ['schedule_version_id', uuidv7()], ['line_id', fixture.lines[1].id],
    ['schedule_id', fixture.schedule_versions[1].schedule_id], ['service_date', '2026-07-11'],
  ]) {
    await expectSqlState(insertFixtureRows(pool, 'trip_versions', [{
      ...rowWithNewId(revision), version: 3, is_current: false, [column]: value,
    }]), '23503');
  }
  // With the concrete side intact, separately reject an existing revision of another schedule or line.
  for (const incompatible of [fixture.schedule_versions[1], fixture.schedule_versions[2]]) {
    await expectSqlState(insertFixtureRows(pool, 'trip_versions', [{
      ...rowWithNewId(revision), version: 3, is_current: false, schedule_version_id: incompatible.id,
    }]), '23503');
  }
  await expectSqlState(insertFixtureRows(pool, 'line_stops', [{
    ...rowWithNewId(fixture.line_stops[0]), position: 99, stop_id: uuidv7(),
  }]), '23503');
  await expectSqlState(insertFixtureRows(pool, 'lines', [{ ...rowWithNewId(fixture.lines[0]), source_code: 'required-name', name: null }]), '23502');

  const invalidUpdates: [Table, string, string | number, Row][] = [
    ['lines', 'line_type', 'express', fixture.lines[0]],
    ['line_stops', 'direction', 'P-P', fixture.line_stops[0]],
    ['line_stops', 'pattern_no', 0, fixture.line_stops[0]],
    ['line_stops', 'position', 0, fixture.line_stops[0]],
    ['schedule_versions', 'direction', 'P-P', schedule],
    ['schedule_versions', 'version', 0, schedule],
    ['schedule_versions', 'day_variant', 'holiday', schedule],
    ['schedule_versions', 'time_zone', 'UTC', schedule],
    ['schedule_stop_times', 'position', 0, fixture.schedule_stop_times[0]],
    ['schedule_stop_times', 'local_time', '24:00:00', fixture.schedule_stop_times[0]],
    ['schedule_stop_times', 'day_offset', -1, fixture.schedule_stop_times[0]],
    ['trip_versions', 'version', 0, revision],
    ['trip_stop_times', 'position', 0, fixture.trip_stop_times[0]],
  ];
  for (const [table, column, value, row] of invalidUpdates) {
    await expectSqlState(pool.query(`UPDATE ${table} SET ${column} = $1 WHERE id = $2`, [value, row.id]), '23514');
  }
  const recurring = {
    id: uuidv7(), schedule_version_id: draft.id, position: 2,
    stop_id: fixture.schedule_stop_times[0].stop_id, local_time: fixture.schedule_stop_times[0].local_time,
  };
  await insertFixtureRows(pool, 'schedule_stop_times', [recurring]);
  assert.equal((await pool.query('SELECT day_offset FROM schedule_stop_times WHERE id = $1', [recurring.id])).rows[0].day_offset, 0);
});

storageTest('should retain both plan revisions and their exact schedules (B, AC-07)', async ({ pool }) => {
  const fixture = await prepareReferenceFixture(pool);
  const previous = fixture.trip_versions[0];
  const initialPassages = fixture.trip_stop_times.filter((row) => row.trip_version_id === previous.id);
  const schedule = fixture.schedule_versions[0];
  const timetable = (await readOriginals()).trips.find((trip) => trip.id === 'u1-DU-0-817');
  assert.ok(timetable);
  const oldTimes = fixture.schedule_stop_times.filter((row) => row.schedule_version_id === schedule.id);
  assert.deepEqual(timetable.stops.map(({ name }) => name), oldTimes.map((row) =>
    fixture.stops.find((stop) => stop.id === row.stop_id)?.name));
  const nextSchedule = { ...schedule, id: uuidv7(), version: 2, effective_from: '2026-07-10' };
  const next = { ...previous, id: uuidv7(), schedule_version_id: nextSchedule.id, version: 2 };
  const nextTimes = oldTimes.map((row, i) => ({
    ...row, id: uuidv7(), schedule_version_id: nextSchedule.id, local_time: timetable.stops[i].time,
  }));
  const nextPassages = initialPassages.map((row, i) => ({
    ...row, id: uuidv7(), trip_version_id: next.id,
    planned_at: new Date(resolvePassageTime('2026-07-10', timetable.stops[i].time, 0).plannedAt).toISOString(),
  }));

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await insertFixtureRows(client, 'schedule_versions', [nextSchedule]);
    await insertFixtureRows(client, 'schedule_stop_times', nextTimes);
    await client.query('UPDATE trip_versions SET is_current = false WHERE id = $1', [previous.id]);
    await insertFixtureRows(client, 'trip_versions', [next]);
    await insertFixtureRows(client, 'trip_stop_times', nextPassages);
    await client.query('COMMIT');
  } finally {
    try {
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
  }

  assert.equal(previous.trip_id, '01900000-0000-7000-8001-202607100100');
  assert.equal(initialPassages[0].planned_at, '2026-07-10T04:05:00.000Z');
  assert.equal(nextPassages[0].planned_at, '2026-07-10T04:20:00.000Z');
  await compareRows(pool, 'trips', fixture.trips);
  await compareRows(pool, 'trip_versions', [...fixture.trip_versions.map((row) =>
    row.id === previous.id ? { ...row, is_current: false } : row), next]);
  await compareRows(pool, 'schedule_versions', [...fixture.schedule_versions, nextSchedule]);
  await compareRows(pool, 'schedule_stop_times', [...fixture.schedule_stop_times, ...nextTimes]);
  await compareRows(pool, 'trip_stop_times', [...fixture.trip_stop_times, ...nextPassages]);
});

storageTest('should install the complete operational network from the four originals (C, AC-15)', async ({ pool }) => {
  const expected = expectedNetwork(await readOriginals());
  await installNetworkSeed(pool, { sourceDirectory, now: () => firstInstall });
  await assertOperationalState(pool, expected);
  const midnight = await pool.query(`
    SELECT sv.source_trip_id, p.local_time::text, p.day_offset, s.name
    FROM schedule_versions sv JOIN schedule_stop_times p ON p.schedule_version_id = sv.id
    JOIN stops s ON s.id = p.stop_id
    WHERE (sv.source_trip_id = 's1-DU-0-567' AND s.name = 'Lobazes')
       OR (sv.source_trip_id = 's1-DU-0-595' AND (s.name = 'Serpins' OR p.position = 1))
    ORDER BY sv.source_trip_id, p.position`);
  assert.deepEqual(midnight.rows, [
    { source_trip_id: 's1-DU-0-567', local_time: '00:00:20', day_offset: 1, name: 'Lobazes' },
    { source_trip_id: 's1-DU-0-595', local_time: '00:25:00', day_offset: 1, name: 'Coimbra B' },
    { source_trip_id: 's1-DU-0-595', local_time: '01:29:28', day_offset: 1, name: 'Serpins' },
  ]);
});

const extendedTripId = 's1-DU-0-595';
const extendedStopIndex = 31;

async function withExtendedSourceTime(time: string, run: (directory: string) => Promise<void>) {
  const directory = await mkdtemp(join(tmpdir(), 'metro-net-source-'));
  try {
    for (const file of ['stops.json', 'trips-DU.json', 'trips-Sab.json', 'trips-Dom.json']) {
      await copyFile(join(sourceDirectory, file), join(directory, file));
    }

    const weekdayFile = join(directory, 'trips-DU.json');
    const trips = JSON.parse(await readFile(weekdayFile, 'utf8')) as SourceTrip[];
    const trip = trips.find(({ id }) => id === extendedTripId);
    assert.ok(trip, 'the source trip must exist');
    const stop = trip.stops[extendedStopIndex];
    assert.deepEqual(stop, { name: 'Serpins', time: '25:29:28' });
    stop.time = time;
    await writeFile(weekdayFile, JSON.stringify(trips), 'utf8');

    await run(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

for (const time of ['ab', '1:2:3', '07:60:00', '07:30:60']) {
  storageTest(`should reject malformed source time ${JSON.stringify(time)} before storing the network (AC-15)`, async ({ pool }) => {
    await withExtendedSourceTime(time, async (directory) => {
      await assert.rejects(installNetworkSeed(pool, { sourceDirectory: directory, now: () => firstInstall }), {
        message: `Invalid Metrobus source: ${extendedTripId}.stops[${extendedStopIndex}].time ${JSON.stringify(time)}`,
      });

      const state = await readNetworkState(pool);
      for (const [index, table] of tables.entries()) {
        assert.deepEqual(state[index], [], `${table} after rejecting ${time}`);
      }
    });
  });
}

storageTest('should persist the valid extended source time 26:29:28 (AC-15)', async ({ pool }) => {
  await withExtendedSourceTime('26:29:28', async (directory) => {
    await installNetworkSeed(pool, { sourceDirectory: directory, now: () => firstInstall });
    const { rows } = await pool.query(`
      SELECT p.local_time::text, p.day_offset
      FROM schedule_stop_times p
      JOIN schedule_versions sv ON sv.id = p.schedule_version_id
      WHERE sv.source_trip_id = $1 AND sv.version = 1 AND p.position = $2`,
      [extendedTripId, extendedStopIndex + 1]);
    assert.deepEqual(rows, [{ local_time: '02:29:28', day_offset: 1 }]);
  });
});

storageTest('should preserve both simultaneous S1 departures and their full paths (D, AC-15)', async ({ pool }) => {
  const expected = expectedNetwork(await readOriginals());
  await installNetworkSeed(pool, { sourceDirectory, now: () => firstInstall });
  for (const [id, suffix, length, origin, lastTime] of [
    ['s1-DU-1-636', 10034, 25, 'Corvo', '08:17:14'],
    ['s1-DU-1-851', 10059, 32, 'Serpins', '08:37:14'],
  ] as const) {
    const schedule = expected.schedule_versions.find((row) => row.source_trip_id === id);
    assert.ok(schedule);
    const { rows } = await pool.query(`
      SELECT sv.schedule_id, sv.direction, sv.day_variant, p.position, p.stop_id,
             p.local_time::text, p.day_offset, s.name
      FROM schedule_versions sv JOIN schedule_stop_times p ON p.schedule_version_id = sv.id
      JOIN stops s ON s.id = p.stop_id
      WHERE sv.source_trip_id = $1 ORDER BY p.position`, [id]);
    const expectedPassages = expected.schedule_stop_times.filter((p) => p.schedule_version_id === schedule.id);
    assert.deepEqual(rows.map(({ position, stop_id, local_time, day_offset }) =>
      ({ position, stop_id, local_time, day_offset })), expectedPassages.map(({ position, stop_id, local_time, day_offset }) =>
      ({ position, stop_id, local_time, day_offset })));
    assert.equal(rows.length, length);
    assert.deepEqual(rows[0], {
      schedule_id: fixedUuid(suffix), direction: 'S-P', day_variant: 'weekday', position: 1,
      stop_id: expectedPassages[0].stop_id, local_time: '07:30:00', day_offset: 0, name: origin,
    });
    assert.equal(rows.at(-1)?.name, 'Coimbra B');
    assert.equal(rows.at(-1)?.local_time, lastTime);
  }
});

storageTest('should preserve the independent D0/D1 reference fixture (E, AC-15)', async ({ pool }) => {
  const fixture = await prepareReferenceFixture(pool);
  for (const table of tables) await compareRows(pool, table, fixture[table]);
  const sizes = await pool.query(`
    SELECT t.service_date::text AS service_date, count(DISTINCT t.id)::int AS trips, count(p.id)::int AS passages
    FROM trips t JOIN trip_versions v ON v.trip_id = t.id
    JOIN trip_stop_times p ON p.trip_version_id = v.id GROUP BY t.service_date ORDER BY t.service_date`);
  assert.deepEqual(sizes.rows, serviceDates.map((date) => ({ service_date: date, trips: 6, passages: 74 })));
  assert.equal(fixture.trip_versions.length, 12);
  const { rows } = await pool.query<{ id: string; planned_at: Date }>(
    'SELECT id, planned_at FROM trip_stop_times WHERE id = ANY($1) ORDER BY id',
    [['01900000-0000-7000-8003-202607100101', '01900000-0000-7000-8003-202607110701']],
  );
  assert.deepEqual(rows.map(({ planned_at }) => planned_at.toISOString()),
    ['2026-07-10T04:05:00.000Z', '2026-07-11T05:05:00.000Z']);
});

storageTest('should preserve compatible state without attempting writes (F, AC-15)', async ({ pool }) => {
  const expected = expectedNetwork(await readOriginals());
  await installNetworkSeed(pool, { sourceDirectory, now: () => firstInstall });
  await assertOperationalState(pool, expected);
  await pool.query('UPDATE lines SET name = $1 WHERE id = $2', ['U1 renamed for the test', fixedUuid(101)]);
  await pool.query('UPDATE stops SET name = $1 WHERE id = $2', ['Coimbra B renamed for the test', fixedUuid(473)]);
  assert.equal((await pool.query('DELETE FROM line_stops WHERE id = $1', [fixedUuid(6101)])).rowCount, 1);
  const laterRevision = {
    ...expected.schedule_versions[0], id: uuidv7(), version: 2,
    effective_from: '2026-07-14', published_at: laterInstall.toISOString(),
  };
  await insertFixtureRows(pool, 'schedule_versions', [laterRevision]);
  await insertFixtureRows(pool, 'schedule_stop_times', expected.schedule_stop_times
    .filter((row) => row.schedule_version_id === expected.schedule_versions[0].id)
    .map((row) => ({ ...row, id: uuidv7(), schedule_version_id: laterRevision.id })));

  const before = await readNetworkState(pool);
  await pool.query(`
    CREATE SEQUENCE net_test_write_attempted;
    CREATE FUNCTION reject_net_test_write() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      PERFORM nextval('net_test_write_attempted');
      RAISE EXCEPTION 'NET test forbids % on %', TG_OP, TG_TABLE_NAME;
    END
    $$`);
  for (const table of tables) {
    await pool.query(`CREATE TRIGGER reject_net_test_write BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE
      ON ${table} FOR EACH STATEMENT EXECUTE FUNCTION reject_net_test_write()`);
  }
  await assert.rejects(pool.query('INSERT INTO lines SELECT * FROM lines LIMIT 1 ON CONFLICT DO NOTHING'),
    /NET test forbids INSERT on lines/);
  assert.equal((await pool.query('SELECT is_called FROM net_test_write_attempted')).rows[0].is_called, true);
  await pool.query("SELECT setval('net_test_write_attempted', 1, false)");
  await installNetworkSeed(pool, { sourceDirectory, now: () => laterInstall });
  assert.equal((await pool.query('SELECT is_called FROM net_test_write_attempted')).rows[0].is_called, false);
  assert.deepEqual(await readNetworkState(pool), before);
});

storageTest('should reject incompatible stable identities and immutable initial times (G, AC-15)', async (db) => {
  const { pool, url } = db;
  const expected = expectedNetwork(await readOriginals());
  const conflicting = { ...expected.lines[0], id: uuidv7() };
  await insertFixtureRows(pool, 'lines', [conflicting]);
  const incompatibleIdentity = await readNetworkState(pool);
  await assert.rejects(installNetworkSeed(pool, { sourceDirectory, now: () => firstInstall }));
  assert.deepEqual(await readNetworkState(pool), incompatibleIdentity);
  await pool.query('DELETE FROM lines WHERE id = $1', [conflicting.id]);
  await installNetworkSeed(pool, { sourceDirectory, now: () => firstInstall });
  await assertOperationalState(pool, expected);

  const other = await createTestDatabase(url, 'network_storage_incompatible');
  try {
    await installNetworkSeed(other.pool, { sourceDirectory, now: () => firstInstall });
    await assertOperationalState(other.pool, expected);
    const original = expected.schedule_stop_times[0];
    assert.equal((await other.pool.query('UPDATE schedule_stop_times SET local_time = $1 WHERE id = $2',
      ['05:05:01', original.id])).rowCount, 1);
    const incompatibleTime = await readNetworkState(other.pool);
    await assert.rejects(installNetworkSeed(other.pool, { sourceDirectory, now: () => laterInstall }));
    assert.deepEqual(await readNetworkState(other.pool), incompatibleTime);
    await other.pool.query('UPDATE schedule_stop_times SET local_time = $1 WHERE id = $2', [original.local_time, original.id]);
    await installNetworkSeed(other.pool, { sourceDirectory, now: () => laterInstall });
    await assertOperationalState(other.pool, expected);
  } finally {
    await other.drop();
  }
});

storageTest('should roll back writes already reached when installation fails (G, AC-15)', async ({ pool }) => {
  await pool.query(`
    CREATE SEQUENCE net_test_insert_reached;
    CREATE FUNCTION fail_net_test_after_insert() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      PERFORM nextval('net_test_insert_reached');
      RAISE EXCEPTION 'NET_TEST_ABORT_AFTER_WRITE';
    END
    $$;
    CREATE TRIGGER fail_net_test_after_insert AFTER INSERT ON schedule_stop_times
      FOR EACH ROW EXECUTE FUNCTION fail_net_test_after_insert();
  `);
  const observer = await pool.connect();
  try {
    const before = await readNetworkState(observer);
    assert.ok(before.every((rows) => rows.length === 0));
    assert.equal((await observer.query('SELECT is_called FROM net_test_insert_reached')).rows[0].is_called, false);
    await assert.rejects(installNetworkSeed(pool, { sourceDirectory, now: () => firstInstall }),
      /NET_TEST_ABORT_AFTER_WRITE/);
    const proof = await observer.query('SELECT last_value::int, is_called FROM net_test_insert_reached');
    assert.deepEqual(proof.rows, [{ last_value: 1, is_called: true }]);
    assert.deepEqual(await readNetworkState(observer), before);
  } finally {
    observer.release();
  }
});

async function waitForBlock(observer: pg.PoolClient, waiter: number, blocker: number) {
  const deadline = performance.now() + 4_000;
  do {
    const result = await observer.query<{ blocked: boolean }>(`
      WITH RECURSIVE blockers(pid) AS (
        SELECT unnest(pg_blocking_pids($1))
        UNION SELECT unnest(pg_blocking_pids(pid)) FROM blockers
      ) SELECT EXISTS (SELECT 1 FROM blockers WHERE pid = $2) AS blocked`, [waiter, blocker]);
    if (result.rows[0].blocked) return;
    await setImmediate();
  } while (performance.now() < deadline);
  assert.fail(`Session ${waiter} did not wait for session ${blocker} before the diagnostic timeout`);
}

storageTest('should leave one complete network after two concurrent installations (H, AC-15)', async ({ pool, url }) => {
  const expected = expectedNetwork(await readOriginals());
  const gate = 12_061_926;
  await pool.query(`
    CREATE FUNCTION pause_net_test_after_insert() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      PERFORM pg_advisory_xact_lock(${gate});
      RETURN NULL;
    END
    $$;
    CREATE TRIGGER pause_net_test_after_insert AFTER INSERT ON lines
      FOR EACH STATEMENT EXECUTE FUNCTION pause_net_test_after_insert();
  `);
  const observer = await pool.connect();
  const workers = [0, 1].map(() => new pg.Pool({
    connectionString: url, max: 1, idleTimeoutMillis: 0,
    connectionTimeoutMillis: 2_000, statement_timeout: 15_000, query_timeout: 16_000,
  }));
  const attempts: Promise<unknown>[] = [];
  let locked = false;
  try {
    const pids = await Promise.all(workers.map(async (worker) =>
      (await worker.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0].pid));
    const observerPid = (await observer.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0].pid;
    assert.equal(new Set([...pids, observerPid]).size, 3);
    await observer.query('SELECT pg_advisory_lock($1)', [gate]);
    locked = true;
    const start = (worker: pg.Pool, now: Date) => {
      const attempt = installNetworkSeed(worker, { sourceDirectory, now: () => now });
      attempts.push(attempt);
      void attempt.catch(() => undefined);
    };
    start(workers[0], firstInstall);
    await waitForBlock(observer, pids[0], observerPid);
    start(workers[1], laterInstall);
    await waitForBlock(observer, pids[1], pids[0]);
    assert.ok((await readNetworkState(observer)).every((rows) => rows.length === 0));
    await observer.query('SELECT pg_advisory_unlock($1)', [gate]);
    locked = false;
    await Promise.all(attempts);
    await assertOperationalState(pool, expected);
  } finally {
    try {
      if (locked) await observer.query('SELECT pg_advisory_unlock($1)', [gate]);
    } finally {
      // Destroy the lock-owning session if releasing the test advisory lock failed.
      observer.release(locked);
      await Promise.allSettled(attempts);
      await Promise.all(workers.map((worker) => worker.end()));
    }
  }
});

storageTest('should retain referenced historical rows without cascading (I, AC-20 local)', async ({ pool }) => {
  const fixture = await prepareReferenceFixture(pool);
  const before = await readNetworkState(pool);
  const parents = [
    ['lines', fixture.lines[0].id], ['stops', fixture.schedule_stop_times[0].stop_id],
    ['schedule_versions', fixture.schedule_versions[0].id], ['trips', fixture.trips[0].id],
    ['trip_versions', fixture.trip_versions[0].id],
  ] as const;
  for (const [table, id] of parents) {
    await expectSqlState(pool.query(`DELETE FROM ${table} WHERE id = $1`, [id]), '23503');
    await expectSqlState(pool.query(`UPDATE ${table} SET id = $1 WHERE id = $2`, [uuidv7(), id]), '23503');
  }
  assert.deepEqual(await readNetworkState(pool), before);
});
