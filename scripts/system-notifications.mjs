import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { connect } from 'amqplib';
import pg from 'pg';

if (process.env.SYSTEM_TEST !== 'true') throw new Error('Set SYSTEM_TEST=true for the disposable system-test stack');
const base = 'http://127.0.0.1:8080';
const password = `test-${randomUUID()}`;
const email = `notificacao-${randomUUID()}@example.test`;
const staffEmail = `operador-${randomUUID()}@example.test`;
const mutedEmail = `silenciado-${randomUUID()}@example.test`;
const coreDb = new pg.Client({ connectionString: process.env.CORE_DATABASE_URL ?? 'postgresql://metro_core:metro_core_dev@127.0.0.1:55432/metro_core' });
await coreDb.connect();
async function call(path, method = 'GET', body, token, prefix = '/api/v1') {
  const response = await fetch(base + prefix + path, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(5000) });
  const result = await response.json();
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${result.title ?? ''}`);
  return result;
}
const compose = (...args) => execFileSync('docker', ['compose', ...args], { stdio: 'ignore' });
const date = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Lisbon' });
let notificationsStopped = false;
try {
  await call('/accounts', 'POST', { email, password });
  await call('/accounts', 'POST', { email: mutedEmail, password });
  const staff = await call('/accounts', 'POST', { email: staffEmail, password });
  await coreDb.query('UPDATE accounts SET role=$1 WHERE id=$2', ['staff', staff.id]);
  const passengerToken = (await call('/sessions', 'POST', { email, password })).token;
  const mutedToken = (await call('/sessions', 'POST', { email: mutedEmail, password })).token;
  const staffToken = (await call('/sessions', 'POST', { email: staffEmail, password })).token;
  const trips = (await call(`/trips?date=${date}`)).trips;
  const trip = trips.find((candidate) => candidate.lineId === 'line-7');
  assert.ok(trip, 'Line 7 has a trip today');
  await call('/me/subscriptions', 'POST', { targetType: 'line', targetId: 'line-7' }, passengerToken, '/notify/v1');
  const invalidTarget = await fetch(base + '/notify/v1/me/subscriptions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${passengerToken}` }, body: JSON.stringify({ targetType: 'line', targetId: 'inexistente' }) });
  assert.equal(invalidTarget.status, 422, 'Missing Core target cannot be subscribed');
  await call('/me/subscriptions', 'POST', { targetType: 'stop', targetId: 'solum' }, mutedToken, '/notify/v1');
  await call('/me/preferences', 'PATCH', { enabled: false }, mutedToken, '/notify/v1');
  compose('stop', 'notification-service'); notificationsStopped = true;
  const start = new Date(`${date}T00:00:00Z`);
  const disruption = await call('/disruptions', 'POST', { tripId: trip.id, type: 'delay', minutes: 6, description: 'Atraso fictício para teste de recuperação', startsAt: start.toISOString(), endsAt: new Date(start.getTime() + 86400000).toISOString() }, staffToken);
  assert.equal((await call('/bus-lines')).lines.length > 0, true, 'Public network works without notifications');
  const affected = (await call(`/trips?date=${date}`)).trips.find((candidate) => candidate.id === trip.id);
  assert.equal(affected.status, 'delayed');
  compose('start', 'notification-service'); notificationsStopped = false;
  let delivered;
  for (let attempt = 0; attempt < 30; attempt++) {
    try { delivered = (await call('/me/notifications', 'GET', undefined, passengerToken, '/notify/v1')).items.find((item) => item.message.includes(disruption.description)); }
    catch { /* Wait for the consumer to restart. */ }
    if (delivered) break;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  assert.ok(delivered, 'Notification delivered after consumer recovery');
  const event = (await coreDb.query("SELECT payload FROM outbox_events WHERE payload->'payload'->>'id'=$1 AND event_type='disruption.registered'", [disruption.id])).rows[0];
  assert.ok(event, 'Committed event in outbox');
  const broker = await connect(process.env.TEST_RABBITMQ_URL ?? 'amqp://metro:metro_dev@127.0.0.1:5672');
  try {
    const channel = await broker.createConfirmChannel();
    channel.publish('metro.events', 'disruption.registered', Buffer.from(JSON.stringify(event.payload)), { persistent: true, messageId: event.payload.eventId });
    await channel.waitForConfirms();
    await channel.close();
  } finally { await broker.close(); }
  await new Promise((resolve) => setTimeout(resolve, 1500));
  const inbox = (await call('/me/notifications', 'GET', undefined, passengerToken, '/notify/v1')).items;
  assert.equal(inbox.filter((item) => item.eventId === event.payload.eventId).length, 1, 'Redelivery creates no duplicate');
  const mutedInbox = (await call('/me/notifications', 'GET', undefined, mutedToken, '/notify/v1')).items;
  assert.equal(mutedInbox.filter((item) => item.eventId === event.payload.eventId).length, 0, 'Disabled preference suppresses delivery');
  const suffix = randomUUID().slice(0, 8);
  const line = await call('/operations/bus-lines', 'POST', { number: `N${suffix}`, name: 'Percurso fictício de sistema', color: '#315baf', stops: [`Origem ${suffix}`, `Destino ${suffix}`] }, staffToken);
  await call('/me/subscriptions', 'POST', { targetType: 'line', targetId: line.id }, passengerToken, '/notify/v1');
  await call(`/operations/schedules/${line.id}/6`, 'PUT', { trips: [{ times: ['09:00', '09:12'] }] }, staffToken);
  let scheduleNotice;
  for (let attempt = 0; attempt < 15; attempt++) {
    scheduleNotice = (await call('/me/notifications', 'GET', undefined, passengerToken, '/notify/v1')).items.find((item) => item.message.includes(`linha N${suffix}`) && item.title === 'Rede atualizada');
    if (scheduleNotice) break;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  assert.ok(scheduleNotice, 'Network schedule change notifies its line subscriber');
  const diversion = await call('/disruptions', 'POST', { tripId: trip.id, type: 'diversion', minutes: 0, description: 'Desvio fictício pela via paralela, mesmas paragens', startsAt: start.toISOString(), endsAt: new Date(start.getTime() + 86400000).toISOString() }, staffToken);
  const diversionOutbox = await coreDb.query("SELECT payload FROM outbox_events WHERE payload->'payload'->>'id'=$1 AND event_type='disruption.registered'", [diversion.id]);
  assert.equal(diversionOutbox.rows[0]?.payload.schemaVersion, 2, 'Diversion uses event schema v2');
  let diversionNotice;
  for (let attempt = 0; attempt < 15; attempt++) {
    diversionNotice = (await call('/me/notifications', 'GET', undefined, passengerToken, '/notify/v1')).items.find((item) => item.title === 'Desvio na viagem');
    if (diversionNotice) break;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  assert.ok(diversionNotice, 'Diversion notifies subscriber without changing stops');
  console.log('system: public read during notification outage, recovery delivery, deduplication, schedule and diversion notices OK');
} finally {
  if (notificationsStopped) compose('start', 'notification-service');
  await coreDb.end();
}
