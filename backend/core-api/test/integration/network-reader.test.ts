/**
 * The eight reads of disruptions design §4.3 over the network tables and the Metrobus seed (R-21).
 * Seed installed at 2026-12-10T12:00Z, so version 1 of every schedule is in force from 2026-12-09.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { installNetworkSeed } from '../../src/modules/network/network-seed.js';
import { networkReader as net } from '../../src/modules/network/network.reader.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';

const connectionString = process.env.TEST_DATABASE_URL;
const skip = !connectionString && !process.env.CI ? 'Set TEST_DATABASE_URL to run PostgreSQL integration tests' : false;

const id = (suffix: number) => `01900000-0000-7000-8000-${String(suffix).padStart(12, '0')}`;
const U1 = id(101);
const U2 = id(102);
const U3 = id(103);
const S2 = id(105);
const stop = (number: number) => id(200 + number);
const T = id(401); // u1-DU-0-854, weekday, 05:05:00, Coimbra B → Vale das Flores
const T_U2 = id(403); // u2-DU-0-619
const U1_PS = [273, 272, 271, 270, 269, 233, 234, 235, 236, 237, 238, 239, 240, 241, 242].map(stop);
const utc = (iso: string) => new Date(iso);

let db: TestDatabase;

before(async () => {
  if (skip) return;
  db = await createTestDatabase(connectionString!, 'netread');
  await installNetworkSeed(db.pool, {
    sourceDirectory: fileURLToPath(new URL('../../seed/metrobus/', import.meta.url)),
    now: () => utc('2026-12-10T12:00:00Z'),
  });
});

after(async () => {
  if (db) await db.drop();
});

test('findLines, findStops and findTrips return the labels of existing ids only', { skip }, async () => {
  assert.deepEqual(await net.findLines(db.pool, [U1, id(999)]), [{ id: U1, code: 'U1' }]);
  assert.deepEqual(await net.findStops(db.pool, [stop(273)]), [{ id: stop(273), name: 'Coimbra B' }]);
  assert.deepEqual(await net.findTrips(db.pool, [T, id(998)]), [
    { id: T, lineId: U1, dayType: 'weekday', departureLocalTime: '05:05:00', dayOffset: 0, finalDestination: 'Vale das Flores' },
  ]);
});

test('lineStopIds, tripsOfLine and tripsServingStop', { skip }, async () => {
  const u1Stops = await net.lineStopIds(db.pool, U1);
  assert.equal(new Set(u1Stops).size, u1Stops.length, 'distinct stops');
  assert.deepEqual(u1Stops.slice(0, 15), U1_PS, 'line order: first pattern of P-S');
  assert.ok(!u1Stops.includes(stop(229)), 'República (desc) is not on U1');

  const u1Trips = await net.tripsOfLine(db.pool, U1);
  assert.equal(u1Trips.length, 279);
  assert.ok(u1Trips.includes(T));

  const serving = await net.tripsServingStop(db.pool, stop(229));
  assert.ok(serving.some((s) => s.scheduleId === T_U2 && s.lineId === U2));
  assert.ok(serving.every((s) => [U2, U3, S2].includes(s.lineId)));
});

test('occurrences: weekday schedule on a Monday, none on Sunday nor before the vigency', { skip }, async () => {
  assert.deepEqual(await net.occurrences(db.pool, [T], utc('2026-12-14T00:00:00Z'), utc('2026-12-15T00:00:00Z')), [
    { scheduleId: T, serviceDate: '2026-12-14', departureAt: utc('2026-12-14T05:05:00Z'), stopIds: U1_PS },
  ]);
  assert.deepEqual(await net.occurrences(db.pool, [T], utc('2026-12-13T00:00:00Z'), utc('2026-12-14T00:00:00Z')), []);
  assert.deepEqual(await net.occurrences(db.pool, [T], utc('2026-12-07T00:00:00Z'), utc('2026-12-09T00:00:00Z')), []);
  // `to` is exclusive.
  assert.deepEqual(await net.occurrences(db.pool, [T], utc('2026-12-14T00:00:00Z'), utc('2026-12-14T05:05:00Z')), []);
});

test('routesInInterval: weekday route in an open interval, none on a weekend or before the vigency', { skip }, async () => {
  assert.deepEqual(await net.routesInInterval(db.pool, [T], utc('2026-12-14T00:00:00Z'), null), [{ scheduleId: T, stopIds: U1_PS }]);
  assert.deepEqual(await net.routesInInterval(db.pool, [T], utc('2026-12-12T00:00:00Z'), utc('2026-12-14T00:00:00Z')), []);
  assert.deepEqual(await net.routesInInterval(db.pool, [T], utc('2026-11-01T00:00:00Z'), utc('2026-12-09T00:00:00Z')), []);
});

test('a persisted plan prevails over the published version for its service date (DD-13)', { skip }, async () => {
  const short = [stop(273), stop(242)];
  await db.pool.query(`
    INSERT INTO trips (id, line_id, schedule_id, service_date) VALUES ($1, $2, $3, '2026-12-15');
    INSERT INTO trip_versions (id, trip_id, schedule_version_id, line_id, schedule_id, version, service_date, is_current)
      VALUES ($4, $1, $5, $2, $3, 1, '2026-12-15', true);
    INSERT INTO trip_stop_times (id, trip_version_id, stop_id, position, planned_at) VALUES
      ($6, $4, $7, 1, '2026-12-15T06:00:00Z'), ($8, $4, $9, 2, '2026-12-15T06:30:00Z');`
    .replace(/\$(\d+)/g, (_, n) => `'${[id(900001), U1, T, id(900002), id(501), id(900003), short[0], id(900004), short[1]][Number(n) - 1]}'`));

  assert.deepEqual(await net.occurrences(db.pool, [T], utc('2026-12-15T00:00:00Z'), utc('2026-12-16T00:00:00Z')), [
    { scheduleId: T, serviceDate: '2026-12-15', departureAt: utc('2026-12-15T06:00:00Z'), stopIds: short },
  ]);
  const routes = await net.routesInInterval(db.pool, [T], utc('2026-12-14T00:00:00Z'), utc('2026-12-24T00:00:00Z'));
  assert.deepEqual(new Set(routes.map((r) => r.stopIds.join())), new Set([U1_PS.join(), short.join()]));
  // Only its own date: a route of a persisted plan outside the interval does not count.
  assert.deepEqual(await net.routesInInterval(db.pool, [T], utc('2026-12-16T00:00:00Z'), utc('2026-12-24T00:00:00Z')), [
    { scheduleId: T, stopIds: U1_PS },
  ]);
});

test('a later published version applies from its effective date (DD-13)', { skip }, async () => {
  const v2 = [stop(273), stop(233), stop(242)];
  await db.pool.query(`
    INSERT INTO schedule_versions (id, schedule_id, line_id, direction, final_destination, version, day_variant, time_zone, effective_from, published_at)
      VALUES ('${id(900010)}', '${T}', '${U1}', 'P-S', 'Vale das Flores', 2, 'weekday', 'Europe/Lisbon', '2027-01-04', '2026-12-10T13:00:00Z');
    INSERT INTO schedule_stop_times (id, schedule_version_id, stop_id, position, local_time, day_offset) VALUES
      ('${id(900011)}', '${id(900010)}', '${v2[0]}', 1, '07:00:00', 0),
      ('${id(900012)}', '${id(900010)}', '${v2[1]}', 2, '07:10:00', 0),
      ('${id(900013)}', '${id(900010)}', '${v2[2]}', 3, '07:20:00', 0);`);

  assert.deepEqual(await net.occurrences(db.pool, [T], utc('2027-01-04T00:00:00Z'), utc('2027-01-05T00:00:00Z')), [
    { scheduleId: T, serviceDate: '2027-01-04', departureAt: utc('2027-01-04T07:00:00Z'), stopIds: v2 },
  ]);
  const open = await net.routesInInterval(db.pool, [T], utc('2026-12-16T00:00:00Z'), null);
  assert.deepEqual(new Set(open.map((r) => r.stopIds.join())), new Set([U1_PS.join(), v2.join()]));
  // From the new version on, version 1 no longer applies.
  assert.deepEqual(await net.routesInInterval(db.pool, [T], utc('2027-01-04T00:00:00Z'), null), [{ scheduleId: T, stopIds: v2 }]);
  // Labels: the version in force now (2026-12), not the future one.
  assert.equal((await net.findTrips(db.pool, [T]))[0].departureLocalTime, '05:05:00');
});

test('summer time: departure converted with Europe/Lisbon (DV-11)', { skip }, async () => {
  const [occurrence] = await net.occurrences(db.pool, [T_U2], utc('2027-07-05T00:00:00Z'), utc('2027-07-06T00:00:00Z'));
  assert.equal(occurrence.serviceDate, '2027-07-05');
  const [label] = await net.findTrips(db.pool, [T_U2]);
  const [h, m, s] = label.departureLocalTime.split(':').map(Number);
  assert.equal(occurrence.departureAt.getTime(), Date.UTC(2027, 6, 5, h - 1, m, s), 'UTC+1 in July');
});
