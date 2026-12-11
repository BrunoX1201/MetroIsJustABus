import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { configureProblem } from '@metro/shared/problem';
import type { Pool } from 'pg';
import { createApp } from '../../src/app.js';
import { disruptionsService } from '../../src/modules/disruptions/disruptions.service.js';
import type { EffectiveView } from '../../src/modules/disruptions/effective-view.js';
import { createNetworkMaterialization, type NetworkPlan } from '../../src/modules/network/network-materialization.js';
import { installNetworkSeed } from '../../src/modules/network/network-seed.js';
import { networkReader } from '../../src/modules/network/network.reader.js';
import { createTestAccount } from '../support/accounts.js';
import { createTestDatabase } from '../support/database.js';
import { at, call, connectionString, MINUTE, skip, type ApiResponse } from '../support/disruptions.js';

const uuid = (suffix: number) => '01900000-0000-7000-8000-' + String(suffix).padStart(12, '0');
const schedule = uuid(401);
const line = uuid(101);
const coimbraB = uuid(473);
const casaDoSal = uuid(472);
const portagem = uuid(433);
const destination = uuid(442);
const missing = uuid(999999);
const first = '2026-07-10';
const second = '2026-07-13';
const forecast = '2026-08-14';
const initialNow = '2026-07-10T00:00:00Z';
const scheduled: EffectiveView = { status: 'scheduled', delayMinutes: null, notServedStopIds: [], applied: [] };
const concreteTables = ['trips', 'trip_versions', 'trip_stop_times'];
const protectedTables = [
  'lines', 'stops', 'line_stops', 'schedule_versions', 'schedule_stop_times',
  'disruptions', 'disruption_lines', 'disruption_stops', 'disruption_trips',
  'disruption_not_served_stops', 'disruption_operations', 'audit_log', 'outbox_events',
];

interface Disruption {
  id: string;
  type: EffectiveView['applied'][number]['type'];
  version: number;
}

const byTrip = (id: string) => '/v1/trips/' + id;
const bySchedule = (date: string, id = schedule) => '/v1/schedules/' + id + '/trips/' + date;

function setup(pool: Pool, baseUrl: string, clock: { now: Date }, token: string) {
  const materialization = createNetworkMaterialization({ pool, now: () => clock.now });
  let key = 0;
  const get = (path: string) => call(baseUrl, 'GET', path);

  return {
    pool, clock, get,
    async plan(date = first) {
      const plan = await materialization.resolvePlan(schedule, date);
      assert.ok(plan, 'fixture must contain an applicable network plan');
      return plan;
    },
    async concrete(date = first) {
      const id = await materialization.requireConcreteOccurrence(schedule, date);
      const plan = await materialization.readPersistedPlan(id);
      assert.ok(plan && plan.id === id && plan.tripId === id);
      return { plan, path: byTrip(id) };
    },
    async register(body: object): Promise<Disruption> {
      const response = await call(baseUrl, 'POST', '/v1/disruptions', { token, key: 'net14-register-' + ++key, body });
      assert.equal(response.status, 201, 'DIS setup must succeed: ' + JSON.stringify(response.body));
      return response.body;
    },
    async end(disruption: Disruption) {
      const response = await call(baseUrl, 'POST', '/v1/disruptions/' + disruption.id + '/end', {
        token, key: 'net14-end-' + ++key, body: { expectedVersion: disruption.version },
      });
      assert.equal(response.status, 200, 'DIS end setup must succeed: ' + JSON.stringify(response.body));
      assert.equal(response.body.status, 'ended');
      assert.equal(response.body.endedAt, at(clock.now));
      assert.equal(response.body.version, disruption.version + 1);
      return response.body as Disruption;
    },
  };
}

function scenario(name: string, work: (h: ReturnType<typeof setup>) => Promise<void>) {
  test(name, { skip, timeout: 45_000 }, async () => {
    assert.ok(connectionString, 'TEST_DATABASE_URL is required in CI');
    const { pool, drop } = await createTestDatabase(connectionString, 'network_disruptions');
    try {
      const clock = { now: new Date(initialNow) };
      await installNetworkSeed(pool, {
        sourceDirectory: fileURLToPath(new URL('../../seed/metrobus/', import.meta.url)), now: () => clock.now,
      });
      const { token } = await createTestAccount(pool, { role: 'staff' });
      configureProblem({ publicPathPrefix: '/api' });
      const server = createApp({ pool, network: networkReader, now: () => clock.now }).listen(0, '127.0.0.1');
      try {
        await once(server, 'listening');
        const address = server.address();
        assert.ok(address && typeof address !== 'string');
        await work(setup(pool, 'http://127.0.0.1:' + address.port, clock, token));
      } finally {
        if (server.listening) await new Promise<void>((resolve, reject) => {
          server.close((error) => error ? reject(error) : resolve());
        });
      }
    } finally {
      await drop();
    }
  });
}

function effect(status: EffectiveView['status'], applied: Disruption[], delayMinutes: number | null = null,
  notServedStopIds: string[] = []): EffectiveView {
  return { status, delayMinutes, notServedStopIds, applied: applied.map(({ id, type, version }) => ({ id, type, version })) };
}

function time(instant: string, minutes: number) {
  return at(Date.parse(instant) + minutes * MINUTE);
}

function windowAround(plan: NetworkPlan, minutes = 5) {
  return { startsAt: time(plan.departureAt, -minutes), endsAt: time(plan.departureAt, minutes) };
}

async function assertDisSetup(pool: Pool, cases: { plan: NetworkPlan; view: EffectiveView }[]) {
  // A separate oracle check isolates fixture/DIS errors from the HTTP integration under test.
  const actual = await disruptionsService.effectiveFor(pool, cases.map(({ plan }) => ({
    ...plan, stopIds: plan.stopTimes.map(({ stopId }) => stopId),
  })));
  assert.deepEqual(actual, new Map(cases.map(({ plan, view }) => [plan.scheduleId + '|' + plan.serviceDate, view])),
    'DIS must already compute the expected effect for the fixture');
}

function assertDetail(response: ApiResponse, plan: NetworkPlan, expected: EffectiveView) {
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.match(response.headers.get('content-type') ?? '', /^application\/json\b/);
  const { effectiveView, stopTimes, ...identity } = response.body;
  const { stopTimes: planned, ...originalIdentity } = plan;
  assert.deepEqual(identity, originalIdentity);
  assert.deepEqual(stopTimes.map((passage: Record<string, unknown>) => {
    const original = { ...passage };
    delete original.expectedAt;
    return original;
  }), planned);
  assert.deepEqual(effectiveView, expected, 'HTTP detail must expose the DIS effective view');
  const delay = expected.delayMinutes;
  if (expected.status === 'delayed') {
    assert.ok(delay && delay > 0);
    assert.deepEqual(stopTimes.map(({ expectedAt }: { expectedAt?: string }) => expectedAt),
      planned.map(({ plannedAt }) => time(plannedAt, delay)));
  } else {
    assert.ok(stopTimes.every((passage: object) => !('expectedAt' in passage)));
  }
}

scenario('NET-14 A: should preserve a concrete plan when there are no disruptions (NET AC-10; DIS AC-13 control)', async (h) => {
  const { plan, path } = await h.concrete();
  assertDetail(await h.get(path), plan, scheduled);
});

scenario('NET-14 B: should add UTC expected times when a concrete trip is delayed (NET AC-10; DIS AC-13)', async (h) => {
  const { plan, path } = await h.concrete();
  const delay = await h.register({ type: 'delay', tripIds: [schedule], delayMinutes: 10, ...windowAround(plan) });
  const view = effect('delayed', [delay], 10);
  await assertDisSetup(h.pool, [{ plan, view }]);
  assertDetail(await h.get(path), plan, view);
});

scenario('NET-14 C: should expose the same effect when both URLs resolve the occurrence (NET AC-10/21; DIS AC-13)', async (h) => {
  const { plan, path } = await h.concrete();
  const delay = await h.register({ type: 'delay', tripIds: [schedule], delayMinutes: 10, ...windowAround(plan) });
  const view = effect('delayed', [delay], 10);
  await assertDisSetup(h.pool, [{ plan, view }]);
  const concrete = await h.get(path);
  const dated = await h.get(bySchedule(first));
  assert.deepEqual(concrete.body, dated.body);
  assertDetail(concrete, plan, view);
  assertDetail(dated, plan, view);
});

scenario('NET-14 D: should expose effects without a concrete UUID when the service date is outside the window (NET AC-21; DIS AC-13)', async (h) => {
  const plan = await h.plan(forecast);
  assert.deepEqual([plan.id, plan.tripId, plan.materialized], [null, null, false]);
  const delay = await h.register({ type: 'delay', tripIds: [schedule], delayMinutes: 10, ...windowAround(plan) });
  const view = effect('delayed', [delay], 10);
  await assertDisSetup(h.pool, [{ plan, view }]);
  const noWrites = await guardWrites(h.pool, concreteTables);
  const response = await h.get(bySchedule(forecast));
  assert.deepEqual(await counts(h.pool, concreteTables), [0, 0, 0]);
  await noWrites();
  assertDetail(response, plan, view);
});

scenario('NET-14 E: should use the greatest delay when two delays overlap (NET AC-10; DIS AC-14)', async (h) => {
  const { plan, path } = await h.concrete();
  const short = await h.register({ type: 'delay', tripIds: [schedule], delayMinutes: 5, ...windowAround(plan, 10) });
  const long = await h.register({ type: 'delay', tripIds: [schedule], delayMinutes: 15, ...windowAround(plan) });
  const view = effect('delayed', [short, long], 15);
  await assertDisSetup(h.pool, [{ plan, view }]);
  assertDetail(await h.get(path), plan, view);
});

scenario('NET-14 F: should expose cancellation over diversion and closure over delay when effects overlap (NET AC-10/21; DIS AC-15/16)', async (h) => {
  const { plan, path } = await h.concrete();
  const delay = await h.register({ type: 'delay', tripIds: [schedule], delayMinutes: 10, ...windowAround(plan, 15) });
  const diversion = await h.register({ type: 'diversion', lineIds: [line], notServedStopIds: [casaDoSal], ...windowAround(plan, 10) });
  const closure = await h.register({ type: 'closure', stopIds: [portagem], ...windowAround(plan) });
  const diverted = effect('diverted', [delay, diversion, closure], null, [casaDoSal, portagem]);
  await assertDisSetup(h.pool, [{ plan, view: diverted }]);
  const beforeCancellation = await h.get(path);

  const cancellation = await h.register({ type: 'cancellation', tripIds: [schedule], ...windowAround(plan, 1) });
  const cancelled = effect('cancelled', [delay, diversion, closure, cancellation]);
  await assertDisSetup(h.pool, [{ plan, view: cancelled }]);
  const afterCancellation = await h.get(path);
  // Evaluate both HTTP outcomes even if the integration returns the baseline in both cases.
  assert.deepEqual([beforeCancellation.body.effectiveView, afterCancellation.body.effectiveView], [diverted, cancelled]);
  assertDetail(beforeCancellation, plan, diverted);
  assertDetail(afterCancellation, plan, cancelled);
});

async function publishShortRoute(pool: Pool) {
  const version = uuid(9501);
  // Same versioned-route fixture technique as NET-10 I/K. This prepares data, not an STF publication.
  await pool.query(
    'INSERT INTO schedule_versions (id,schedule_id,line_id,source_trip_id,direction,final_destination,version,day_variant,time_zone,effective_from,published_at)'
    + " VALUES ($1,$2,$3,'u1-DU-0-854','P-S','Vale das Flores',2,'weekday','Europe/Lisbon',$4,$5)",
    [version, schedule, line, second, initialNow],
  );
  await pool.query(
    'INSERT INTO schedule_stop_times (id,schedule_version_id,stop_id,position,local_time)'
    + " VALUES ($1,$2,$3,1,'06:00:00'),($4,$2,$5,2,'06:01:00'),($6,$2,$7,3,'06:10:00')",
    [uuid(9511), version, coimbraB, uuid(9512), casaDoSal, uuid(9513), destination],
  );
}

scenario('NET-14 G: should limit non-served stops to the applicable route when the same schedule changes route (NET AC-21; DIS AC-16/34/37)', async (h) => {
  const historical = await h.concrete();
  await publishShortRoute(h.pool);
  const newer = await h.concrete(second);
  assert.equal(historical.plan.scheduleId, newer.plan.scheduleId);
  assert.ok(historical.plan.stopTimes.some(({ stopId }) => stopId === portagem));
  assert.deepEqual(newer.plan.stopTimes.map(({ stopId }) => stopId), [coimbraB, casaDoSal, destination]);

  const startsAt = time(historical.plan.departureAt, -5);
  const endsAt = time(newer.plan.departureAt, 5);
  const diversion = await h.register({
    type: 'diversion', lineIds: [line], notServedStopIds: [portagem], startsAt, endsAt,
  });
  const view = effect('diverted', [diversion], null, [portagem]);
  await assertDisSetup(h.pool, [{ plan: historical.plan, view }, { plan: newer.plan, view: scheduled }]);
  assertDetail(await h.get(newer.path), newer.plan, scheduled);
  const historicalResponse = await h.get(historical.path);
  const datedResponse = await h.get(bySchedule(first));
  assert.deepEqual(historicalResponse.body, datedResponse.body);

  const partialDiversion = await h.register({
    type: 'diversion', lineIds: [line], notServedStopIds: [casaDoSal, portagem], startsAt, endsAt,
  });
  const partial = effect('diverted', [partialDiversion], null, [casaDoSal]);
  await assertDisSetup(h.pool, [{ plan: newer.plan, view: partial }]);
  const partialResponse = await h.get(newer.path);
  assert.deepEqual([historicalResponse.body.effectiveView, partialResponse.body.effectiveView], [view, partial]);
  assertDetail(historicalResponse, historical.plan, view);
  assertDetail(partialResponse, newer.plan, partial);
});

scenario('NET-14 H: should retain a historical delay when staff end it between departures (NET AC-10; DIS AC-19)', async (h) => {
  const earlier = await h.concrete();
  const later = await h.concrete(second);
  const delay = await h.register({ type: 'delay', tripIds: [schedule], delayMinutes: 10, startsAt: time(earlier.plan.departureAt, -5) });
  h.clock.now = new Date('2026-07-11T12:00:00Z');
  assert.ok(Date.parse(earlier.plan.departureAt) < h.clock.now.getTime());
  assert.ok(h.clock.now.getTime() < Date.parse(later.plan.departureAt));
  const ended = await h.end(delay);
  const historical = effect('delayed', [ended], 10);
  await assertDisSetup(h.pool, [{ plan: earlier.plan, view: historical }, { plan: later.plan, view: scheduled }]);
  assertDetail(await h.get(later.path), later.plan, scheduled);
  assertDetail(await h.get(earlier.path), earlier.plan, historical);
});

scenario('NET-14 I: should include the start and exclude the end when evaluating the departure (NET AC-21; DIS AC-17/18)', async (h) => {
  const earlier = await h.concrete();
  const boundary = await h.concrete(second);
  const later = await h.concrete('2026-07-14');
  const finite = await h.register({
    type: 'delay', tripIds: [schedule], delayMinutes: 10,
    startsAt: earlier.plan.departureAt, endsAt: boundary.plan.departureAt,
  });
  const open = await h.register({
    type: 'closure', stopIds: [portagem], startsAt: time(boundary.plan.departureAt, 1),
  });
  const firstView = effect('delayed', [finite], 10);
  const lastView = effect('diverted', [open], null, [portagem]);
  await assertDisSetup(h.pool, [
    { plan: earlier.plan, view: firstView }, { plan: boundary.plan, view: scheduled }, { plan: later.plan, view: lastView },
  ]);
  assertDetail(await h.get(boundary.path), boundary.plan, scheduled);
  const firstResponse = await h.get(earlier.path);
  const lastResponse = await h.get(later.path);
  assert.deepEqual([firstResponse.body.effectiveView, lastResponse.body.effectiveView], [firstView, lastView]);
  assertDetail(firstResponse, earlier.plan, firstView);
  assertDetail(lastResponse, later.plan, lastView);
});

scenario('NET-14 J: should distinguish effects when a recurring schedule has two service dates (NET AC-21; DIS AC-36)', async (h) => {
  const firstPlan = (await h.concrete()).plan;
  const secondPlan = (await h.concrete(second)).plan;
  assert.equal(firstPlan.scheduleId, secondPlan.scheduleId);
  assert.notEqual(firstPlan.id, secondPlan.id);
  const delay = await h.register({ type: 'delay', tripIds: [schedule], delayMinutes: 10, ...windowAround(firstPlan) });
  const view = effect('delayed', [delay], 10);
  await assertDisSetup(h.pool, [{ plan: firstPlan, view }, { plan: secondPlan, view: scheduled }]);
  const a = await h.get(bySchedule(first));
  assertDetail(await h.get(bySchedule(second)), secondPlan, scheduled);
  const repeated = await h.get(bySchedule(first));
  assert.deepEqual(repeated.body, a.body);
  assertDetail(a, firstPlan, view);
});

function assertProblem(response: ApiResponse, status: number, type: string, path: string) {
  assert.equal(response.status, status);
  assert.match(response.headers.get('content-type') ?? '', /^application\/problem\+json\b/);
  assert.equal(response.body.status, status);
  assert.equal(response.body.type, 'https://metroisjustabus.example/problems/' + type);
  assert.equal(response.body.instance, '/api' + path);
  assert.ok(typeof response.body.title === 'string' && response.body.title.length > 0);
  if (status === 503) assert.match(response.headers.get('retry-after') ?? '', /^[1-9]\d*$/);
  if (status >= 500) assert.doesNotMatch(JSON.stringify(response.body), /NET14_PRIVATE|fail_trip_lookup|SQLSTATE/i);
}

scenario('NET-14 K: should preserve Problem Details when input, resources or PostgreSQL fail (NET AC-06/13)', async (h) => {
  const { path } = await h.concrete();
  const problems = [
    [byTrip('bad'), 400, 'invalid-id'],
    [bySchedule(first, 'bad'), 400, 'invalid-id'],
    [bySchedule('2026-02-30'), 400, 'invalid-date'],
    [byTrip(missing), 404, 'trip-not-found'],
    [bySchedule(first, missing), 404, 'schedule-occurrence-not-found'],
    [bySchedule('2026-07-11'), 404, 'schedule-occurrence-not-found'],
  ] as const;
  for (const [url, status, type] of problems) assertProblem(await h.get(url), status, type, url);

  // NET-10 D injects PostgreSQL failures using a view and a volatile function.
  await h.pool.query('ALTER TABLE trips RENAME TO private_fixture_trips');
  await h.pool.query("CREATE FUNCTION fail_trip_lookup(uuid) RETURNS uuid LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'NET14_PRIVATE'; END $$");
  await h.pool.query('CREATE VIEW trips AS SELECT fail_trip_lookup(id) AS id, schedule_id, line_id, service_date FROM private_fixture_trips');
  for (const url of [path, bySchedule(first)]) assertProblem(await h.get(url), 500, 'internal-error', url);
  await h.pool.query("CREATE OR REPLACE FUNCTION fail_trip_lookup(uuid) RETURNS uuid LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'NET14_PRIVATE' USING ERRCODE = '57P03'; END $$");
  for (const url of [path, bySchedule(first)]) assertProblem(await h.get(url), 503, 'service-unavailable', url);
});

async function counts(pool: Pool, tables: string[]) {
  return Promise.all(tables.map(async (table) => (await pool.query('SELECT count(*)::int AS n FROM ' + table)).rows[0].n));
}

async function snapshot(pool: Pool, tables: string[]) {
  return Promise.all(tables.map(async (table) =>
    (await pool.query('SELECT to_jsonb(row_data) AS data FROM ' + table + ' row_data ORDER BY id')).rows));
}

// As in NET-10, count attempted writes even if the transaction is rolled back or the error is caught.
async function guardWrites(pool: Pool, tables: string[], name = 'net14') {
  const sequence = name + '_write_attempt';
  await pool.query('CREATE SEQUENCE ' + sequence);
  await pool.query('CREATE FUNCTION ' + name + '_reject_write() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN '
    + "PERFORM nextval('" + sequence + "'); RAISE EXCEPTION 'NET-14 forbids % on %', TG_OP, TG_TABLE_NAME; END $$");
  for (const table of tables) {
    await pool.query('CREATE TRIGGER ' + name + '_reject_write BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON ' + table
      + ' FOR EACH STATEMENT EXECUTE FUNCTION ' + name + '_reject_write()');
  }
  return async () => {
    assert.deepEqual((await pool.query('SELECT is_called FROM ' + sequence)).rows, [{ is_called: false }]);
  };
}

async function observeConcreteWrites(pool: Pool) {
  await pool.query(
    'CREATE FUNCTION net14_count_concrete_writes() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN '
    + 'PERFORM nextval(TG_ARGV[0]::regclass); RETURN NULL; END $$',
  );
  for (const table of concreteTables) {
    const sequence = 'net14_attempts_' + table;
    await pool.query('CREATE SEQUENCE ' + sequence);
    await pool.query('CREATE TRIGGER net14_count_concrete_writes BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON ' + table
      + " FOR EACH STATEMENT EXECUTE FUNCTION net14_count_concrete_writes('" + sequence + "')");
  }
  return async () => {
    for (const table of concreteTables) {
      const { rows } = await pool.query('SELECT last_value::int, is_called FROM net14_attempts_' + table);
      assert.deepEqual(rows, [{ last_value: 1, is_called: true }], 'one concrete write statement for ' + table);
    }
  };
}

scenario('NET-14 L: should write only the initial concrete plan when reading effective details (NET AC-16/21)', async (h) => {
  const delay = await h.register({
    type: 'delay', tripIds: [schedule], delayMinutes: 10, startsAt: '2026-07-10T03:00:00Z',
  });
  assert.equal(delay.version, 1);
  const protectedBefore = await snapshot(h.pool, protectedTables);
  assert.deepEqual(await counts(h.pool, concreteTables), [0, 0, 0]);
  const noDomainWrites = await guardWrites(h.pool, protectedTables);
  const oneWritePerConcreteTable = await observeConcreteWrites(h.pool);
  const initial = await h.get(bySchedule(first));
  assert.equal(initial.status, 200);
  assert.ok(initial.body.id);
  assert.equal(initial.body.id, initial.body.tripId);
  assert.equal(initial.body.materialized, true);
  assert.deepEqual(await counts(h.pool, concreteTables), [1, 1, 15]);
  assert.deepEqual((await h.pool.query(
    'SELECT t.id, t.schedule_id, t.service_date::text, v.version, v.is_current, v.schedule_version_id'
    + ' FROM trips t JOIN trip_versions v ON v.trip_id = t.id',
  )).rows, [{
    id: initial.body.id, schedule_id: schedule, service_date: first, version: 1, is_current: true, schedule_version_id: uuid(501),
  }]);
  await noDomainWrites();
  await oneWritePerConcreteTable();

  const concreteBefore = await snapshot(h.pool, concreteTables);
  const noConcreteWrites = await guardWrites(h.pool, concreteTables, 'net14_concrete');
  const byId = await h.get(byTrip(initial.body.id));
  const byDate = await h.get(bySchedule(first));
  const predicted = await h.get(bySchedule(forecast));
  assert.equal(byId.status, 200);
  assert.equal(byDate.status, 200);
  assert.deepEqual(byId.body, byDate.body);
  assert.equal(predicted.status, 200);
  assert.deepEqual([predicted.body.id, predicted.body.tripId, predicted.body.materialized], [null, null, false]);
  assert.deepEqual(await snapshot(h.pool, concreteTables), concreteBefore);
  assert.deepEqual(await snapshot(h.pool, protectedTables), protectedBefore);
  await noConcreteWrites();
  await noDomainWrites();
  await oneWritePerConcreteTable();
});
