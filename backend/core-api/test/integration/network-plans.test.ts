import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { configureAuth } from '@metro/shared/auth';
import { configureProblem } from '@metro/shared/problem';
import type pg from 'pg';
import { createApp } from '../../src/app.js';
import { effectiveFor } from '../../src/modules/disruptions/disruptions.service.js';
import { getCivilDayBounds } from '../../src/modules/network/network-calendar.js';
import { createNetworkMaterialization } from '../../src/modules/network/network-materialization.js';
import { listStopPlanKeys } from '../../src/modules/network/network-plans.repository.js';
import { installNetworkSeed } from '../../src/modules/network/network-seed.js';
import { networkReader } from '../../src/modules/network/network.reader.js';
import { createTestDatabase } from '../support/database.js';

const connectionString = process.env.TEST_DATABASE_URL;
const skip = !connectionString && !process.env.CI ? 'Set TEST_DATABASE_URL to run PostgreSQL integration tests' : false;
const uuid = (suffix: number) => '01900000-0000-7000-8000-' + String(suffix).padStart(12, '0');
const uuidV7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const utc = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/;
const july = '2026-07-10';
const saturday = '2026-07-11';
const u1 = uuid(101);
const s1 = uuid(104);
const weekday = uuid(401);
const portagem = uuid(433);
const lobazes = uuid(451);
const missing = uuid(9901);
const overnight = uuid(10001);
const extended = uuid(10002);
const saturdayS1 = uuid(10091);
const concreteTables = ['trips', 'trip_versions', 'trip_stop_times'];
const u1Route = [473, 472, 471, 470, 469, 433, 434, 435, 436, 437, 438, 439, 440, 441, 442].map(uuid);
const noEffects = { status: 'scheduled', delayMinutes: null, notServedStopIds: [], applied: [] };

type Passage = { position: number; stopId: string; plannedAt: string; passageLocalDate: string };
type Identity = {
  id: string | null;
  tripId: string | null;
  materialized: boolean;
  scheduleId: string;
  lineId: string;
  serviceDate: string;
  departureAt: string;
};
type Plan = Identity & { direction: string; finalDestination: string; stopTimes: Passage[]; effectiveView?: unknown };
type StopPassage = Identity & Passage;
type Get = <T>(path: string) => Promise<T>;

const linePath = (line: string, date: string) => '/v1/lines/' + line + '/trips?date=' + date;
const stopPath = (stop: string, date: string) => '/v1/stops/' + stop + '/passages?date=' + date;
const schedulePath = (schedule: string, date: string) => '/v1/schedules/' + schedule + '/trips/' + date;
const tripPath = (trip: string) => '/v1/trips/' + trip;

async function fixture(pool: pg.Pool, schedules: number[], installedAt = '2026-07-10T12:00:00Z') {
  await installNetworkSeed(pool, {
    sourceDirectory: fileURLToPath(new URL('../../seed/metrobus/', import.meta.url)),
    now: () => new Date(installedAt),
  });
  const ids = schedules.map(uuid);
  await pool.query('DELETE FROM schedule_stop_times WHERE schedule_version_id IN (SELECT id FROM schedule_versions WHERE NOT (schedule_id = ANY($1::uuid[])))', [ids]);
  await pool.query('DELETE FROM schedule_versions WHERE NOT (schedule_id = ANY($1::uuid[]))', [ids]);
  const { rows } = await pool.query<{ schedule_id: string }>('SELECT schedule_id FROM schedule_versions ORDER BY schedule_id');
  assert.deepEqual(rows.map((row) => row.schedule_id), ids.sort(), 'recurring fixture');
}

function scenario(name: string, work: (pool: pg.Pool) => Promise<void>) {
  test(name, { skip, timeout: 45_000 }, async () => {
    assert.ok(connectionString, 'TEST_DATABASE_URL is required in CI');
    const db = await createTestDatabase(connectionString, 'network_plans');
    try {
      await work(db.pool);
    } finally {
      await db.drop();
    }
  });
}

async function withHttp(
  pool: pg.Pool, now: () => Date,
  work: (get: Get, request: (path: string) => Promise<Response>) => Promise<void>,
) {
  configureAuth({ jwtSecret: randomBytes(32).toString('hex'), serviceToken: randomBytes(32).toString('hex') });
  configureProblem({ publicPathPrefix: '/api' });
  const server = createApp({ pool, now, network: networkReader }).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const request = (path: string) => fetch('http://127.0.0.1:' + address.port + path, { signal: AbortSignal.timeout(10_000) });
    await work(async <T>(path: string): Promise<T> => {
      const response = await request(path);
      const body = await response.text();
      assert.equal(response.status, 200, path + ' → ' + body);
      assert.match(response.headers.get('content-type') ?? '', /^application\/json\b/);
      return JSON.parse(body) as T;
    }, request);
  } finally {
    if (server.listening) await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
}

async function assertProblem(response: Response, status: number, type: string, path: string) {
  const raw = await response.text();
  assert.equal(response.status, status, path + ' → ' + raw);
  assert.match(response.headers.get('content-type') ?? '', /^application\/problem\+json\b/);
  const body = JSON.parse(raw) as Record<string, unknown>;
  assert.equal(body.status, status);
  assert.equal(body.type, 'https://metroisjustabus.example/problems/' + type);
  assert.equal(body.instance, '/api' + path.split('?')[0]);
  assert.equal(typeof body.title, 'string');
  assert.ok(String(body.title).trim());
  if (status === 503) assert.match(response.headers.get('retry-after') ?? '', /^[1-9]\d*$/);
  if (status >= 500) assert.doesNotMatch(raw, /NET_TEST_PRIVATE|schedule_versions|does not exist|SQLSTATE/i);
}

async function concreteState(db: pg.Pool) {
  return Promise.all(concreteTables.map(async (table) =>
    (await db.query('SELECT to_jsonb(row_data) AS data FROM ' + table + ' row_data ORDER BY id')).rows));
}

// A sequence records even attempts that a repository catches or rolls back (same mechanism as NET-17).
async function guardWrites(db: pg.Pool | pg.PoolClient, tables = concreteTables) {
  await db.query([
    'CREATE SEQUENCE plan_write_attempt;',
    "CREATE FUNCTION reject_plan_write() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM nextval('plan_write_attempt');",
    "RAISE EXCEPTION 'NET test forbids % on %', TG_OP, TG_TABLE_NAME; END $$",
  ].join('\n'));
  for (const table of tables) {
    await db.query('CREATE TRIGGER reject_plan_write BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON ' + table
      + ' FOR EACH STATEMENT EXECUTE FUNCTION reject_plan_write()');
  }
  return async () => {
    const { rows } = await db.query('SELECT is_called FROM plan_write_attempt');
    assert.deepEqual(rows, [{ is_called: false }]);
  };
}

async function assertIdentity(pool: pg.Pool, plan: Identity, expected: {
  scheduleId: string; lineId: string; serviceDate: string; materialized: boolean;
}) {
  assert.equal(plan.scheduleId, expected.scheduleId);
  assert.equal(plan.lineId, expected.lineId);
  assert.equal(plan.serviceDate, expected.serviceDate);
  assert.equal(plan.materialized, expected.materialized);
  assert.match(plan.departureAt, utc);
  assert.equal(plan.id, plan.tripId);
  if (expected.materialized) {
    assert.ok(plan.tripId);
    assert.match(plan.tripId, uuidV7);
    assert.notEqual(plan.tripId, plan.scheduleId);
    assert.deepEqual((await pool.query('SELECT id FROM trips WHERE schedule_id = $1 AND service_date = $2',
      [plan.scheduleId, plan.serviceDate])).rows, [{ id: plan.tripId }]);
  } else {
    assert.equal(plan.id, null);
    assert.equal(plan.tripId, null);
  }
}

function assertPlanShape(plan: Plan) {
  assert.match(plan.direction, /^(P-S|S-P)$/);
  assert.equal(typeof plan.finalDestination, 'string');
  assert.ok(plan.finalDestination.trim());
  assert.ok(plan.stopTimes.length > 0);
  assert.equal(plan.departureAt, plan.stopTimes[0].plannedAt);
  for (const [index, passage] of plan.stopTimes.entries()) {
    assert.equal(passage.position, index + 1);
    assert.match(passage.stopId, uuidV7);
    assert.match(passage.plannedAt, utc);
    assert.match(passage.passageLocalDate, /^\d{4}-\d\d-\d\d$/);
    assert.equal('expectedAt' in passage, false);
  }
}

function basePlan(plan: Plan) {
  const { effectiveView, ...base } = plan;
  assert.deepEqual(effectiveView, noEffects);
  return base;
}

const firstTimes = '04:05:00 04:06:18 04:07:25 04:08:38 04:09:47 04:11:04 04:12:28 04:14:01 04:15:04 04:16:25 04:17:29 04:19:13 04:20:24 04:21:37 04:22:53'.split(' ');
const firstPassages = u1Route.map((stopId, index) => ({
  stopId, position: index + 1, plannedAt: july + 'T' + firstTimes[index] + 'Z', passageLocalDate: july,
}));
const referenceId = (group: number, position: number) =>
  '01900000-0000-7000-800' + group + '-2026071001' + String(position).padStart(2, '0');
const firstTrip = referenceId(1, 0);

// Independent persisted fixture for the lookup tests. The first-materialization test starts empty.
async function insertReferenceTrip(pool: pg.Pool) {
  const revision = referenceId(2, 0);
  const identity = [firstTrip, u1, weekday, july];
  await pool.query('INSERT INTO trips (id, line_id, schedule_id, service_date) VALUES ($1,$2,$3,$4)', identity);
  await pool.query(
    'INSERT INTO trip_versions (trip_id,line_id,schedule_id,service_date,id,schedule_version_id,version,is_current) VALUES ($1,$2,$3,$4,$5,$6,1,true)',
    [...identity, revision, uuid(501)],
  );
  for (const { stopId, position, plannedAt } of firstPassages) {
    await pool.query('INSERT INTO trip_stop_times (id,trip_version_id,stop_id,position,planned_at) VALUES ($1,$2,$3,$4,$5)',
      [referenceId(3, position), revision, stopId, position, plannedAt]);
  }
}

scenario('NET-10 A: U1 selects weekday, Saturday, Sunday and weekday on a holiday (AC-02/03)', async (pool) => {
  await fixture(pool, [401, 402, 407, 408, 413, 414]);
  let today = july;
  await withHttp(pool, () => new Date(today + 'T12:00:00Z'), async (get) => {
    for (const [date, schedules, firstDeparture] of [
      [july, [401, 402], '04:05:00'],
      [saturday, [407, 408], '05:05:00'],
      ['2026-07-12', [413, 414], '05:05:00'],
      ['2026-12-08', [401, 402], '05:05:00'],
    ] as const) {
      today = date;
      const plans = await get<Plan[]>(linePath(u1, date));
      assert.deepEqual(plans.map((plan) => plan.scheduleId).sort(), schedules.map(uuid));
      for (const plan of plans) {
        await assertIdentity(pool, plan, { scheduleId: plan.scheduleId, lineId: u1, serviceDate: date, materialized: true });
        assertPlanShape(plan);
        assert.equal(plan.stopTimes.length, 15);
      }
      assert.equal(plans.find((plan) => plan.scheduleId === uuid(schedules[0]))?.departureAt, date + 'T' + firstDeparture + 'Z');
    }
  });
});

scenario('NET-10 B: concrete detail and Portagem passages expose concrete IDs and ordered UTC times (AC-04/05)', async (pool) => {
  await fixture(pool, [401, 402, 403, 404, 405, 406, 407, 408, 409, 410, 411, 412]);
  await insertReferenceTrip(pool);
  const now = () => new Date(july + 'T12:00:00Z');
  const materialization = createNetworkMaterialization({ pool, now });
  for (const number of [402, 403, 404, 405, 406]) await materialization.requireConcreteOccurrence(uuid(number), july);
  const noWrites = await guardWrites(pool);
  await withHttp(pool, now, async (get) => {
    const detail = await get<Plan>(tripPath(firstTrip));
    await assertIdentity(pool, detail, { scheduleId: weekday, lineId: u1, serviceDate: july, materialized: true });
    assertPlanShape(detail);
    assert.deepEqual(detail.stopTimes, firstPassages);
    assert.equal(detail.direction, 'P-S');
    assert.equal(detail.finalDestination, 'Vale das Flores');
    assert.deepEqual(basePlan(await get<Plan>(schedulePath(weekday, july))), basePlan(detail));

    const passages = await get<StopPassage[]>(stopPath(portagem, july));
    const expected = [
      [402, 101, 10, '03:55:18'], [401, 101, 6, '04:11:04'],
      [404, 102, 10, '04:59:18'], [403, 102, 5, '05:40:35'],
    ] as const;
    assert.equal(passages.length, expected.length);
    for (const [index, [schedule, line, position, time]] of expected.entries()) {
      const passage = passages[index];
      await assertIdentity(pool, passage, { scheduleId: uuid(schedule), lineId: uuid(line), serviceDate: july, materialized: true });
      assert.equal(passage.stopId, portagem);
      assert.equal(passage.position, position);
      assert.equal(passage.plannedAt, july + 'T' + time + 'Z');
      assert.equal(passage.passageLocalDate, july);
    }
  });
  await noWrites();
});

scenario('NET-10 C: public problems distinguish invalid input, absent resources and empty collections (AC-06/13/14)', async (pool) => {
  await fixture(pool, [401]);
  await withHttp(pool, () => new Date(july + 'T12:00:00Z'), async (get, request) => {
    for (const date of ['2026-02-30', 'abc']) {
      for (const path of [linePath(u1, date), stopPath(portagem, date), schedulePath(weekday, date)]) {
        await assertProblem(await request(path), 400, 'invalid-date', path);
      }
    }
    for (const path of [linePath(u1, ''), stopPath(portagem, '')]) {
      const noQuery = path.split('?')[0];
      await assertProblem(await request(noQuery), 400, 'invalid-date', noQuery);
      await assertProblem(await request(path), 400, 'invalid-date', path);
    }
    for (const id of ['bad-uuid', missing.replace('-7000-', '-4000-'), missing.replace('-8000-', '-0000-')]) {
      for (const path of [linePath(id, july), stopPath(id, july), tripPath(id), schedulePath(id, july)]) {
        await assertProblem(await request(path), 400, 'invalid-id', path);
      }
    }
    for (const [path, type] of [
      [linePath(missing, july), 'line-not-found'],
      [stopPath(missing, july), 'stop-not-found'],
      [tripPath(missing), 'trip-not-found'],
      [tripPath(weekday), 'trip-not-found'],
      [schedulePath(missing, july), 'schedule-occurrence-not-found'],
      [schedulePath(weekday, saturday), 'schedule-occurrence-not-found'],
    ]) {
      await assertProblem(await request(path), 404, type, path);
    }
    assert.deepEqual(await get(linePath(u1, saturday)), []);
    assert.deepEqual(await get(stopPath(portagem, saturday)), []);
    assert.deepEqual(await concreteState(pool), [[], [], []]);
  });
});

scenario('NET-10 D: maps unexpected PostgreSQL failures and temporary outages to safe Problem Details (AC-06)', async (pool) => {
  await fixture(pool, [401]);
  await pool.query('ALTER TABLE lines RENAME TO private_fixture_lines');
  await pool.query("CREATE FUNCTION fail_line_lookup() RETURNS uuid LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'NET_TEST_PRIVATE'; END $$");
  await pool.query('CREATE VIEW lines AS SELECT fail_line_lookup() AS id, source_code, name, line_type FROM private_fixture_lines');
  const path = linePath(u1, july);
  await withHttp(pool, () => new Date(july + 'T12:00:00Z'), async (_get, request) => {
    await assertProblem(await request(path), 500, 'internal-error', path);
    await pool.query("CREATE OR REPLACE FUNCTION fail_line_lookup() RETURNS uuid LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'NET_TEST_PRIVATE' USING ERRCODE = '57P03'; END $$");
    await assertProblem(await request(path), 503, 'service-unavailable', path);
  });
});

scenario('NET-10 E: first materialization reuses the reference trip, revision and passage UUIDs', async (pool) => {
  await fixture(pool, [401]);
  assert.deepEqual(await concreteState(pool), [[], [], []]);
  assert.deepEqual((await pool.query('SELECT id, source_trip_id FROM schedule_versions WHERE schedule_id = $1', [weekday])).rows,
    [{ id: uuid(501), source_trip_id: 'u1-DU-0-854' }]);
  const service = createNetworkMaterialization({ pool, now: () => new Date(july + 'T12:00:00Z') });
  const plan = await service.resolvePlan(weekday, july);
  assert.ok(plan);
  await assertIdentity(pool, plan, { scheduleId: weekday, lineId: u1, serviceDate: july, materialized: true });
  assert.deepEqual(plan.stopTimes, firstPassages);
  const { rows } = await pool.query(
    'SELECT tv.id, tv.schedule_version_id, tv.version, tv.is_current, array_agg(tst.id ORDER BY tst.position) AS passage_ids'
    + ' FROM trip_versions tv JOIN trip_stop_times tst ON tst.trip_version_id = tv.id WHERE tv.trip_id = $1 GROUP BY tv.id',
    [plan.tripId],
  );
  const before = await concreteState(pool);
  assert.deepEqual(before.map((table) => table.length), [1, 1, 15]);
  const noWrites = await guardWrites(pool);
  assert.deepEqual(await service.resolvePlan(weekday, july), plan);
  assert.ok(plan.tripId);
  assert.deepEqual(await service.readPersistedPlan(plan.tripId), plan);
  assert.deepEqual(await concreteState(pool), before);
  await noWrites();
  assert.deepEqual({ id: plan.id, tripId: plan.tripId, revisions: rows }, {
    id: firstTrip, tripId: firstTrip,
    revisions: [{ id: referenceId(2, 0), schedule_version_id: uuid(501), version: 1, is_current: true,
      passage_ids: firstPassages.map(({ position }) => referenceId(3, position)) }],
  });
});

scenario('NET-10 F: HTTP materializes Sunday and both inclusive limits once (AC-16)', async (pool) => {
  await fixture(pool, [401, 413], '2026-12-07T12:00:00Z');
  await withHttp(pool, () => new Date('2026-12-09T00:30:00Z'), async (get) => {
    for (const [scheduleId, serviceDate] of [[weekday, '2026-12-08'], [uuid(413), '2026-12-13'], [weekday, '2027-01-08']]) {
      const bySchedule = schedulePath(scheduleId, serviceDate);
      const [detail, collection] = await Promise.all([
        get<Plan>(bySchedule), get<Plan[]>(linePath(u1, serviceDate)),
      ]);
      await assertIdentity(pool, detail, { scheduleId, serviceDate, lineId: u1, materialized: true });
      assertPlanShape(detail);
      assert.equal(detail.stopTimes.length, 15);
      assert.deepEqual(collection, [basePlan(detail)]);
      assert.deepEqual(basePlan(await get<Plan>(bySchedule)), basePlan(detail));
      assert.deepEqual((await pool.query(
        'SELECT schedule_version_id, version, is_current FROM trip_versions WHERE trip_id = $1', [detail.tripId],
      )).rows, [{ schedule_version_id: scheduleId === weekday ? uuid(501) : uuid(513), version: 1, is_current: true }]);
    }
  });
  assert.deepEqual((await concreteState(pool)).map((table) => table.length), [3, 3, 45]);
});

scenario('NET-10 G: HTTP does not leave a partial occurrence after an insert fails (AC-16)', async (pool) => {
  await fixture(pool, [401], '2026-12-07T12:00:00Z');
  await pool.query([
    'CREATE SEQUENCE plan_insert_reached;',
    'CREATE FUNCTION abort_plan_insert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN',
    "PERFORM nextval('plan_insert_reached'); RAISE EXCEPTION 'NET_TEST_PRIVATE'; END $$;",
    'CREATE TRIGGER abort_plan_insert AFTER INSERT ON trip_stop_times FOR EACH ROW EXECUTE FUNCTION abort_plan_insert()',
  ].join('\n'));
  const path = schedulePath(weekday, '2026-12-08');
  await withHttp(pool, () => new Date('2026-12-09T00:30:00Z'), async (get, request) => {
    await assertProblem(await request(path), 500, 'internal-error', path);
    assert.deepEqual((await pool.query('SELECT is_called FROM plan_insert_reached')).rows, [{ is_called: true }]);
    assert.deepEqual(await concreteState(pool), [[], [], []]);
    await pool.query('DROP TRIGGER abort_plan_insert ON trip_stop_times');
    await assertIdentity(pool, await get<Plan>(path),
      { scheduleId: weekday, serviceDate: '2026-12-08', lineId: u1, materialized: true });
    assert.deepEqual((await concreteState(pool)).map((table) => table.length), [1, 1, 15]);
  });
});

scenario('NET-10 H: both ends of the window return complete predictions without writes (AC-17)', async (pool) => {
  await fixture(pool, [401, 407], '2026-12-07T12:00:00Z');
  const now = () => new Date('2026-12-09T00:30:00Z');
  const noWrites = await guardWrites(pool);
  await withHttp(pool, now, async (get) => {
    for (const [scheduleId, date, departure, passageTime] of [
      [weekday, '2026-12-07', '05:05:00', '05:11:04'],
      [uuid(407), '2027-01-09', '06:05:00', '06:11:04'],
    ]) {
      const collection = await get<Plan[]>(linePath(u1, date));
      assert.equal(collection.length, 1);
      const [plan] = collection;
      const expected = { scheduleId, serviceDate: date, lineId: u1, materialized: false };
      await assertIdentity(pool, plan, expected);
      assertPlanShape(plan);
      assert.equal(plan.departureAt, date + 'T' + departure + 'Z');
      assert.deepEqual(plan.stopTimes.map(({ stopId }) => stopId), u1Route);
      const detail = await get<Plan>(schedulePath(scheduleId, date));
      await assertIdentity(pool, detail, expected);
      assert.deepEqual(basePlan(detail), plan);
      const passages = await get<StopPassage[]>(stopPath(portagem, date));
      assert.equal(passages.length, 1);
      await assertIdentity(pool, passages[0], expected);
      assert.equal(passages[0].departureAt, plan.departureAt);
      assert.equal(passages[0].stopId, portagem);
      assert.equal(passages[0].position, 6);
      assert.equal(passages[0].plannedAt, date + 'T' + passageTime + 'Z');
      assert.equal(passages[0].passageLocalDate, date);
      await assert.rejects(createNetworkMaterialization({ pool, now }).requireConcreteOccurrence(scheduleId, date),
        { code: 'materialization-window-exceeded' });
    }
  });
  await noWrites();
  assert.deepEqual(await concreteState(pool), [[], [], []]);
});

async function publishShortRoute(db: pg.Pool | pg.PoolClient) {
  const version = uuid(9501);
  // Published after the historical departure. Its first applicable service date is the same Friday.
  await db.query(
    'INSERT INTO schedule_versions (id,schedule_id,line_id,source_trip_id,direction,final_destination,version,day_variant,time_zone,effective_from,published_at)'
    + " VALUES ($1,$2,$3,'u1-DU-0-854','P-S','Vale das Flores',2,'weekday','Europe/Lisbon','2026-07-10','2026-07-10T12:00:00Z')",
    [version, weekday, u1],
  );
  await db.query(
    "INSERT INTO schedule_stop_times (id,schedule_version_id,stop_id,position,local_time) VALUES ($1,$2,$3,1,'06:00:00'),($4,$2,$5,2,'06:10:00')",
    [uuid(9511), version, u1Route[0], uuid(9512), u1Route.at(-1)],
  );
}

scenario('NET-10 I: both details and both collections preserve a historical plan after publication (AC-17, DD-13)', async (pool) => {
  await fixture(pool, [401]);
  await insertReferenceTrip(pool);
  await publishShortRoute(pool);
  const state = await concreteState(pool);
  const noWrites = await guardWrites(pool);
  await withHttp(pool, () => new Date('2026-07-15T12:00:00Z'), async (get, request) => {
    const detail = await get<Plan>(tripPath(firstTrip));
    await assertIdentity(pool, detail, { scheduleId: weekday, serviceDate: july, lineId: u1, materialized: true });
    assert.deepEqual(detail.stopTimes, firstPassages);
    assert.deepEqual(basePlan(await get<Plan>(schedulePath(weekday, july))), basePlan(detail));
    assert.deepEqual(await get<Plan[]>(linePath(u1, july)), [basePlan(detail)]);
    const passages = await get<StopPassage[]>(stopPath(portagem, july));
    assert.equal(passages.length, 1);
    const [passage] = passages;
    await assertIdentity(pool, passage, { scheduleId: weekday, serviceDate: july, lineId: u1, materialized: true });
    assert.equal(passage.plannedAt, firstPassages[5].plannedAt);
    const path = schedulePath(firstTrip, july);
    await assertProblem(await request(path), 404, 'schedule-occurrence-not-found', path);
  });
  await noWrites();
  assert.deepEqual(await concreteState(pool), state);
});

scenario('NET-10 J: Lobazes mixes the Friday persisted plan, Friday prediction and eligible Saturday plan (AC-18)', async (pool) => {
  await fixture(pool, [10001, 10002, 10091]);
  const materialization = createNetworkMaterialization({ pool, now: () => new Date(july + 'T12:00:00Z') });
  const fridayTrip = await materialization.requireConcreteOccurrence(overnight, july);
  await withHttp(pool, () => new Date('2026-07-12T12:00:00Z'), async (get) => {
    const friday = await get<Plan[]>(linePath(s1, july));
    assert.deepEqual(friday.map(({ scheduleId }) => scheduleId).sort(), [overnight, extended]);
    const concrete = friday.find((plan) => plan.scheduleId === overnight)!;
    const prediction = friday.find((plan) => plan.scheduleId === extended)!;
    await assertIdentity(pool, concrete, { scheduleId: overnight, serviceDate: july, lineId: s1, materialized: true });
    await assertIdentity(pool, prediction, { scheduleId: extended, serviceDate: july, lineId: s1, materialized: false });
    assert.equal(concrete.tripId, fridayTrip);
    assert.deepEqual(concrete.stopTimes[22], {
      stopId: lobazes, position: 23, plannedAt: '2026-07-10T23:00:20Z', passageLocalDate: saturday,
    });
    assert.equal(prediction.departureAt, '2026-07-10T23:25:00Z');
    assert.equal(prediction.stopTimes[0].passageLocalDate, saturday);
    const fridayCivil = await get<StopPassage[]>(stopPath(lobazes, july));
    const precedingService = '2026-07-09';
    const fridayForecasts = [
      [overnight, '2026-07-09T23:00:20Z'],
      [extended, '2026-07-10T00:03:20Z'],
    ] as const;
    assert.equal(fridayCivil.length, fridayForecasts.length);
    for (const [index, [scheduleId, plannedAt]] of fridayForecasts.entries()) {
      const passage = fridayCivil[index];
      await assertIdentity(pool, passage, {
        scheduleId, serviceDate: precedingService, lineId: s1, materialized: false,
      });
      assert.equal(passage.stopId, lobazes);
      assert.equal(passage.position, 23);
      assert.equal(passage.passageLocalDate, july);
      assert.equal(passage.plannedAt, plannedAt);
    }
    const path = stopPath(lobazes, saturday);
    const passages = await get<StopPassage[]>(path);
    const expected = [
      [overnight, july, true, '2026-07-10T23:00:20Z'],
      [extended, july, false, '2026-07-11T00:03:20Z'],
      [saturdayS1, saturday, true, '2026-07-11T05:28:24Z'],
    ] as const;
    assert.equal(passages.length, expected.length);
    for (const [index, [scheduleId, serviceDate, materialized, plannedAt]] of expected.entries()) {
      const passage = passages[index];
      await assertIdentity(pool, passage, { scheduleId, serviceDate, lineId: s1, materialized });
      assert.equal(passage.stopId, lobazes);
      assert.equal(passage.position, 23);
      assert.equal(passage.passageLocalDate, saturday);
      assert.equal(passage.plannedAt, plannedAt);
    }
    const before = await concreteState(pool);
    assert.deepEqual(before.map((table) => table.length), [2, 2, 61]);
    const noWrites = await guardWrites(pool);
    assert.deepEqual(await get(path), passages);
    assert.deepEqual(await concreteState(pool), before);
    await noWrites();
  });
});

scenario('NET-10 M: stop candidates use the weekly variant of each passage service date (AC-03/18)', async (pool) => {
  await fixture(pool, [401, 407, 413, 10001, 10002, 10091]);
  const readCandidates = async (stopId: string, civilDate: string) => {
    const { startInclusive, endExclusive } = getCivilDayBounds(civilDate);
    const keys = await listStopPlanKeys(pool, stopId, civilDate, startInclusive, endExclusive);
    return keys.sort((a, b) => a.scheduleId.localeCompare(b.scheduleId));
  };
  assert.deepEqual(await readCandidates(lobazes, saturday), [
    { scheduleId: overnight, serviceDate: july },
    { scheduleId: extended, serviceDate: july },
    { scheduleId: saturdayS1, serviceDate: saturday },
  ]);
  assert.deepEqual(await readCandidates(portagem, '2026-07-12'), [
    { scheduleId: uuid(413), serviceDate: '2026-07-12' },
  ]);
  assert.deepEqual(await readCandidates(portagem, '2026-12-08'), [
    { scheduleId: weekday, serviceDate: '2026-12-08' },
    { scheduleId: overnight, serviceDate: '2026-12-08' },
    { scheduleId: extended, serviceDate: '2026-12-07' },
  ]);
  assert.deepEqual(await concreteState(pool), [[], [], []]);
});

scenario('NET-10 K: all NET/DIS reads respect uncommitted labels, routes and transaction ownership (FD-08, DD-13)', async (pool) => {
  await fixture(pool, [401, 10002]);
  await insertReferenceTrip(pool);
  const state = await concreteState(pool);
  const client = await pool.connect();
  const persistedOnlyStop = uuid(429);
  const persistedRoute = [u1Route[0], persistedOnlyStop, ...u1Route.slice(2)];
  const publishedRoute = [u1Route[0], u1Route.at(-1)!];
  const monday = '2026-07-13';
  const instant = (value: string) => new Date(value);
  try {
    await client.query('BEGIN');
    await publishShortRoute(client);
    await client.query('UPDATE trip_stop_times SET stop_id = $1 WHERE trip_version_id = $2 AND position = 2',
      [persistedOnlyStop, referenceId(2, 0)]);
    await client.query("UPDATE lines SET source_code = 'U1-TX' WHERE id = $1", [u1]);
    await client.query("UPDATE stops SET name = 'Portagem TX' WHERE id = $1", [portagem]);
    await client.query("DELETE FROM line_stops WHERE line_id = $1 AND (direction <> 'P-S' OR pattern_no <> 1 OR position NOT IN (1, 6))", [u1]);
    await client.query("UPDATE schedule_versions SET final_destination = 'Destino TX' WHERE schedule_id = $1", [extended]);
    // Publish a second U1 schedule only in the caller's transaction, reusing the reference recurrence.
    await client.query(
      'INSERT INTO schedule_versions (id,schedule_id,line_id,direction,final_destination,version,day_variant,time_zone,effective_from,published_at)'
      + ' SELECT $1,$2,line_id,direction,final_destination,version,day_variant,time_zone,effective_from,published_at'
      + ' FROM schedule_versions WHERE id = $3', [uuid(9591), uuid(9590), uuid(501)],
    );
    // This candidate has a published recurrence; its route excludes the stop served only by the persisted plan.
    await client.query(
      "INSERT INTO schedule_stop_times (id,schedule_version_id,stop_id,position,local_time) VALUES ($1,$2,$3,1,'07:00:00')",
      [uuid(9592), uuid(9591), u1Route[0]],
    );
    await client.query(
      'INSERT INTO schedule_versions (id,schedule_id,line_id,direction,final_destination,version,day_variant,time_zone,effective_from)'
      + " SELECT $1,schedule_id,line_id,direction,final_destination,3,day_variant,time_zone,'2026-07-13'"
      + ' FROM schedule_versions WHERE id = $2', [uuid(9593), uuid(501)],
    );
    await client.query(
      "INSERT INTO schedule_stop_times (id,schedule_version_id,stop_id,position,local_time) VALUES ($1,$2,$3,1,'07:00:00')",
      [uuid(9594), uuid(9593), persistedOnlyStop],
    );
    const verifyNoWrites = await guardWrites(client, [
      ...concreteTables, 'lines', 'stops', 'line_stops', 'schedule_versions', 'schedule_stop_times',
      'disruptions', 'disruption_stops',
    ]);

    assert.deepEqual(await networkReader.findLines(client, [u1, missing]), [{ id: u1, code: 'U1-TX' }]);
    assert.deepEqual(await networkReader.findStops(client, [portagem, missing]), [{ id: portagem, name: 'Portagem TX' }]);
    assert.deepEqual(await networkReader.findTrips(client, [extended, firstTrip, missing]), [{
      id: extended, lineId: s1, dayType: 'weekday', departureLocalTime: '00:25:00', dayOffset: 1, finalDestination: 'Destino TX',
    }]);
    assert.deepEqual(await networkReader.lineStopIds(client, u1), [u1Route[0], portagem]);
    assert.deepEqual((await networkReader.tripsOfLine(client, u1)).sort(), [weekday, uuid(9590)]);
    assert.deepEqual(await networkReader.tripsServingStop(client, persistedOnlyStop), [{ scheduleId: weekday, lineId: u1 }]);
    const portagemCandidates = await networkReader.tripsServingStop(client, portagem);
    assert.deepEqual(portagemCandidates.sort((a, b) => a.scheduleId.localeCompare(b.scheduleId)), [
      { scheduleId: weekday, lineId: u1 },
      { scheduleId: extended, lineId: s1 },
    ]);

    const fridayAt = instant('2026-07-10T04:05:00Z');
    const mondayAt = instant('2026-07-13T05:00:00Z');
    const afterMonday = instant('2026-07-13T05:00:01Z');
    const beforeFriday = instant('2026-07-10T04:04:59Z');
    const fridayOccurrence = { scheduleId: weekday, serviceDate: july, departureAt: fridayAt, stopIds: persistedRoute };
    const mondayOccurrence = { scheduleId: weekday, serviceDate: monday, departureAt: mondayAt, stopIds: publishedRoute };
    assert.deepEqual(await networkReader.occurrences(client, [weekday, firstTrip], fridayAt, mondayAt), [fridayOccurrence]);
    assert.deepEqual(await networkReader.occurrences(client, [weekday], beforeFriday, fridayAt), []);
    assert.deepEqual(await networkReader.occurrences(client, [weekday], mondayAt, afterMonday), [mondayOccurrence]);
    const [extendedOccurrence] = await networkReader.occurrences(client, [extended],
      instant('2026-07-10T23:25:00Z'), instant('2026-07-10T23:25:01Z'));
    assert.equal(extendedOccurrence?.serviceDate, july);
    assert.deepEqual(extendedOccurrence?.departureAt, instant('2026-07-10T23:25:00Z'));

    const historical = { scheduleId: weekday, stopIds: persistedRoute };
    const published = { scheduleId: weekday, stopIds: publishedRoute };
    assert.deepEqual(await networkReader.routesInInterval(client, [weekday, firstTrip],
      instant('2026-07-10T00:00:00Z'), instant('2026-07-12T23:00:00Z')), [historical]);
    assert.deepEqual(await networkReader.routesInInterval(client, [weekday], mondayAt, null), [published]);
    const openRoutes = await networkReader.routesInInterval(client, [weekday], fridayAt, null);
    assert.equal(openRoutes.length, 2);
    assert.deepEqual(new Set(openRoutes), new Set([historical, published]));
    await verifyNoWrites();
    assert.deepEqual(await networkReader.findLines(pool, [u1]), [{ id: u1, code: 'U1' }]);
    assert.deepEqual(await networkReader.tripsOfLine(pool, u1), [weekday]);
  } finally {
    try {
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
  }
  assert.deepEqual(await concreteState(pool), state);
});

scenario('NET-10 L: effectiveFor uses the caller transaction, recurring key, applicable route and effective interval (FD-07/08, DD-13)', async (pool) => {
  await fixture(pool, [401]);
  await insertReferenceTrip(pool);
  const client = await pool.connect();
  const closure = uuid(9701);
  const delay = uuid(9704);
  const prior = '2026-07-10T04:05:00Z';
  const boundary = '2026-07-14T05:00:00Z';
  const plan = { scheduleId: weekday, tripId: firstTrip, lineId: u1, serviceDate: july, departureAt: prior, stopIds: u1Route };
  const predicted = { ...plan, tripId: null, serviceDate: '2026-07-13', departureAt: '2026-07-13T05:00:00Z', stopIds: [u1Route[0], u1Route.at(-1)!] };
  const atEnd = { ...plan, tripId: null, serviceDate: '2026-07-14', departureAt: boundary };
  const state = await concreteState(pool);
  try {
    await client.query('BEGIN');
    await client.query(
      "INSERT INTO disruptions (id,type,starts_at,ends_at,version,created_by,updated_by,created_at,updated_at) VALUES ($1,'closure',$2,$3,1,$4,$4,$2,$2)",
      [closure, prior, boundary, uuid(9702)],
    );
    await client.query('INSERT INTO disruption_stops (id,disruption_id,stop_id,created_at) VALUES ($1,$2,$3,$4)',
      [uuid(9703), closure, portagem, prior]);
    await client.query(
      "INSERT INTO disruptions (id,type,starts_at,ends_at,delay_minutes,version,created_by,updated_by,created_at,updated_at) VALUES ($1,'delay',$2,$3,5,1,$4,$4,$2,$2)",
      [delay, prior, '2026-07-10T04:05:01Z', uuid(9702)],
    );
    await client.query('INSERT INTO disruption_trips (id,disruption_id,schedule_id,created_at) VALUES ($1,$2,$3,$4)',
      [uuid(9705), delay, weekday, prior]);
    const noWrites = await guardWrites(client, [...concreteTables, 'disruptions', 'disruption_stops', 'disruption_trips']);
    const delayEntry = { id: delay, type: 'delay' as const, version: 1 };
    const affected = { status: 'diverted', delayMinutes: null, notServedStopIds: [portagem],
      applied: [{ id: closure, type: 'closure', version: 1 }, delayEntry] };
    assert.deepEqual(await effectiveFor(client, [plan, predicted, atEnd]), new Map([
      [weekday + '|' + july, affected], [weekday + '|2026-07-13', noEffects], [weekday + '|2026-07-14', noEffects],
    ]));
    assert.deepEqual(await effectiveFor(client, [{ ...plan, tripId: null }]), new Map([[weekday + '|' + july, affected]]));
    assert.deepEqual(await effectiveFor(client, [{ ...plan, stopIds: predicted.stopIds }]), new Map([
      [weekday + '|' + july, { status: 'delayed', delayMinutes: 5, notServedStopIds: [], applied: [delayEntry] }],
    ]));
    assert.deepEqual(await effectiveFor(pool, [plan]), new Map([[weekday + '|' + july, noEffects]]));
    await noWrites();
  } finally {
    try {
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
  }
  assert.deepEqual(await concreteState(pool), state);
});
