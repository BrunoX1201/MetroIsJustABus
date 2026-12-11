import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';

const host = process.env.FRONTEND_BIND_ADDRESS && process.env.FRONTEND_BIND_ADDRESS !== '0.0.0.0'
  ? process.env.FRONTEND_BIND_ADDRESS : '127.0.0.1';
const base = (process.env.E2E_BASE_URL ?? `http://${host}:8080`).replace(/\/$/, '');

async function request(path, { status = 200, method = 'GET', token, key, body } = {}) {
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (key) headers['Idempotency-Key'] = key;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(base + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  assert.equal(response.status, status,
    `${method} ${path}: expected HTTP ${status}, got ${response.status}`);
  const data = status === 204 ? undefined : await response.json();
  return { response, data };
}

const email = `metro-e2e-${randomUUID()}@example.com`;
const password = randomBytes(18).toString('base64url');
const { data: registration } = await request('/api/v1/auth/register', {
  method: 'POST', status: 201, body: { email, password },
});
assert.equal(registration.email, email);
assert.equal(registration.role, 'passenger');

const { data: login } = await request('/api/v1/auth/login', {
  method: 'POST', body: { email, password },
});
assert.equal(login.tokenType, 'Bearer');
assert.ok(login.accessToken);
const token = login.accessToken;
const { data: profile } = await request('/api/v1/me', { token });
assert.equal(profile.accountId, registration.accountId);

const { data: ticketTypes } = await request('/api/v1/ticket-types');
assert.ok(Array.isArray(ticketTypes.items) && ticketTypes.items.length > 0);
const { data: emptyWallet } = await request('/api/v1/me/tickets', { token });
assert.deepEqual(emptyWallet.items, []);

const intent = randomUUID().replaceAll('-', '');
const purchaseBody = { ticketTypeId: ticketTypes.items[0].id };
const { data: first } = await request('/api/v1/ticket-purchases', {
  token, key: intent, method: 'POST', status: 201, body: purchaseBody,
});
assert.ok(first.purchaseId && first.ticket.id);
const replay = await request('/api/v1/ticket-purchases', {
  token, key: intent, method: 'POST', status: 201, body: purchaseBody,
});
assert.equal(replay.response.headers.get('Idempotency-Replayed'), 'true');
assert.equal(replay.data.ticket.id, first.ticket.id, 'Retry must not create another ticket');
const { data: wallet } = await request('/api/v1/me/tickets', { token });
assert.equal(wallet.items.length, 1);
assert.equal(wallet.items[0].id, first.ticket.id);

const { data: preferences } = await request('/api/notifications/v1/preferences', { token });
assert.deepEqual(preferences, { delay: true, cancellation: true, diversion: true, closure: true });
const { data: lines } = await request('/api/v1/lines');
assert.ok(Array.isArray(lines) && lines.length > 0, 'Notifications require the network catalogue');

const subKey = randomUUID().replaceAll('-', '');
const subBody = { targetType: 'line', targetId: lines[0].id };
const { data: subscribed } = await request('/api/notifications/v1/subscriptions', {
  token, key: subKey, method: 'POST', status: 201, body: subBody,
});
assert.ok(subscribed.id);
const subscribedReplay = await request('/api/notifications/v1/subscriptions', {
  token, key: subKey, method: 'POST', status: 201, body: subBody,
});
assert.equal(subscribedReplay.data.id, subscribed.id);
const { data: subscriptions } = await request('/api/notifications/v1/subscriptions', { token });
assert.equal(subscriptions.items.length, 1);
await request(`/api/notifications/v1/subscriptions/${subscribed.id}`, {
  token, method: 'DELETE', status: 204,
});
const { data: remaining } = await request('/api/notifications/v1/subscriptions', { token });
assert.deepEqual(remaining.items, []);

console.log('P-4 passenger E2E: signup, login, purchase, replay, wallet and subscriptions OK');
