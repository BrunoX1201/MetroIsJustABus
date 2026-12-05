import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { AddressInfo } from 'node:net';
import { v7 as uuidv7 } from 'uuid';
import { app } from './app.js';
import { closeNetwork, migrateNetwork, pool } from './network.js';

if (process.env.DATABASE_URL && process.env.AUTH_JWT_SECRET) {
  const server = app.listen(0);
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
  before(migrateNetwork);
  after(async () => { await new Promise<void>((resolve) => server.close(() => resolve())); await closeNetwork(); });
  const suffix = uuidv7().slice(-8);
  const number = `X${suffix}`;
  const email = `rede-${uuidv7()}@example.test`;
  const password = 'ficticio-seguro-123';
  let token = '';
  let lineId = '';
  const post = (path: string, method: string, body: unknown, authorized = true) => fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(authorized ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  const json = (response: Response) => response.json() as Promise<Record<string, unknown>>;

  test('FR-5/22: should create a line with ordered stops only for staff', async () => {
    const account = await json(await post('/accounts', 'POST', { email, password }, false));
    await pool.query('UPDATE accounts SET role=$1 WHERE id=$2', ['staff', account.id]);
    token = (await json(await post('/sessions', 'POST', { email, password }, false))).token as string;
    const input = { number, name: 'Percurso fictício de teste', color: '#315baf', stops: [`Origem ${suffix}`, `Destino ${suffix}`] };
    assert.equal((await post('/operations/bus-lines', 'POST', input, false)).status, 401);
    const created = await post('/operations/bus-lines', 'POST', input);
    assert.equal(created.status, 201);
    lineId = (await json(created)).id as string;
    const publicLines = await json(await fetch(base + '/bus-lines'));
    const line = (publicLines.lines as { id: string; stops: { name: string }[] }[]).find((candidate) => candidate.id === lineId);
    assert.deepEqual(line?.stops.map((stop) => stop.name), input.stops);
  });
  test('FR-5/23: should version schedules while retaining earlier trips', async () => {
    const first = await post(`/operations/schedules/${lineId}/6`, 'PUT', { trips: [{ times: ['09:00', '09:12'] }] });
    assert.equal(first.status, 200);
    assert.equal((await json(first)).version, 1);
    const second = await post(`/operations/schedules/${lineId}/6`, 'PUT', { trips: [{ times: ['10:00', '10:12'] }] });
    assert.equal(second.status, 200);
    assert.equal((await json(second)).version, 2);
    const trips = await json(await fetch(`${base}/trips?date=2026-12-05&lineId=${lineId}`));
    assert.deepEqual((trips.trips as { passages: { plannedTime: string }[] }[]).map((trip) => trip.passages[0].plannedTime), ['10:00']);
    const saved = await pool.query('SELECT version,active FROM schedules WHERE line_id=$1 ORDER BY version', [lineId]);
    assert.deepEqual(saved.rows, [{ version: 1, active: false }, { version: 2, active: true }]);
    const history = await json(await fetch(`${base}/operations/network-history/${lineId}`, { headers: { Authorization: `Bearer ${token}` } }));
    assert.equal((history.items as unknown[]).length, 3);
  });
  test('FR-5/23: should update line while preserving historical plans and events', async () => {
    const input = { number, name: 'Percurso alterado de teste', color: '#285eaa', stops: [`Origem ${suffix}`, `Intermédia ${suffix}`, `Destino ${suffix}`] };
    const updated = await post(`/operations/bus-lines/${lineId}`, 'PUT', input);
    assert.equal(updated.status, 200);
    assert.equal((await json(updated)).version, 2);
    const old = await pool.query('SELECT count(*)::int AS count FROM trips t JOIN schedules s ON s.id=t.schedule_id WHERE s.line_id=$1', [lineId]);
    assert.equal(old.rows[0].count, 2);
    const outbox = await pool.query("SELECT payload FROM outbox_events WHERE event_type='network.changed' AND payload->'payload'->>'lineId'=$1", [lineId]);
    assert.equal(outbox.rowCount, 4);
  });
}
