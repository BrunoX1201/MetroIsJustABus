import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { AddressInfo } from 'node:net';
import { v7 as uuidv7 } from 'uuid';
import { SignJWT } from 'jose';
import { app } from './app.js';
import { closeNetwork, migrateNetwork } from './network.js';

if (process.env.DATABASE_URL && process.env.AUTH_JWT_SECRET) {
  const server = app.listen(0);
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
  before(migrateNetwork);
  after(async () => { await new Promise<void>((resolve) => server.close(() => resolve())); await closeNetwork(); });
  const post = (path: string, body: unknown, headers: Record<string, string> = {}) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const email = `passageiro-${uuidv7()}@example.test`;
  const otherEmail = `outro-${uuidv7()}@example.test`;
  const password = 'ficticio-seguro-123';
  let token = '';
  let otherToken = '';
  let ticketId = '';
  let typeId = '';

  test('FR-18: should register and authenticate fictitious accounts', async () => {
    assert.equal((await post('/accounts', { email, password })).status, 201);
    assert.equal((await post('/accounts', { email: otherEmail, password })).status, 201);
    const login = await post('/sessions', { email, password });
    assert.equal(login.status, 200);
    token = ((await login.json()) as { token: string }).token;
    otherToken = ((await (await post('/sessions', { email: otherEmail, password })).json()) as { token: string }).token;
  });
  test('FR-9/10: should purchase and display the ticket in its owner wallet', async () => {
    const catalog = (await (await fetch(base + '/ticket-types')).json()) as { items: { id: string; code: string }[] };
    assert.ok(catalog.items.length >= 2);
    assert.ok(catalog.items.some((item) => item.code === 'day'));
    typeId = catalog.items.find((item: { code: string }) => item.code === 'single')?.id ?? '';
    assert.ok(typeId);
    const purchase = await post('/ticket-purchases', { ticketTypeId: typeId }, { Authorization: `Bearer ${token}`, 'Idempotency-Key': 'purchase-first' });
    assert.equal(purchase.status, 201);
    const body = (await purchase.json()) as { ticket: { id: string; pricePaidCents: number } };
    ticketId = body.ticket.id;
    assert.equal(body.ticket.pricePaidCents, 200);
    const wallet = (await (await fetch(base + '/me/tickets', { headers: { Authorization: `Bearer ${token}` } })).json()) as { items: { id: string }[] };
    assert.ok(wallet.items.some((ticket: { id: string }) => ticket.id === ticketId));
  });
  test('FR-11: should replay purchase after lost response and reject changed data', async () => {
    const headers = { Authorization: `Bearer ${token}`, 'Idempotency-Key': 'purchase-first' };
    const replay = await post('/ticket-purchases', { ticketTypeId: typeId }, headers);
    assert.equal(replay.status, 201);
    assert.equal(replay.headers.get('Idempotency-Replayed'), 'true');
    assert.equal(((await replay.json()) as { ticket: { id: string } }).ticket.id, ticketId);
    const conflict = await post('/ticket-purchases', { ticketTypeId: '019d0000-0000-7000-8000-000000000002' }, headers);
    assert.equal(conflict.status, 409);
  });
  test('FR-18: should hide tickets across accounts', async () => {
    const headers = { Authorization: `Bearer ${otherToken}` };
    const wallet = (await (await fetch(base + '/me/tickets', { headers })).json()) as { items: unknown[] };
    assert.equal(wallet.items.length, 0);
    assert.equal((await fetch(base + `/me/tickets/${ticketId}`, { headers })).status, 404);
  });
  test('FR-11: should issue one ticket for concurrent requests sharing a key', async () => {
    const headers = { Authorization: `Bearer ${token}`, 'Idempotency-Key': 'purchase-concurrent' };
    const [first, second] = await Promise.all([post('/ticket-purchases', { ticketTypeId: typeId }, headers), post('/ticket-purchases', { ticketTypeId: typeId }, headers)]);
    assert.equal(first.status, 201); assert.equal(second.status, 201);
    assert.equal(((await first.json()) as { ticket: { id: string } }).ticket.id, ((await second.json()) as { ticket: { id: string } }).ticket.id);
  });
  test('FR-11: should scope a key to one passenger', async () => {
    const key = 'purchase-shared';
    const first = await post('/ticket-purchases', { ticketTypeId: typeId }, { Authorization: `Bearer ${token}`, 'Idempotency-Key': key });
    const second = await post('/ticket-purchases', { ticketTypeId: typeId }, { Authorization: `Bearer ${otherToken}`, 'Idempotency-Key': key });
    assert.equal(first.status, 201); assert.equal(second.status, 201);
    assert.notEqual(((await first.json()) as { ticket: { id: string } }).ticket.id, ((await second.json()) as { ticket: { id: string } }).ticket.id);
  });
  test('FR-10/18: should reject unauthenticated and malformed purchases', async () => {
    assert.equal((await post('/ticket-purchases', { ticketTypeId: typeId }, { 'Idempotency-Key': 'purchase-unauthenticated' })).status, 401);
    assert.equal((await post('/ticket-purchases', { ticketTypeId: typeId }, { Authorization: `Bearer ${token}` })).status, 400);
    assert.equal((await post('/ticket-purchases', { ticketTypeId: typeId, passengerId: 'other' }, { Authorization: `Bearer ${token}`, 'Idempotency-Key': 'purchase-invalid' })).status, 400);
  });
  test('FR-22: should reject a valid token without passenger role', async () => {
    const secret = new TextEncoder().encode(process.env.AUTH_JWT_SECRET);
    const staffToken = await new SignJWT({ role: 'staff' }).setProtectedHeader({ alg: 'HS256' }).setSubject(uuidv7()).setIssuedAt().setExpirationTime('15m').sign(secret);
    const response = await post('/ticket-purchases', { ticketTypeId: typeId }, { Authorization: `Bearer ${staffToken}`, 'Idempotency-Key': 'purchase-staff' });
    assert.equal(response.status, 403);
  });
}
