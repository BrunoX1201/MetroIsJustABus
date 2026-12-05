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
  const suffix = uuidv7().slice(-8);
  const json = (response: Response) => response.json() as Promise<Record<string, unknown>>;
  const post = (path: string, method: string, body: unknown, token = '') => fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  const signup = async (email: string) => json(await post('/accounts', 'POST', { email, password }));

  test('FR-9/NFR-7: catálogo operacional versionado preserva snapshot da compra', async () => {
    const passengerEmail = `catalog-p-${suffix}@example.test`;
    const staffEmail = `catalog-s-${suffix}@example.test`;
    await signup(passengerEmail);
    const account = await signup(staffEmail);
    await pool.query("UPDATE accounts SET role='staff' WHERE id=$1", [account.id]);
    const passenger = (await json(await post('/sessions', 'POST', { email: passengerEmail, password }))).token as string;
    const staff = (await json(await post('/sessions', 'POST', { email: staffEmail, password }))).token as string;
    const input = { code: `flex-${suffix}`, name: 'Flexível de teste', description: 'Uma viagem de teste durante noventa minutos.', priceCents: 320, validity: { kind: 'journeys', journeys: 1, durationMinutes: 90 }, onSale: true };
    assert.equal((await post('/operations/ticket-types', 'POST', input, passenger)).status, 403);
    assert.equal((await post('/operations/ticket-types', 'POST', { ...input, validity: { ...input.validity, durationMinutes: 120 } }, staff)).status, 400);
    const createdResponse = await post('/operations/ticket-types', 'POST', input, staff);
    assert.equal(createdResponse.status, 201);
    const created = await json(createdResponse);
    const purchaseResponse = await fetch(base + '/ticket-purchases', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${passenger}`, 'Idempotency-Key': uuidv7() }, body: JSON.stringify({ ticketTypeId: created.id }) });
    assert.equal(purchaseResponse.status, 201);
    const purchase = await json(purchaseResponse);
    const changed = { ...input, priceCents: 400, description: 'Preço revisto sem alterar direitos adquiridos.', expectedVersion: 1 };
    const updated = await post(`/operations/ticket-types/${created.id}`, 'PUT', changed, staff);
    assert.equal(updated.status, 200);
    assert.equal((await json(updated)).version, 2);
    assert.equal((await post(`/operations/ticket-types/${created.id}`, 'PUT', changed, staff)).status, 409);
    const wallet = await json(await fetch(base + '/me/tickets', { headers: { Authorization: `Bearer ${passenger}` } }));
    const ticket = (wallet.items as { id: string; pricePaidCents: number; ticketTypeVersion: number; description: string }[]).find((item) => item.id === (purchase.ticket as { id: string }).id)!;
    assert.equal(ticket.pricePaidCents, 320);
    assert.equal(ticket.ticketTypeVersion, 1);
    assert.equal(ticket.description, input.description);
    const retired = await post(`/operations/ticket-types/${created.id}`, 'PUT', { ...changed, expectedVersion: 2, onSale: false }, staff);
    assert.equal(retired.status, 200);
    const current = await json(await fetch(base + '/ticket-types'));
    assert.equal((current.items as { id: string }[]).some((item) => item.id === created.id), false);
    const rejectedPurchase = await fetch(base + '/ticket-purchases', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${passenger}`, 'Idempotency-Key': uuidv7() }, body: JSON.stringify({ ticketTypeId: created.id }) });
    assert.equal(rejectedPurchase.status, 422);
    const audits = await pool.query("SELECT count(*)::int AS count FROM operation_audit WHERE entity_id=$1 AND action LIKE 'ticket-type.%'", [created.id]);
    assert.equal(audits.rows[0].count, 3);
  });
}
