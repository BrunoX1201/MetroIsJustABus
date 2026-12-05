import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';

if (process.env.SYSTEM_TEST !== 'true') throw new Error('SYSTEM_TEST=true required');
const base = process.env.FRONTEND_URL ?? 'http://127.0.0.1:8080';
const db = new pg.Client({ connectionString: process.env.CORE_DATABASE_URL ?? 'postgresql://metro_core:metro_core_dev@127.0.0.1:55432/metro_core' });
await db.connect();
const password = `Teste-${randomUUID()}-seguro`;
async function request(path, method = 'GET', body, token, key) {
  const response = await fetch(base + path, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(key ? { 'Idempotency-Key': key } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, replayed: response.headers.get('Idempotency-Replayed'), body: await response.json() };
}
try {
  const passenger = await request('/api/v1/accounts', 'POST', { email: `passageiro-${randomUUID()}@example.test`, password });
  assert.equal(passenger.status, 201);
  const operatorEmail = `operador-${randomUUID()}@example.test`;
  const operator = await request('/api/v1/accounts', 'POST', { email: operatorEmail, password });
  assert.equal(operator.status, 201);
  await db.query("UPDATE accounts SET role='staff' WHERE id=$1", [operator.body.id]);
  const passengerSession = await request('/api/v1/sessions', 'POST', { email: passenger.body.email, password });
  const operatorSession = await request('/api/v1/sessions', 'POST', { email: operatorEmail, password });
  assert.equal(passengerSession.status, 200); assert.equal(operatorSession.status, 200);
  const types = await request('/api/v1/ticket-types');
  const single = types.body.items.find((item) => item.code === 'single');
  assert.equal(single.validity.durationMinutes, 90);
  const purchaseKey = randomUUID();
  const firstPurchase = await request('/api/v1/ticket-purchases', 'POST', { ticketTypeId: single.id }, passengerSession.body.token, purchaseKey);
  assert.equal(firstPurchase.status, 201);
  // Ignorar a primeira resposta simula a perda depois do commit.
  const recoveredPurchase = await request('/api/v1/ticket-purchases', 'POST', { ticketTypeId: single.id }, passengerSession.body.token, purchaseKey);
  assert.equal(recoveredPurchase.replayed, 'true');
  assert.deepEqual(recoveredPurchase.body, firstPurchase.body);
  const wallet = await request('/api/v1/me/tickets', 'GET', undefined, passengerSession.body.token);
  assert.equal(wallet.body.items.filter((item) => item.id === firstPurchase.body.ticket.id).length, 1);
  const serviceDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const trips = await request(`/api/v1/trips?date=${serviceDate}`);
  const tripId = trips.body.trips[0].id;
  const attempt = { ticketId: firstPurchase.body.ticket.id, tripId, serviceDate, validatorAt: new Date().toISOString() };
  assert.equal((await request('/validate/v1/validation-attempts', 'POST', attempt, passengerSession.body.token, randomUUID())).status, 403);
  const validationKey = randomUUID();
  const firstValidation = await request('/validate/v1/validation-attempts', 'POST', attempt, operatorSession.body.token, validationKey);
  assert.equal(firstValidation.status, 200);
  assert.equal(firstValidation.body.decision, 'accepted');
  const retried = await request('/validate/v1/validation-attempts', 'POST', attempt, operatorSession.body.token, validationKey);
  assert.equal(retried.replayed, 'true');
  assert.deepEqual(retried.body, firstValidation.body);
  const exhausted = await request('/validate/v1/validation-attempts', 'POST', attempt, operatorSession.body.token, randomUUID());
  assert.equal(exhausted.body.reason, 'exhausted');
  const occupancy = await request(`/api/v1/trips/${tripId}/occupancy?date=${serviceDate}`);
  assert.ok(occupancy.body.accepted >= 1);
  const usage = await request(`/api/v1/operations/ticket-usage/${attempt.ticketId}`, 'GET', undefined, operatorSession.body.token);
  assert.equal(usage.body.validations.filter((item) => item.decision === 'accepted').length, 1);
  console.log('Sistema: compra recuperada, carteira, autorização, validação, retry, direito esgotado e ocupação OK');
} finally { await db.end(); }
