import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import { setImmediate } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import pg from 'pg';
import { createTestDatabase, type TestDatabase } from '../support/database.js';

const enabled = process.env.NET_MATERIALIZATION_RED === '1';
const options = { skip: enabled ? false : 'NET materialization Red requires NET_MATERIALIZATION_RED=1 and NET-07' } as const;
const fixedUuid = (suffix: number) => `01900000-0000-7000-8000-${String(suffix).padStart(12, '0')}`;
const uuidV7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const concreteTables = ['trips', 'trip_versions', 'trip_stop_times'] as const;
const decemberClock = '2026-12-09T00:30:00Z';

type Passage = { position: number; stopId: string; plannedAt: string; passageLocalDate: string };
type Plan = {
  id: string | null;
  tripId: string | null;
  materialized: boolean;
  scheduleId: string;
  serviceDate: string;
  lineId: string;
  departureAt: string;
  stopTimes: Passage[];
};

interface Materialization {
  resolvePlan(scheduleId: string, serviceDate: string): Promise<Plan | null>;
  readPersistedPlan(tripId: string): Promise<Plan | null>;
  requireConcreteOccurrence(scheduleId: string, serviceDate: string): Promise<string>;
}

type CreateMaterialization = (dependencies: { pool: pg.Pool; now: () => Date }) => Materialization;
type SeedInstaller = (pool: pg.Pool, options: { sourceDirectory: string; now: () => Date }) => Promise<unknown>;

const weekdayHours = '05:05:00 05:06:18 05:07:25 05:08:38 05:09:47 05:11:04 05:12:28 05:14:01 05:15:04 05:16:25 05:17:29 05:19:13 05:20:24 05:21:37 05:22:53'.split(' ');
const weekendHours = '06:05:00 06:06:18 06:07:25 06:08:38 06:09:47 06:11:04 06:12:28 06:14:01 06:15:04 06:16:25 06:17:29 06:19:13 06:20:24 06:21:37 06:22:53'.split(' ');
const laterHours = '05:20:00 05:21:18 05:22:25 05:23:38 05:24:47 05:26:04 05:27:28 05:29:01 05:30:04 05:31:25 05:32:29 05:34:13 05:35:24 05:36:37 05:37:53'.split(' ');
const u1Stops = [
  [273, 'cbr_mm031', 'Coimbra B'],
  [272, 'cbr_mm030', 'Casa do Sal'],
  [271, 'cbr_mm029', 'Açude'],
  [270, 'cbr_mm028', 'Arnado'],
  [269, 'cbr_mm027', 'Aeminium'],
  [233, 'cbr_mm026', 'Portagem'],
  [234, 'cbr_mm025', 'Parque'],
  [235, 'cbr_mm024', 'Colégios'],
  [236, 'cbr_mm023', 'Arregaça'],
  [237, 'cbr_mm022', 'Norton de Matos'],
  [238, 'cbr_mm021', 'São José'],
  [239, 'cbr_mm020', 'Solum'],
  [240, 'cbr_mm019', 'Fernando Namora'],
  [241, 'cbr_mm018', 'Casa Branca'],
  [242, 'cbr_mm017', 'Vale das Flores'],
] as const;
const winterSchedules = [
  { n: 1, sourceId: 'u1-DU-0-854', variant: 'weekday', hours: weekdayHours },
  { n: 7, sourceId: 'u1-Sab-0-512', variant: 'saturday', hours: weekendHours },
  { n: 13, sourceId: 'u1-Dom-0-124', variant: 'sunday', hours: weekendHours },
] as const;

type ExpectedPlan = {
  scheduleId: string;
  scheduleVersionId: string;
  lineId: string;
  serviceDate: string;
  passages: Passage[];
};

function winterPlan(n: number, serviceDate: string, hours: string[]): ExpectedPlan {
  return {
    scheduleId: fixedUuid(400 + n),
    scheduleVersionId: fixedUuid(500 + n),
    lineId: fixedUuid(101),
    serviceDate,
    passages: u1Stops.map(([number], index) => ({
      position: index + 1,
      stopId: fixedUuid(200 + number),
      plannedAt: `${serviceDate}T${hours[index]}Z`,
      passageLocalDate: serviceDate,
    })),
  };
}
const lower = winterPlan(1, '2026-12-08', weekdayHours);
const upper = winterPlan(1, '2027-01-08', weekdayHours);
const sunday = winterPlan(13, '2026-12-13', weekendHours);
const predicted = [
  winterPlan(1, '2026-12-07', weekdayHours),
  winterPlan(7, '2027-01-09', weekendHours),
];

const s1Stops = [
  473, 472, 471, 470, 469, 433, 434, 435, 436, 437, 438, 439, 440, 441, 442, 444,
  445, 446, 447, 448, 449, 450, 451, 452, 453, 454, 455, 456, 457, 458, 459, 460,
];

// Golden UTC values from the approved Metrobus schedules, independently of the NET calendar.
const julySchedules = [
  {
    schedule: 10001, revision: 20001, date: '2026-07-10', civilDate: '2026-07-10', nextCivilFrom: 23,
    utc: '10T22:20:00 10T22:21:18 10T22:22:25 10T22:23:38 10T22:24:47 10T22:26:04 10T22:27:28 10T22:29:01 10T22:30:04 10T22:31:25 10T22:32:29 10T22:34:13 10T22:35:24 10T22:36:37 10T22:38:13 10T22:40:44 10T22:43:28 10T22:45:11 10T22:47:09 10T22:49:32 10T22:53:34 10T22:57:00 10T23:00:20 10T23:04:38 10T23:06:50 10T23:09:52 10T23:13:54 10T23:16:42 10T23:18:12',
  },
  {
    schedule: 10002, revision: 20002, date: '2026-07-10', civilDate: '2026-07-11', nextCivilFrom: 1,
    utc: '10T23:25:00 10T23:26:18 10T23:27:25 10T23:28:38 10T23:29:47 10T23:31:04 10T23:32:28 10T23:34:01 10T23:35:04 10T23:36:25 10T23:37:29 10T23:39:13 10T23:40:24 10T23:41:37 10T23:43:13 10T23:45:44 10T23:47:12 10T23:48:55 10T23:50:53 10T23:53:16 10T23:57:18 11T00:00:44 11T00:03:20 11T00:07:38 11T00:09:50 11T00:12:52 11T00:16:54 11T00:19:42 11T00:21:42 11T00:23:32 11T00:28:34 11T00:29:28',
  },
  {
    schedule: 10091, revision: 20091, date: '2026-07-11', civilDate: '2026-07-11', nextCivilFrom: 1,
    utc: '11T04:50:00 11T04:51:18 11T04:52:25 11T04:53:38 11T04:54:47 11T04:56:04 11T04:57:28 11T04:59:01 11T05:00:04 11T05:01:25 11T05:02:29 11T05:04:13 11T05:05:24 11T05:06:37 11T05:08:13 11T05:10:44 11T05:12:16 11T05:13:59 11T05:15:57 11T05:18:20 11T05:22:22 11T05:25:48 11T05:28:24 11T05:32:42 11T05:34:54 11T05:37:56 11T05:42:24 11T05:45:12 11T05:47:12 11T05:49:02 11T05:54:04 11T05:54:58',
  },
];
const [overnight, extendedDeparture, saturdayJuly] = julySchedules.map((reference): ExpectedPlan => ({
  scheduleId: fixedUuid(reference.schedule),
  scheduleVersionId: fixedUuid(reference.revision),
  lineId: fixedUuid(104),
  serviceDate: reference.date,
  passages: reference.utc.split(' ').map((instant, index) => ({
    position: index + 1,
    stopId: fixedUuid(s1Stops[index]),
    plannedAt: `2026-07-${instant}Z`,
    passageLocalDate: index + 1 < reference.nextCivilFrom ? reference.civilDate : '2026-07-11',
  })),
}));

async function loadProductionModule<T>(name: string): Promise<Partial<T>> {
  const url = new URL(`../../src/modules/network/${name}.ts`, import.meta.url);
  const exists = await access(url).then(() => true, (error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error;
    return false;
  });
  assert.equal(exists, true, `expected the NET ${name} module after preparing the fixture`);
  return await import(url.href) as Partial<T>;
}

async function materializationFactory(): Promise<CreateMaterialization> {
  const { createNetworkMaterialization } = await loadProductionModule<{
    createNetworkMaterialization: CreateMaterialization;
  }>('network-materialization');
  assert.ok(typeof createNetworkMaterialization === 'function', 'NET materialization factory must be available');
  return (dependencies) => {
    const service = createNetworkMaterialization(dependencies);
    for (const operation of ['resolvePlan', 'readPersistedPlan', 'requireConcreteOccurrence'] as const) {
      assert.equal(typeof service[operation], 'function', `NET materialization must expose ${operation}`);
    }
    return service;
  };
}

async function insertU1Catalogue(pool: pg.Pool) {
  await pool.query("INSERT INTO lines (id, source_code, name, line_type) VALUES ($1, 'U1', 'U1', 'urban')",
    [fixedUuid(101)]);
  await pool.query(`
    INSERT INTO stops (id, source_stop_id, source_code, name)
    SELECT id, source_stop_id, code, name FROM jsonb_to_recordset($1::jsonb)
      AS fixture(id uuid, source_stop_id text, code text, name text)`,
    [JSON.stringify(u1Stops.map(([number, code, name]) => ({
      id: fixedUuid(200 + number), source_stop_id: String(number), code, name,
    })))]);
  await pool.query(`
    INSERT INTO line_stops (id, line_id, stop_id, direction, pattern_no, position)
    SELECT entry.id, $1, entry.stop_id, 'P-S', 1, entry.position
    FROM unnest($2::uuid[], $3::uuid[]) WITH ORDINALITY AS entry(id, stop_id, position)`,
    [fixedUuid(101), u1Stops.map((_, index) => fixedUuid(6101 + index)),
      u1Stops.map(([number]) => fixedUuid(200 + number))]);
}

async function insertSchedule(pool: pg.Pool, fixture: {
  n: number; sourceId: string | null; variant: string; hours: string[];
  version?: number; effectiveFrom?: string; publishedAt?: string;
}) {
  const {
    n, sourceId, variant, hours, version = 1, effectiveFrom = '2026-12-06',
    publishedAt = '2026-12-06T00:00:00Z',
  } = fixture;
  const versionId = version === 1 ? fixedUuid(500 + n) : fixedUuid(601);
  await pool.query(`
    INSERT INTO schedule_versions
      (id, schedule_id, line_id, source_trip_id, direction, final_destination, version, day_variant,
       time_zone, effective_from, published_at)
    VALUES ($1, $2, $3, $4, 'P-S', $5, $6, $7, 'Europe/Lisbon', $8, $9)`,
    [versionId, fixedUuid(400 + n), fixedUuid(101), sourceId, u1Stops[hours.length - 1][2],
      version, variant, effectiveFrom, publishedAt]);

  await pool.query(`
    INSERT INTO schedule_stop_times (id, schedule_version_id, stop_id, position, local_time)
    SELECT entry.id, $1, entry.stop_id, entry.position, entry.local_time
    FROM unnest($2::uuid[], $3::uuid[], $4::time[]) WITH ORDINALITY AS entry(id, stop_id, local_time, position)`,
    [versionId, hours.map((_, index) => fixedUuid((version === 1 ? 70000 : 80000) + 100 * n + index + 1)),
      u1Stops.slice(0, hours.length).map(([number]) => fixedUuid(200 + number)), hours]);
}

async function prepareWinter(pool: pg.Pool) {
  await insertU1Catalogue(pool);
  for (const schedule of winterSchedules) await insertSchedule(pool, schedule);
  const { rows } = await pool.query(`
    SELECT count(DISTINCT sv.id)::int AS versions, count(sst.id)::int AS passages
    FROM schedule_versions sv JOIN schedule_stop_times sst ON sst.schedule_version_id = sv.id`);
  assert.deepEqual(rows, [{ versions: 3, passages: 45 }], 'winter fixture precondition');
}

async function prepareJuly(pool: pg.Pool) {
  const { installNetworkSeed } = await loadProductionModule<{ installNetworkSeed: SeedInstaller }>('network-seed');
  assert.ok(installNetworkSeed, 'NET-07 seed installer is required');
  await installNetworkSeed(pool, {
    sourceDirectory: fileURLToPath(new URL('../../seed/metrobus/', import.meta.url)),
    now: () => new Date('2026-07-10T12:00:00Z'),
  });
  const { rows } = await pool.query(`
    SELECT source_trip_id, schedule_id, id AS version_id, day_variant, effective_from::text
    FROM schedule_versions
    WHERE source_trip_id IN ('s1-DU-0-567', 's1-DU-0-595', 's1-Sab-0-537')
    ORDER BY source_trip_id`);
  assert.deepEqual(rows, [
    { source_trip_id: 's1-DU-0-567', schedule_id: overnight.scheduleId, version_id: overnight.scheduleVersionId, day_variant: 'weekday', effective_from: '2026-07-09' },
    { source_trip_id: 's1-DU-0-595', schedule_id: extendedDeparture.scheduleId, version_id: extendedDeparture.scheduleVersionId, day_variant: 'weekday', effective_from: '2026-07-09' },
    { source_trip_id: 's1-Sab-0-537', schedule_id: saturdayJuly.scheduleId, version_id: saturdayJuly.scheduleVersionId, day_variant: 'saturday', effective_from: '2026-07-09' },
  ], 'July fixture precondition');
}

async function counts(pool: pg.Pool | pg.PoolClient) {
  const { rows } = await pool.query(`
    SELECT (SELECT count(*)::int FROM trips) AS trips,
           (SELECT count(*)::int FROM trip_versions) AS revisions,
           (SELECT count(*)::int FROM trip_stop_times) AS passages`);
  return rows[0] as { trips: number; revisions: number; passages: number };
}

const empty = { trips: 0, revisions: 0, passages: 0 };

function materializationTest(
  name: string,
  work: (db: TestDatabase, create: CreateMaterialization) => Promise<void>,
  fixture: (pool: pg.Pool) => Promise<void> = prepareWinter,
  testOptions: { skip: string | false } = options,
) {
  test(name, { ...testOptions, timeout: 45_000 }, async () => {
    const url = process.env.TEST_DATABASE_URL;
    if (!url) throw new Error('NET materialization Red requires TEST_DATABASE_URL for disposable PostgreSQL');
    const db = await createTestDatabase(url, 'network_materialization');
    try {
      const { rows } = await db.pool.query<{ present: boolean }>(`
        SELECT count(*) = 8 AS present FROM information_schema.tables
        WHERE table_schema = $1 AND table_type = 'BASE TABLE'
          AND table_name IN ('lines','stops','line_stops','schedule_versions','schedule_stop_times',
                            'trips','trip_versions','trip_stop_times')`, [db.schema]);
      if (!rows[0].present) throw new Error('NET-07 migrations are required before NET materialization Red');
      await fixture(db.pool);
      assert.deepEqual(await counts(db.pool), empty, 'fixture begins without concrete occurrences');
      await work(db, await materializationFactory());
    } finally {
      await db.drop();
    }
  });
}

function assertPlan(plan: Plan | null, expected: ExpectedPlan): asserts plan is Plan {
  assert.ok(plan, 'expected a complete applicable plan');
  assert.equal(plan.scheduleId, expected.scheduleId);
  assert.equal(plan.serviceDate, expected.serviceDate);
  assert.equal(plan.lineId, expected.lineId);
  assert.equal(plan.departureAt, expected.passages[0].plannedAt);
  assert.deepEqual(plan.stopTimes.map(({ position, stopId, plannedAt, passageLocalDate }) =>
    ({ position, stopId, plannedAt, passageLocalDate })), expected.passages);
}

function assertPrediction(plan: Plan | null, expected: ExpectedPlan) {
  assertPlan(plan, expected);
  assert.equal(plan.materialized, false);
  assert.equal(plan.id, null);
  assert.equal(plan.tripId, null);
}

async function assertPersisted(pool: pg.Pool | pg.PoolClient, tripId: string, expected: ExpectedPlan) {
  assert.match(tripId, uuidV7);
  assert.notEqual(tripId, expected.scheduleId);
  const trips = await pool.query(`
    SELECT id, schedule_id, line_id, service_date::text FROM trips WHERE schedule_id = $1 AND service_date = $2`,
    [expected.scheduleId, expected.serviceDate]);
  assert.deepEqual(trips.rows, [{
    id: tripId, schedule_id: expected.scheduleId, line_id: expected.lineId, service_date: expected.serviceDate,
  }]);
  const revisions = await pool.query<{ id: string; schedule_version_id: string; version: number; is_current: boolean }>(`
    SELECT id, schedule_version_id, version, is_current FROM trip_versions WHERE trip_id = $1`, [tripId]);
  assert.equal(revisions.rows.length, 1);
  const [revision] = revisions.rows;
  assert.equal(revision.schedule_version_id, expected.scheduleVersionId);
  assert.equal(revision.version, 1);
  assert.equal(revision.is_current, true);
  const passages = await pool.query<{ position: number; stop_id: string; planned_at: Date }>(
    'SELECT position, stop_id, planned_at FROM trip_stop_times WHERE trip_version_id = $1 ORDER BY position', [revision.id]);
  assert.deepEqual(passages.rows.map(({ position, stop_id, planned_at }) => ({
    position, stopId: stop_id, plannedAt: planned_at.toISOString().replace('.000Z', 'Z'),
  })), expected.passages.map(({ position, stopId, plannedAt }) => ({ position, stopId, plannedAt })));
}

async function assertConcrete(pool: pg.Pool, plan: Plan | null, expected: ExpectedPlan): Promise<string> {
  assertPlan(plan, expected);
  assert.equal(plan.materialized, true);
  assert.ok(plan.tripId);
  assert.equal(plan.id, plan.tripId);
  await assertPersisted(pool, plan.tripId, expected);
  return plan.tripId;
}

async function guardAgainstWrites(pool: pg.Pool) {
  await pool.query(`
    CREATE SEQUENCE materialization_write_attempt;
    CREATE FUNCTION reject_materialization_write() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      PERFORM nextval('materialization_write_attempt');
      RAISE EXCEPTION 'NET test forbids % on %', TG_OP, TG_TABLE_NAME;
    END
    $$`);
  for (const table of concreteTables) {
    await pool.query(`CREATE TRIGGER reject_materialization_write
      BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON ${table}
      FOR EACH STATEMENT EXECUTE FUNCTION reject_materialization_write()`);
  }
  // The sequence also detects an attempt if its transaction is rolled back or its exception is caught.
  return async () => {
    const { rows } = await pool.query('SELECT is_called FROM materialization_write_attempt');
    assert.deepEqual(rows, [{ is_called: false }]);
  };
}

function withClock(create: CreateMaterialization, pool: pg.Pool, initial = decemberClock) {
  let instant = initial;
  return { service: create({ pool, now: () => new Date(instant) }), setClock: (next: string) => { instant = next; } };
}

async function resolve(service: Materialization, expected: ExpectedPlan) {
  return service.resolvePlan(expected.scheduleId, expected.serviceDate);
}

materializationTest('A: should materialize at both inclusive window limits (AC-16)', async ({ pool }, create) => {
  const { service } = withClock(create, pool);
  const firstTrip = await assertConcrete(pool, await resolve(service, lower), lower);
  const lastTrip = await assertConcrete(pool, await resolve(service, upper), upper);
  assert.notEqual(firstTrip, lastTrip);
  assert.deepEqual(await counts(pool), { trips: 2, revisions: 2, passages: 30 });
});

materializationTest('A: should materialize the applicable Sunday plan outside D0/D1 (AC-16)', async ({ pool }, create) => {
  const { service } = withClock(create, pool);
  await assertConcrete(pool, await resolve(service, sunday), sunday);
  assert.deepEqual(await counts(pool), { trips: 1, revisions: 1, passages: 15 });
});

materializationTest('B: should return the same concrete identity on repeated resolution (AC-16)', async ({ pool }, create) => {
  const { service } = withClock(create, pool);
  const firstTrip = await assertConcrete(pool, await resolve(service, lower), lower);
  const state = await readConcreteState(pool);
  const assertNoWrites = await guardAgainstWrites(pool);
  const secondTrip = await assertConcrete(pool, await resolve(service, lower), lower);
  assert.equal(firstTrip, secondTrip);
  await assertNoWrites();
  assert.deepEqual(await readConcreteState(pool), state);
});

async function readConcreteState(pool: pg.Pool | pg.PoolClient) {
  const state: unknown[][] = [];
  for (const table of concreteTables) {
    const { rows } = await pool.query(`SELECT to_jsonb(t) AS row FROM ${table} t ORDER BY t.id`);
    state.push(rows);
  }
  return state;
}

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

materializationTest('B: should resolve a concurrent pair once in two independent sessions (AC-16)', async ({ pool, url }, create) => {
  const gate = 12_171_926;
  await pool.query(`
    CREATE FUNCTION pause_materialization_insert() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      PERFORM pg_advisory_xact_lock(${gate});
      RETURN NEW;
    END
    $$;
    CREATE TRIGGER pause_materialization_insert AFTER INSERT ON trips
      FOR EACH ROW EXECUTE FUNCTION pause_materialization_insert()`);
  const observer = await pool.connect();
  const workers = [0, 1].map(() => new pg.Pool({
    connectionString: url, max: 1, idleTimeoutMillis: 0,
    connectionTimeoutMillis: 2_000, statement_timeout: 15_000, query_timeout: 16_000,
  }));
  const attempts: Promise<Plan | null>[] = [];
  let locked = false;
  try {
    const pids = await Promise.all(workers.map(async (worker) =>
      (await worker.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0].pid));
    const { rows: [{ pid: observerPid }] } = await observer.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');
    assert.equal(new Set([...pids, observerPid]).size, 3);

    await observer.query('SELECT pg_advisory_lock($1)', [gate]);
    locked = true;
    const start = (worker: pg.Pool) => {
      const attempt = resolve(withClock(create, worker).service, upper);
      attempts.push(attempt);
      void attempt.catch(() => undefined);
    };
    start(workers[0]);
    await waitForBlock(observer, pids[0], observerPid);
    start(workers[1]);
    await waitForBlock(observer, pids[1], pids[0]);
    assert.deepEqual(await counts(observer), empty, 'uncommitted insert is not visible');
    await observer.query('SELECT pg_advisory_unlock($1)', [gate]);
    locked = false;

    const [first, second] = await Promise.all(attempts);
    const firstTrip = await assertConcrete(pool, first, upper);
    const secondTrip = await assertConcrete(pool, second, upper);
    assert.equal(firstTrip, secondTrip);
    assert.deepEqual(await counts(pool), { trips: 1, revisions: 1, passages: 15 });
  } finally {
    try {
      if (locked) await observer.query('SELECT pg_advisory_unlock($1)', [gate]);
    } finally {
      observer.release(locked);
      await Promise.allSettled(attempts);
      await Promise.all(workers.map((worker) => worker.end()));
    }
  }
});

materializationTest('C: should roll back after a passage insert and allow a fresh attempt (AC-16)', async ({ pool }, create) => {
  await pool.query(`
    CREATE SEQUENCE materialization_passage_inserted;
    CREATE FUNCTION fail_materialization_after_passage() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      PERFORM nextval('materialization_passage_inserted');
      RAISE EXCEPTION 'NET_TEST_MATERIALIZATION_ABORT_AFTER_PASSAGE';
    END
    $$;
    CREATE TRIGGER fail_materialization_after_passage AFTER INSERT ON trip_stop_times
      FOR EACH ROW EXECUTE FUNCTION fail_materialization_after_passage()`);

  const observer = await pool.connect();
  try {
    const before = await readConcreteState(observer);
    assert.deepEqual(before, [[], [], []]);
    const proof = () => observer.query('SELECT last_value::int, is_called FROM materialization_passage_inserted');
    assert.deepEqual((await proof()).rows, [{ last_value: 1, is_called: false }]);
    const { service } = withClock(create, pool);
    await assert.rejects(resolve(service, lower), /NET_TEST_MATERIALIZATION_ABORT_AFTER_PASSAGE/);
    assert.deepEqual((await proof()).rows, [{ last_value: 1, is_called: true }]);
    assert.deepEqual(await readConcreteState(observer), before);

    await pool.query('DROP TRIGGER fail_materialization_after_passage ON trip_stop_times');
    await assertConcrete(pool, await resolve(service, lower), lower);
    assert.deepEqual(await counts(observer), { trips: 1, revisions: 1, passages: 15 });
  } finally {
    observer.release();
  }
});

materializationTest('D: should forecast the weekday and Saturday just outside the window without writes (AC-17)', async ({ pool }, create) => {
  const { service } = withClock(create, pool);
  const assertNoWrites = await guardAgainstWrites(pool);

  for (const expected of predicted) {
    assertPrediction(await resolve(service, expected), expected);
    await assertNoWrites();
    assert.deepEqual(await counts(pool), empty);
  }
});

materializationTest('D: should distinguish a known schedule before its validity from a forecast (AC-17)', async ({ pool }, create) => {
  const { service } = withClock(create, pool);
  const assertNoWrites = await guardAgainstWrites(pool);
  assert.equal(await service.resolvePlan(lower.scheduleId, '2026-12-04'), null);
  await assertNoWrites();
  assert.deepEqual(await counts(pool), empty);
});

materializationTest('E: should keep the exact historical plan by both identities outside the window (AC-17)', async ({ pool }, create) => {
  const { service, setClock } = withClock(create, pool);
  const tripId = await assertConcrete(pool, await resolve(service, upper), upper);
  const original = await readConcreteState(pool);

  // Fixture for read precedence only. The STF publication workflow is outside this test.
  await insertSchedule(pool, {
    ...winterSchedules[0], hours: laterHours, version: 2, effectiveFrom: '2027-01-08',
    publishedAt: '2026-12-10T00:00:00Z',
  });
  setClock('2027-01-10T00:30:00Z');
  const assertNoWrites = await guardAgainstWrites(pool);
  assert.equal(await assertConcrete(pool, await resolve(service, upper), upper), tripId);
  assert.equal(await assertConcrete(pool, await service.readPersistedPlan(tripId), upper), tripId);
  await assertNoWrites();
  assert.deepEqual(await readConcreteState(pool), original);
});

materializationTest('F: should materialize Friday service with Saturday civil passages (AC-18)', async ({ pool }, create) => {
  const { service } = withClock(create, pool, '2026-07-10T12:00:00Z');
  await assertConcrete(pool, await resolve(service, overnight), overnight);
  await assertConcrete(pool, await resolve(service, extendedDeparture), extendedDeparture);
  assert.deepEqual(await counts(pool), { trips: 2, revisions: 2, passages: 61 });
}, prepareJuly);

materializationTest('F: should resolve persisted, forecast and eligible pairs by service date without duplicates (AC-18)', async ({ pool }, create) => {
  const { service, setClock } = withClock(create, pool, '2026-07-10T12:00:00Z');
  const persisted = await assertConcrete(pool, await resolve(service, overnight), overnight);
  const original = await readConcreteState(pool);

  // Use one state for all three pairs. No stop-collection HTTP behavior is assumed here.
  setClock('2026-07-12T12:00:00Z');
  const assertNoWrites = await guardAgainstWrites(pool);
  assert.equal(await assertConcrete(pool, await resolve(service, overnight), overnight), persisted);
  assertPrediction(await resolve(service, extendedDeparture), extendedDeparture);
  await assertNoWrites();
  assert.deepEqual(await readConcreteState(pool), original);

  for (const table of concreteTables) {
    await pool.query(`ALTER TABLE ${table} DISABLE TRIGGER reject_materialization_write`);
  }
  const saturday = await assertConcrete(pool, await resolve(service, saturdayJuly), saturdayJuly);
  assert.notEqual(persisted, saturday);
  assert.deepEqual(await counts(pool), { trips: 2, revisions: 2, passages: 61 });

  for (const table of concreteTables) {
    await pool.query(`ALTER TABLE ${table} ENABLE TRIGGER reject_materialization_write`);
  }
  assertPrediction(await resolve(service, extendedDeparture), extendedDeparture);
  assert.equal(await assertConcrete(pool, await resolve(service, overnight), overnight), persisted);
  assert.equal(await assertConcrete(pool, await resolve(service, saturdayJuly), saturdayJuly), saturday);
  await assertNoWrites();
  assert.deepEqual(await counts(pool), { trips: 2, revisions: 2, passages: 61 });
}, prepareJuly);

materializationTest('G: should return a committed concrete UUID without a prior HTTP lookup (AC-22 local)', async ({ pool }, create) => {
  const { service } = withClock(create, pool);
  const observer = await pool.connect();
  try {
    assert.deepEqual(await counts(observer), empty);
    const tripId = await service.requireConcreteOccurrence(sunday.scheduleId, sunday.serviceDate);
    await assertPersisted(observer, tripId, sunday);
    assert.deepEqual(await counts(observer), { trips: 1, revisions: 1, passages: 15 });
  } finally {
    observer.release();
  }
});

materializationTest('G: should reject a required concrete UUID for an applicable Saturday outside the window (AC-17/22)', async ({ pool }, create) => {
  const { service } = withClock(create, pool);
  const saturday = predicted[1];
  const assertNoWrites = await guardAgainstWrites(pool);

  // First establish the qualifying plan, with schedule 407 and version 507 loaded by the fixture.
  assertPrediction(await resolve(service, saturday), saturday);
  await assert.rejects(service.requireConcreteOccurrence(saturday.scheduleId, saturday.serviceDate), {
    code: 'materialization-window-exceeded',
  });
  await assertNoWrites();
  assert.deepEqual(await counts(pool), empty);
});

materializationTest('H: should preserve positions when the March gap inverts UTC instants (OQ-11)', async ({ pool }, create) => {
  const { service } = withClock(create, pool, '2026-03-29T00:00:00Z');
  const expected: ExpectedPlan = {
    scheduleId: fixedUuid(499),
    scheduleVersionId: fixedUuid(599),
    lineId: fixedUuid(101),
    serviceDate: '2026-03-29',
    passages: [
      { position: 1, stopId: fixedUuid(473), plannedAt: '2026-03-29T01:50:00Z', passageLocalDate: '2026-03-29' },
      { position: 2, stopId: fixedUuid(472), plannedAt: '2026-03-29T01:10:00Z', passageLocalDate: '2026-03-29' },
    ],
  };
  const id = await assertConcrete(pool, await resolve(service, expected), expected);
  await assertConcrete(pool, await service.readPersistedPlan(id), expected);
  assert.deepEqual(await counts(pool), { trips: 1, revisions: 1, passages: 2 });
}, async (pool) => {
  await insertU1Catalogue(pool);
  await insertSchedule(pool, {
    n: 99, sourceId: null, variant: 'sunday', hours: ['01:50:00', '02:10:00'],
    effectiveFrom: '2026-03-28', publishedAt: '2026-03-28T00:00:00Z',
  });
}, { skip: 'OQ-11 requires formal team confirmation' });
