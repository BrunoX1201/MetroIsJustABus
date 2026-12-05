import assert from 'node:assert/strict';
import { loadEnvFile } from 'node:process';

if (process.env.NODE_ENV === 'production' || process.env.CI) throw new Error('Demonstração reservada ao ambiente local');
loadEnvFile('.env');
if (process.env.DEMO_SEED !== 'true') throw new Error('Define DEMO_SEED=true no .env local');
const base = process.env.FRONTEND_URL ?? 'http://127.0.0.1:8080';
if (!['127.0.0.1', 'localhost'].includes(new URL(base).hostname)) throw new Error('A demonstração só pode usar o website local');
const { DEMO_PASSENGER_EMAIL: email, DEMO_PASSENGER_PASSWORD: password, STAFF_EMAIL: staffEmail, STAFF_PASSWORD: staffPassword } = process.env;
if (!email?.endsWith('@example.test') || !password || password.length < 12 || !staffEmail || !staffPassword) throw new Error('Configura emails e passwords fictícios no .env local');

async function request(path, method = 'GET', body, token, key) {
  const response = await fetch(base + path, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(key ? { 'Idempotency-Key': key } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const result = await response.json();
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}: ${result.title ?? 'pedido falhou'}`);
  return result;
}

try { await request('/api/v1/accounts', 'POST', { email, password }); }
catch (error) { if (!String(error).includes('HTTP 409')) throw error; }
const passenger = await request('/api/v1/sessions', 'POST', { email, password });
const staff = await request('/api/v1/sessions', 'POST', { email: staffEmail, password: staffPassword });
assert.equal(staff.account.role, 'staff');
const catalog = await request('/api/v1/ticket-types');
const single = catalog.items.find((item) => item.code === 'single');
assert.ok(single);
let usableTicket;
for (let index = 1; index <= 100; index += 1) {
  const purchase = await request('/api/v1/ticket-purchases', 'POST', { ticketTypeId: single.id }, passenger.token, `local-demo-single-${String(index).padStart(2, '0')}`);
  const wallet = await request('/api/v1/me/tickets', 'GET', undefined, passenger.token);
  assert.equal(wallet.items.filter((item) => item.id === purchase.ticket.id).length, 1);
  const ticket = wallet.items.find((item) => item.id === purchase.ticket.id);
  if (ticket.remainingJourneys !== 0 && (!ticket.expiresAt || new Date(ticket.expiresAt) > new Date())) { usableTicket = ticket; break; }
}
assert.ok(usableTicket, 'Não foi possível preparar um bilhete utilizável');
await request('/notify/v1/me/subscriptions', 'POST', { targetType: 'line', targetId: 'line-12' }, passenger.token);
const subscriptions = await request('/notify/v1/me/subscriptions', 'GET', undefined, passenger.token);
assert.equal(subscriptions.items.filter((item) => item.targetType === 'line' && item.targetId === 'line-12').length, 1);
const description = 'Demonstração local: trânsito condicionado na linha 12.';
const incidents = await request('/api/v1/operations/disruptions', 'GET', undefined, staff.token);
const existingIncident = incidents.items.find((item) => item.description === description && item.active);
const existingInbox = await request('/notify/v1/me/notifications', 'GET', undefined, passenger.token);
if (!existingInbox.items.some((item) => item.message === description)) {
  if (existingIncident) await request(`/api/v1/disruptions/${existingIncident.id}`, 'PATCH', { description }, staff.token);
  else await request('/api/v1/disruptions', 'POST', { tripId: 'trip-sat-12', type: 'delay', minutes: 6, description, startsAt: new Date(Date.now() - 86400000).toISOString(), endsAt: new Date(Date.now() + 30 * 86400000).toISOString() }, staff.token);
}
const currentIncidents = await request('/api/v1/operations/disruptions', 'GET', undefined, staff.token);
assert.equal(currentIncidents.items.filter((item) => item.description === description && item.active).length, 1);
const serviceDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const trips = await request(`/api/v1/trips?date=${serviceDate}`);
const refusalTicketId = '019d0000-0000-7000-8000-000000000999';
const history = await request('/api/v1/operations/validations', 'GET', undefined, staff.token);
if (!history.items.some((item) => item.ticketId === refusalTicketId)) {
  try {
    const refusal = await request('/validate/v1/validation-attempts', 'POST', { ticketId: refusalTicketId, tripId: trips.trips[0].id, serviceDate, validatorAt: new Date().toISOString() }, staff.token, `local-demo-refusal-${serviceDate.replaceAll('-', '')}`);
    assert.equal(refusal.reason, 'ticket_not_found');
  } catch (error) { if (!String(error).includes('HTTP 409')) throw error; }
}
let notice = false;
for (let index = 0; index < 20; index += 1) {
  const inbox = await request('/notify/v1/me/notifications', 'GET', undefined, passenger.token);
  notice = inbox.items.some((item) => item.message === description);
  if (notice) break;
  await new Promise((resolve) => setTimeout(resolve, 500));
}
if (!notice) throw new Error('Aviso de demonstração ainda não entregue; confirma RabbitMQ e repete o script');
console.log('Demonstração local pronta: bilhete por ativar, validação recusada, linha subscrita, atraso e aviso na caixa.');
