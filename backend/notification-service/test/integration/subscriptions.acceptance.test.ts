/**
 * HTTP acceptance tests of `notifications` (TASK-NOT-05): one test per AC of
 * `.ai/sdd/specs/notifications/requirements.md` §7 that goes through the API (AC-01..AC-05, AC-12,
 * AC-15, AC-18, AC-23..AC-27), with a real PostgreSQL. The parts of AC-04, AC-12, AC-15 and AC-18
 * that need an event use the consumer, with a real RabbitMQ.
 *
 * Paths are the ones the service mounts (`/v1/...`); the browser reaches them under
 * `/api/notifications`.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Server } from 'node:http';
import { after, before, beforeEach, test } from 'node:test';
import { configureAuth, loadAuthConfig, signTestToken } from '@metro/shared/auth';
import { configureProblem } from '@metro/shared/problem';
import { assertTopology, connect, publish, type EventEnvelope } from '@metro/shared/events';
import type { ChannelModel, ConfirmChannel } from 'amqplib';
import { v7 as uuidv7 } from 'uuid';
import { createApp } from '../../src/app.js';
import { createPool } from '../../src/infra/db.js';
import { startDisruptionEventsConsumer, type DisruptionEventsConsumer } from '../../src/modules/disruption-events/consumer.js';
import { createTestDatabase, waitFor, type TestDatabase } from '../support/database.js';

const secret = randomBytes(32).toString('hex');
process.env.AUTH_JWT_SECRET ??= secret;

const databaseUrl = process.env.TEST_DATABASE_URL;
const amqpUrl = process.env.TEST_AMQP_URL;
const skip =
  (!databaseUrl || !amqpUrl) && !process.env.CI
    ? 'Set TEST_DATABASE_URL and TEST_AMQP_URL to run the notification-service integration tests'
    : false;

// IDs of the event contract examples (backend/contracts/events/examples).
const L1 = '00000000-0000-0000-0001-000000000001';
const S1 = '00000000-0000-0000-0002-000000000001';
const P1 = '01938a70-0000-7000-8000-0000000000a1';
const P2 = '01938a70-0000-7000-8000-0000000000a2';
const ST1 = '01938a70-0000-7000-8000-0000000000f1';

const examples = new URL('../../../contracts/events/examples/', import.meta.url);
function example(name: string): EventEnvelope {
  return JSON.parse(readFileSync(new URL(name, examples), 'utf8')) as EventEnvelope;
}
const E_reg = example('disruption.registered.v1.example.json');
const E_upd = example('disruption.updated.v1.example.json');
const E_end = example('disruption.ended.v1.example.json');

let db: TestDatabase;
let server: Server;
let baseUrl: string;
let connection: ChannelModel;
let publisher: ConfirmChannel;
let consumer: DisruptionEventsConsumer;
const queue = `notification-service-test.subscriptions.${randomUUID()}`;
const tokens: Record<string, string> = {};

before(async () => {
  if (skip) return;
  assert.ok(databaseUrl && amqpUrl, 'TEST_DATABASE_URL and TEST_AMQP_URL are required in CI');
  db = await createTestDatabase(databaseUrl, 'not05http');

  configureAuth(loadAuthConfig(process.env, { serviceToken: 'none' }));
  configureProblem({ publicPathPrefix: '/api/notifications' });
  server = createApp({ pool: db.pool }).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Invalid test address');
  baseUrl = `http://127.0.0.1:${address.port}`;

  connection = await connect(amqpUrl);
  publisher = await connection.createConfirmChannel();
  await assertTopology(publisher);
  consumer = await startDisruptionEventsConsumer({ pool: db.pool, amqpUrl, queue, log: () => undefined });

  tokens.P1 = await signTestToken({ sub: P1, role: 'passenger' });
  tokens.P2 = await signTestToken({ sub: P2, role: 'passenger' });
  tokens.ST1 = await signTestToken({ sub: ST1, role: 'staff' });
});

after(async () => {
  if (skip) return;
  await consumer?.stop();
  if (connection) {
    const admin = await connection.createChannel();
    await admin.deleteQueue(queue).catch(() => undefined);
    await admin.deleteQueue(`${queue}.dlq`).catch(() => undefined);
    await connection.close();
  }
  if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  await db?.drop();
});

beforeEach(async () => {
  if (skip) return;
  await db.reset();
});

interface CallResult {
  status: number;
  headers: Headers;
  body: Record<string, unknown> & { items?: Record<string, unknown>[] };
}

async function call(
  method: string,
  path: string,
  options: { token?: string; key?: string; body?: unknown; base?: string } = {},
): Promise<CallResult> {
  const headers: Record<string, string> = {};
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  if (options.key !== undefined) headers['idempotency-key'] = options.key;
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(`${options.base ?? baseUrl}${path}`, {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const text = await response.text();
  const json = /json/.test(response.headers.get('content-type') ?? '');
  return { status: response.status, headers: response.headers, body: json && text ? JSON.parse(text) : { raw: text } };
}

const subscribe = (token: string, key: string, body: unknown) =>
  call('POST', '/v1/subscriptions', { token, key, body });
const list = (token: string) => call('GET', '/v1/subscriptions', { token });
const inbox = (token: string, query = '') => call('GET', `/v1/notifications${query}`, { token });

async function processed(eventId: string): Promise<boolean> {
  const { rowCount } = await db.pool.query('SELECT 1 FROM processed_events WHERE event_id = $1', [eventId]);
  return rowCount === 1;
}

async function publishAndWait(event: EventEnvelope): Promise<void> {
  await publish(publisher, event);
  await waitFor(() => processed(event.eventId), 10_000, `event ${event.eventId} to be processed`);
}

async function rowCounts() {
  const { rows } = await db.pool.query<{ subscriptions: string; preferences: string }>(
    `SELECT (SELECT count(*) FROM subscriptions) AS subscriptions,
            (SELECT count(*) FROM notification_preferences) AS preferences`,
  );
  return rows[0];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z$/;

test('should create the subscription and list it when a passenger subscribes to a line (AC-01)', { skip }, async () => {
  const created = await subscribe(tokens.P1, 'sub-key-k1', { targetType: 'line', targetId: L1 });

  assert.equal(created.status, 201);
  assert.match(String(created.body.id), UUID);
  assert.equal(created.body.targetType, 'line');
  assert.equal(created.body.targetId, L1);
  assert.match(String(created.body.createdAt), UTC);

  const listed = await list(tokens.P1);
  assert.equal(listed.status, 200);
  assert.deepEqual(listed.body.items, [created.body]);
});

test('should replay the original response or answer 409 already-subscribed when the subscription is repeated (AC-02)', { skip }, async () => {
  const first = await subscribe(tokens.P1, 'sub-key-k1', { targetType: 'line', targetId: L1 });
  const replay = await subscribe(tokens.P1, 'sub-key-k1', { targetType: 'line', targetId: L1 });

  assert.equal(replay.status, 201);
  assert.deepEqual(replay.body, first.body);
  assert.equal(replay.headers.get('idempotency-replayed'), 'true');

  const again = await subscribe(tokens.P1, 'sub-key-k2', { targetType: 'line', targetId: L1 });
  assert.equal(again.status, 409);
  assert.match(again.headers.get('content-type') ?? '', /^application\/problem\+json/);
  assert.match(String(again.body.type), /already-subscribed$/);

  assert.equal((await list(tokens.P1)).body.items?.length, 1);
});

test('should hide and protect a subscription from another passenger (AC-03)', { skip }, async () => {
  const created = await subscribe(tokens.P1, 'sub-key-k1', { targetType: 'line', targetId: L1 });

  const listedByP2 = await list(tokens.P2);
  assert.equal(listedByP2.status, 200);
  assert.deepEqual(listedByP2.body.items, []);

  const deleted = await call('DELETE', `/v1/subscriptions/${created.body.id}`, { token: tokens.P2 });
  assert.equal(deleted.status, 404);
  assert.equal((await list(tokens.P1)).body.items?.length, 1);
});

test('should cancel the subscription and stop notifying when the passenger cancels it (AC-04)', { skip }, async () => {
  const created = await subscribe(tokens.P1, 'sub-key-k1', { targetType: 'line', targetId: L1 });

  const cancelled = await call('DELETE', `/v1/subscriptions/${created.body.id}`, { token: tokens.P1 });
  assert.equal(cancelled.status, 204);
  assert.deepEqual((await list(tokens.P1)).body.items, []);

  await publishAndWait(E_reg);
  assert.deepEqual((await inbox(tokens.P1)).body.items, []);
});

test('should answer 401 without a token, 403 for staff and 400 for invalid subscriptions, with no effects (AC-05)', { skip }, async () => {
  const routes: [string, string, unknown?][] = [
    ['POST', '/v1/subscriptions', { targetType: 'line', targetId: L1 }],
    ['GET', '/v1/subscriptions'],
    ['DELETE', `/v1/subscriptions/${uuidv7()}`],
    ['GET', '/v1/preferences'],
    ['PUT', '/v1/preferences', { delay: false, cancellation: false, diversion: false, closure: false }],
    ['GET', '/v1/notifications'],
  ];

  for (const [method, path, body] of routes) {
    const anonymous = await call(method, path, { key: 'sub-key-k9', body });
    assert.equal(anonymous.status, 401, `${method} ${path} without a token`);
    const staff = await call(method, path, { token: tokens.ST1, key: 'sub-key-k9', body });
    assert.equal(staff.status, 403, `${method} ${path} with a staff token`);
  }

  const invalidBodies = [
    { targetType: 'zone', targetId: L1 },
    { targetType: 'line', targetId: 'abc' },
    { targetType: 'line', targetId: L1, passengerId: P2 },
  ];
  for (const [index, body] of invalidBodies.entries()) {
    const response = await subscribe(tokens.P1, `sub-key-bad-${index}`, body);
    assert.equal(response.status, 400, JSON.stringify(body));
    assert.match(response.headers.get('content-type') ?? '', /^application\/problem\+json/);
  }

  assert.deepEqual(await rowCounts(), { subscriptions: '0', preferences: '0' });
});

test('should not notify for a disabled type and should default every preference to on (AC-12)', { skip }, async () => {
  await subscribe(tokens.P1, 'sub-key-k1', { targetType: 'line', targetId: L1 });
  const preferences = { delay: false, cancellation: true, diversion: true, closure: true };

  const saved = await call('PUT', '/v1/preferences', { token: tokens.P1, body: preferences });
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.body, preferences);

  await publishAndWait(E_reg);
  assert.deepEqual((await inbox(tokens.P1)).body.items, []);

  assert.deepEqual((await call('GET', '/v1/preferences', { token: tokens.P1 })).body, preferences);
  assert.deepEqual((await call('GET', '/v1/preferences', { token: tokens.P2 })).body, {
    delay: true,
    cancellation: true,
    diversion: true,
    closure: true,
  });
});

test('should page the inbox newest first and hide it from other passengers (AC-15)', { skip }, async () => {
  await subscribe(tokens.P1, 'sub-key-k1', { targetType: 'line', targetId: L1 });
  await publishAndWait(E_reg);
  await publishAndWait(E_upd);
  await publishAndWait(E_end);

  const firstPage = await inbox(tokens.P1, '?limit=2');
  assert.equal(firstPage.status, 200);
  assert.deepEqual(firstPage.body.items?.map((item) => item.eventType), ['disruption.ended', 'disruption.updated']);
  assert.equal(typeof firstPage.body.nextCursor, 'string');

  const secondPage = await inbox(tokens.P1, `?limit=2&cursor=${encodeURIComponent(String(firstPage.body.nextCursor))}`);
  assert.equal(secondPage.status, 200);
  assert.deepEqual(secondPage.body.items?.map((item) => item.eventType), ['disruption.registered']);
  assert.equal(secondPage.body.nextCursor, null);

  const item = firstPage.body.items![0];
  assert.deepEqual(Object.keys(item).sort(), [
    'body', 'createdAt', 'disruptionId', 'disruptionType', 'eventType', 'id', 'title', 'version',
  ]);
  assert.equal(item.title, 'Terminou: Atraso de 15 min na linha U1');

  assert.deepEqual((await inbox(tokens.P2)).body.items, []);
});

test('should accept a subscription to an unknown line and never notify it (AC-18)', { skip }, async () => {
  const created = await subscribe(tokens.P1, 'sub-key-k1', { targetType: 'line', targetId: uuidv7() });
  assert.equal(created.status, 201);

  await publishAndWait(E_reg);
  assert.deepEqual((await inbox(tokens.P1)).body.items, []);
});

test('should answer 400 for invalid preferences or inbox queries and keep the preferences (AC-23)', { skip }, async () => {
  const preferences = { delay: true, cancellation: false, diversion: true, closure: true };
  await call('PUT', '/v1/preferences', { token: tokens.P1, body: preferences });

  const bad = [
    await call('PUT', '/v1/preferences', { token: tokens.P1, body: { delay: false, cancellation: false, diversion: false } }),
    await call('PUT', '/v1/preferences', { token: tokens.P1, body: { ...preferences, delay: false, extra: true } }),
    await inbox(tokens.P1, '?limit=0'),
    await inbox(tokens.P1, '?limit=101'),
    await inbox(tokens.P1, '?cursor=xyz'),
  ];
  for (const response of bad) {
    assert.equal(response.status, 400);
    assert.match(response.headers.get('content-type') ?? '', /^application\/problem\+json/);
  }

  assert.deepEqual((await call('GET', '/v1/preferences', { token: tokens.P1 })).body, preferences);
});

test('should answer 503 with Retry-After when the database is unreachable (AC-24)', { skip }, async () => {
  const unreachable = createPool({ connectionString: 'postgres://nobody:nothing@127.0.0.1:1/none' });
  const down = createApp({ pool: unreachable }).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => down.once('listening', resolve));
  const address = down.address();
  if (!address || typeof address === 'string') throw new Error('Invalid test address');

  try {
    const response = await call('GET', '/v1/subscriptions', { token: tokens.P1, base: `http://127.0.0.1:${address.port}` });
    assert.equal(response.status, 503);
    assert.match(response.headers.get('content-type') ?? '', /^application\/problem\+json/);
    assert.ok(Number(response.headers.get('retry-after')) > 0);
  } finally {
    await new Promise<void>((resolve) => down.close(() => resolve()));
    await unreachable.end();
  }
});

test('should keep cancelled subscriptions and allow subscribing again with a new key (AC-25)', { skip }, async () => {
  const created = await subscribe(tokens.P1, 'sub-key-k1', { targetType: 'line', targetId: L1 });
  await call('DELETE', `/v1/subscriptions/${created.body.id}`, { token: tokens.P1 });

  const { rows } = await db.pool.query('SELECT cancelled_at FROM subscriptions WHERE id = $1', [created.body.id]);
  assert.equal(rows.length, 1);
  assert.ok(rows[0].cancelled_at instanceof Date);

  assert.equal((await call('DELETE', `/v1/subscriptions/${created.body.id}`, { token: tokens.P1 })).status, 404);

  const again = await subscribe(tokens.P1, 'sub-key-k2', { targetType: 'line', targetId: L1 });
  assert.equal(again.status, 201);
  assert.notEqual(again.body.id, created.body.id);
  assert.equal((await list(tokens.P1)).body.items?.length, 1);
});

test('should answer 409 idempotency-key-reused for another body and 400 without a valid key (AC-26)', { skip }, async () => {
  await subscribe(tokens.P1, 'sub-key-k1', { targetType: 'line', targetId: L1 });

  const reused = await subscribe(tokens.P1, 'sub-key-k1', { targetType: 'stop', targetId: S1 });
  assert.equal(reused.status, 409);
  assert.match(String(reused.body.type), /idempotency-key-reused$/);

  const withoutKey = await call('POST', '/v1/subscriptions', { token: tokens.P1, body: { targetType: 'stop', targetId: S1 } });
  assert.equal(withoutKey.status, 400);
  const shortKey = await subscribe(tokens.P1, 'abc', { targetType: 'stop', targetId: S1 });
  assert.equal(shortKey.status, 400);

  const items = (await list(tokens.P1)).body.items ?? [];
  assert.deepEqual(items.map((item) => item.targetId), [L1]);
});

test('should replay the original response without recreating it when a late POST arrives after a cancel (AC-27)', { skip }, async () => {
  const created = await subscribe(tokens.P1, 'sub-key-k1', { targetType: 'line', targetId: L1 });
  assert.equal((await call('DELETE', `/v1/subscriptions/${created.body.id}`, { token: tokens.P1 })).status, 204);

  const late = await subscribe(tokens.P1, 'sub-key-k1', { targetType: 'line', targetId: L1 });
  assert.equal(late.status, 201);
  assert.deepEqual(late.body, created.body);
  assert.equal(late.headers.get('idempotency-replayed'), 'true');
  assert.deepEqual((await list(tokens.P1)).body.items, []);
});
