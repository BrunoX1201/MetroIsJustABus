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
  const password = 'ficticio-seguro-123';
  const email = `validacao-${uuidv7()}@example.test`;
  let token = '';
  let ticketId = '';
  let tripId = '';
  let serviceDate = '';
  const json = (response: Response) => response.json() as Promise<Record<string, unknown>>;
  const post = (path: string, body: unknown, key?: string, bearer = token) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}), ...(key ? { 'Idempotency-Key': key } : {}) }, body: JSON.stringify(body) });

  test('FR-12/13/14/16: concorrência no último direito, retry e ocupação sem duplicados', async () => {
    const account = await json(await post('/accounts', { email, password }, undefined, ''));
    const passengerToken = (await json(await post('/sessions', { email, password }, undefined, ''))).token as string;
    const staffEmail = `operador-${uuidv7()}@example.test`;
    const operator = await json(await post('/accounts', { email: staffEmail, password }, undefined, ''));
    await pool.query("UPDATE accounts SET role='staff' WHERE id=$1", [operator.id]);
    token = (await json(await post('/sessions', { email: staffEmail, password }, undefined, ''))).token as string;
    const types = await json(await fetch(base + '/ticket-types'));
    const single = (types.items as { id: string; code: string }[]).find((item) => item.code === 'single')!;
    const purchase = await json(await post('/ticket-purchases', { ticketTypeId: single.id }, uuidv7(), passengerToken));
    ticketId = (purchase.ticket as { id: string }).id;
    serviceDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const trips = await json(await fetch(`${base}/trips?date=${serviceDate}`));
    tripId = (trips.trips as { id: string }[])[0].id;
    const body = { ticketId, tripId, serviceDate, validatorAt: new Date().toISOString() };
    assert.equal((await post('/validation-attempts', body, uuidv7(), passengerToken)).status, 403);
    const firstKey = uuidv7();
    const secondKey = uuidv7();
    const [first, second] = await Promise.all([post('/validation-attempts', body, firstKey), post('/validation-attempts', body, secondKey)]);
    assert.equal(first.status, 200); assert.equal(second.status, 200);
    const decisions = [await json(first), await json(second)];
    assert.deepEqual(decisions.map((item) => item.decision).sort(), ['accepted', 'rejected']);
    const retry = await post('/validation-attempts', body, firstKey);
    assert.equal(retry.headers.get('Idempotency-Replayed'), 'true');
    assert.deepEqual(await json(retry), decisions[0]);
    assert.equal((await post('/validation-attempts', { ...body, ticketId: uuidv7() }, firstKey)).status, 409);
    const occupancy = await json(await fetch(`${base}/trips/${tripId}/occupancy?date=${serviceDate}`));
    const saved = await pool.query("SELECT count(*)::int AS accepted FROM validations WHERE ticket_id=$1 AND decision='accepted'", [ticketId]);
    assert.equal(saved.rows[0].accepted, 1);
    assert.ok((occupancy.accepted as number) >= 1);
    const wallet = await json(await fetch(base + '/me/tickets', { headers: { Authorization: `Bearer ${passengerToken}` } }));
    assert.equal((wallet.items as { id: string; remainingJourneys: number }[]).find((item) => item.id === ticketId)?.remainingJourneys, 0);
    assert.equal(account.role, 'passenger');
  });

  test('Q-06: hora fora dos cinco minutos recusa sem consumo', async () => {
    const body = { ticketId, tripId, serviceDate, validatorAt: new Date(Date.now() - 6 * 60_000).toISOString() };
    const result = await json(await post('/validation-attempts', body, uuidv7()));
    assert.equal(result.reason, 'clock_outside_tolerance');
  });
}
