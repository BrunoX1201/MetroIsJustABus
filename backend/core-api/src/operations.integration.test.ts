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
  const email = `operador-${uuidv7()}@example.test`;
  const password = 'ficticio-seguro-123';
  let token = '';
  let disruptionId = '';
  const json = (response: Response) => response.json() as Promise<Record<string, unknown>>;
  const request = (path: string, method: string, body?: unknown, auth = true) => fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });

  test('FR-22: should authorize a staff account and deny anonymous operational writes', async () => {
    const account = await json(await request('/accounts', 'POST', { email, password }, false));
    await pool.query('UPDATE accounts SET role=$1 WHERE id=$2', ['staff', account.id]);
    token = (await json(await request('/sessions', 'POST', { email, password }, false))).token as string;
    const denied = await request('/disruptions', 'POST', {}, false);
    assert.equal(denied.status, 401);
  });
  test('FR-4/6/8/23: should show delay while preserving planned times, then close with history and outbox', async () => {
    const input = { tripId: 'trip-sat-7', type: 'delay', minutes: 7, description: 'Atraso fictício de teste', startsAt: '2026-12-05T00:00:00.000Z', endsAt: '2026-12-06T00:00:00.000Z' };
    const createdResponse = await request('/disruptions', 'POST', input);
    assert.equal(createdResponse.status, 201);
    const created = await json(createdResponse);
    disruptionId = created.id as string;
    const trips = await json(await request('/trips?date=2026-12-05', 'GET'));
    const affected = (trips.trips as { id: string; status: string; passages: { plannedTime: string; predictedTime: string }[] }[]).find((trip) => trip.id === 'trip-sat-7');
    assert.equal(affected?.status, 'delayed');
    assert.equal(affected?.passages[0].plannedTime, '09:12');
    assert.equal(affected?.passages[0].predictedTime, '09:19');
    const changed = await json(await request(`/disruptions/${disruptionId}`, 'PATCH', { minutes: 11 }));
    assert.equal(changed.version, 2);
    assert.equal((await request(`/disruptions/${disruptionId}/close`, 'POST')).status, 200);
    const restored = await json(await request('/trips?date=2026-12-05', 'GET'));
    assert.equal((restored.trips as { id: string; status: string }[]).find((trip) => trip.id === 'trip-sat-7')?.status, 'scheduled');
    const audit = await pool.query('SELECT action FROM operation_audit WHERE entity_id=$1 ORDER BY entity_version', [disruptionId]);
    assert.deepEqual(audit.rows.map((row) => row.action), ['disruption.registered', 'disruption.updated', 'disruption.closed']);
    const outbox = await pool.query('SELECT event_type,payload FROM outbox_events WHERE payload->\'payload\'->>\'id\'=$1', [disruptionId]);
    assert.equal(outbox.rowCount, 3);
    assert.equal(outbox.rows[0].payload.payload.lineId, 'line-7');
    assert.deepEqual(outbox.rows[0].payload.payload.stopIds, ['solum', 'republica', 'universidade', 'portagem']);
    const history = await json(await request(`/operations/audit?entityId=${disruptionId}`, 'GET'));
    assert.equal((history.items as unknown[]).length, 3);
  });
}
