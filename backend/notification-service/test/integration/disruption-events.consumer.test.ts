/**
 * Consumer acceptance tests of `notifications` (TASK-NOT-05): AC-06..AC-11, AC-13, AC-14 and
 * AC-19..AC-22 of `.ai/sdd/specs/notifications/requirements.md` §7, with real PostgreSQL and
 * RabbitMQ. The test publishes on `metro.events`, as the Core relay would, and waits for the outcome
 * with a deadline (no fixed sleeps). Failures are forced with temporary triggers (DD-07).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import { assertConsumerQueue, assertTopology, connect, EVENTS_EXCHANGE, publish, type EventEnvelope } from '@metro/shared/events';
import type { Channel, ChannelModel, ConfirmChannel } from 'amqplib';
import { v7 as uuidv7 } from 'uuid';
import { startDisruptionEventsConsumer, type DisruptionEventsConsumer } from '../../src/modules/disruption-events/consumer.js';
import { createTestDatabase, waitFor, type TestDatabase } from '../support/database.js';

const databaseUrl = process.env.TEST_DATABASE_URL;
const amqpUrl = process.env.TEST_AMQP_URL;
const skip =
  (!databaseUrl || !amqpUrl) && !process.env.CI
    ? 'Set TEST_DATABASE_URL and TEST_AMQP_URL to run the notification-service integration tests'
    : false;

// IDs of the event contract examples.
const L1 = '00000000-0000-0000-0001-000000000001';
const L2 = '00000000-0000-0000-0001-000000000099';
const S1 = '00000000-0000-0000-0002-000000000001';
const S_B = '00000000-0000-0000-0002-000000000002';
const T1 = '00000000-0000-0000-0003-000000000001';
const T3 = '00000000-0000-0000-0003-000000000003';
const P1 = '01938a70-0000-7000-8000-0000000000a1';
const P2 = '01938a70-0000-7000-8000-0000000000a2';

const examples = new URL('../../../contracts/events/examples/', import.meta.url);
function example(name: string): EventEnvelope<Record<string, unknown>> {
  return JSON.parse(readFileSync(new URL(name, examples), 'utf8')) as EventEnvelope<Record<string, unknown>>;
}
const E_reg = example('disruption.registered.v1.example.json');
const E_upd = example('disruption.updated.v1.example.json');
const E_end = example('disruption.ended.v1.example.json');
const E_div = example('disruption.registered.v1.diversion.example.json');
const E_extra = example('disruption.registered.v1.extra-field.example.json');

let db: TestDatabase;
let connection: ChannelModel;
let publisher: ConfirmChannel;
let admin: Channel;
let consumer: DisruptionEventsConsumer;
const logs: { level: string; message: string; fields?: Record<string, unknown> }[] = [];
const queue = `notification-service-test.consumer.${randomUUID()}`;

before(async () => {
  if (skip) return;
  assert.ok(databaseUrl && amqpUrl, 'TEST_DATABASE_URL and TEST_AMQP_URL are required in CI');
  db = await createTestDatabase(databaseUrl, 'not05evt');
  connection = await connect(amqpUrl);
  publisher = await connection.createConfirmChannel();
  admin = await connection.createChannel();
  await assertTopology(publisher);
  // Same topology the consumer declares (design §5), so the dead-letter queue exists before any test.
  await assertConsumerQueue(admin, { queue, bindingKeys: ['disruption.*'] });
  // Short backoff so that the 5 attempts of AC-22 fit in the test (DD-05 uses 1 s to 30 s).
  consumer = await startDisruptionEventsConsumer({
    pool: db.pool,
    amqpUrl,
    queue,
    backoff: { initialMs: 20, maxMs: 100 },
    log: (level, message, fields) => logs.push({ level, message, fields }),
  });
});

after(async () => {
  if (skip) return;
  await consumer?.stop();
  if (admin) {
    await admin.deleteQueue(queue).catch(() => undefined);
    await admin.deleteQueue(`${queue}.dlq`).catch(() => undefined);
  }
  await connection?.close();
  await db?.drop();
});

beforeEach(async () => {
  if (skip) return;
  await db.reset();
  await admin.purgeQueue(`${queue}.dlq`);
  logs.length = 0;
});

async function subscribe(passenger: string, targetType: 'line' | 'stop' | 'trip', targetId: string) {
  await db.pool.query(
    `INSERT INTO subscriptions (id, passenger_id, target_type, target_id, idempotency_key, request_hash)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [uuidv7(), passenger, targetType, targetId, `seed-${randomUUID()}`, 'a'.repeat(64)],
  );
}

interface NotificationRow {
  event_id: string;
  event_type: string;
  disruption_id: string;
  disruption_type: string;
  version: number;
  title: string;
  body: string;
}

async function notificationsOf(passenger: string): Promise<NotificationRow[]> {
  const { rows } = await db.pool.query<NotificationRow>(
    `SELECT event_id, event_type, disruption_id, disruption_type, version, title, body
     FROM notifications WHERE passenger_id = $1 ORDER BY created_at, id`,
    [passenger],
  );
  return rows;
}

async function processed(eventId: string): Promise<boolean> {
  const { rowCount } = await db.pool.query('SELECT 1 FROM processed_events WHERE event_id = $1', [eventId]);
  return rowCount === 1;
}

async function publishAndWait(event: EventEnvelope): Promise<void> {
  await publish(publisher, event);
  await waitFor(() => processed(event.eventId), 10_000, `event ${event.eventId} to be processed`);
}

/** Publishes any JSON (valid or not) with the given routing key, as a broken producer would. */
async function publishRaw(routingKey: string, body: unknown): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    publisher.publish(
      EVENTS_EXCHANGE,
      routingKey,
      Buffer.from(JSON.stringify(body)),
      { persistent: true, contentType: 'application/json' },
      (error: unknown) => (error ? reject(error) : resolve()),
    );
  });
}

async function deadLetterCount(): Promise<number> {
  return (await admin.checkQueue(`${queue}.dlq`)).messageCount;
}

test('should write one notification and record the event when a subscribed line is affected (AC-06)', { skip }, async () => {
  await subscribe(P1, 'line', L1);

  await publishAndWait(E_reg);

  const rows = await notificationsOf(P1);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].event_type, 'disruption.registered');
  assert.equal(rows[0].disruption_id, (E_reg.payload as { disruptionId: string }).disruptionId);
  assert.equal(rows[0].version, 1);
  assert.match(rows[0].title, /Atraso/);
  assert.match(rows[0].title, /U1/);
  assert.equal(rows[0].title, 'Atraso de 10 min na linha U1');
  assert.equal(rows[0].body, 'De 09/12/2026 07:00 a 09/12/2026 10:00. Trânsito condicionado por obras.');
  assert.ok(await processed(E_reg.eventId));
});

test('should write one notification when several subscriptions of the passenger match (AC-07)', { skip }, async () => {
  await subscribe(P1, 'line', L1);
  await subscribe(P1, 'stop', S1);
  await subscribe(P1, 'trip', T1);

  await publishAndWait(E_reg);

  assert.equal((await notificationsOf(P1)).length, 1);
});

test('should notify only the passengers whose targets are affected (AC-08)', { skip }, async () => {
  await subscribe(P1, 'line', L1);
  await subscribe(P2, 'line', L2);

  await publishAndWait(E_reg);

  assert.equal((await notificationsOf(P1)).length, 1);
  assert.equal((await notificationsOf(P2)).length, 0);
});

test('should not notify again when the same event is delivered twice (AC-09)', { skip }, async () => {
  await subscribe(P1, 'line', L1);
  await publishAndWait(E_reg);

  await publish(publisher, E_reg);
  // A marker event of another disruption, published after the duplicate: with prefetch 1 the
  // duplicate has been handled once the marker is processed.
  // It affects no target, so it never notifies P1 itself.
  const marker = {
    ...E_div,
    eventId: uuidv7(),
    payload: { ...E_div.payload, disruptionId: uuidv7(), affected: { lineIds: [], stopIds: [], tripIds: [] } },
  };
  await publishAndWait(marker);

  assert.equal((await notificationsOf(P1)).length, 1);
});

test('should ignore an older version when it arrives after a newer one (AC-10)', { skip }, async () => {
  await subscribe(P1, 'line', L1);

  await publishAndWait(E_upd);
  await publishAndWait(E_reg);

  const rows = await notificationsOf(P1);
  assert.deepEqual(rows.map((row) => row.event_type), ['disruption.updated']);
  const { rows: stale } = await db.pool.query('SELECT outcome FROM processed_events WHERE event_id = $1', [E_reg.eventId]);
  assert.deepEqual(stale, [{ outcome: 'stale' }]);
});

test('should not notify a passenger who is only in previousAffected (AC-11)', { skip }, async () => {
  const T_x = uuidv7();
  const payload = E_upd.payload as { previousAffected: { tripIds: string[] } };
  const E_upd2 = {
    ...E_upd,
    eventId: uuidv7(),
    payload: { ...E_upd.payload, previousAffected: { ...payload.previousAffected, tripIds: [...payload.previousAffected.tripIds, T_x] } },
  };
  await subscribe(P2, 'trip', T_x);

  await publishAndWait(E_upd2);

  assert.equal((await notificationsOf(P2)).length, 0);
  assert.ok(await processed(E_upd2.eventId));
});

test('should dead-letter invalid events without notifications or processed records (AC-13)', { skip }, async () => {
  await subscribe(P1, 'line', L1);
  const withoutAffected = structuredClone(E_reg) as EventEnvelope<Record<string, unknown>>;
  withoutAffected.eventId = uuidv7();
  delete withoutAffected.payload.affected;
  const unknownType = { ...E_reg, eventId: uuidv7(), eventType: 'disruption.paused' };
  const otherVersion = { ...E_reg, eventId: uuidv7(), schemaVersion: 2 };

  await publishRaw('disruption.registered', withoutAffected);
  await publishRaw('disruption.paused', unknownType);
  await publishRaw('disruption.registered', otherVersion);
  await waitFor(async () => (await deadLetterCount()) === 3, 10_000, 'three messages in the dead-letter queue');

  assert.equal((await notificationsOf(P1)).length, 0);
  for (const eventId of [withoutAffected.eventId, unknownType.eventId, otherVersion.eventId]) {
    assert.equal(await processed(eventId), false);
  }
});

test('should retry without effects while the database is unavailable and notify once it is back (AC-14)', { skip }, async () => {
  await subscribe(P1, 'line', L1);
  await db.pool.query(`
    CREATE FUNCTION fail_unavailable() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'database unavailable (test)' USING ERRCODE = '57P03'; END $$;
    CREATE TRIGGER fail_unavailable BEFORE INSERT ON notifications FOR EACH ROW EXECUTE FUNCTION fail_unavailable();
  `);

  try {
    await publish(publisher, E_reg);
    await waitFor(
      () => logs.filter((entry) => entry.fields?.eventId === E_reg.eventId && entry.level === 'warn').length >= 3,
      10_000,
      'three failed attempts',
    );
    assert.equal((await notificationsOf(P1)).length, 0);
    assert.equal(await processed(E_reg.eventId), false);
  } finally {
    await db.pool.query('DROP TRIGGER fail_unavailable ON notifications; DROP FUNCTION fail_unavailable();');
  }

  await waitFor(() => processed(E_reg.eventId), 10_000, 'the event to be processed after the failure');
  assert.equal((await notificationsOf(P1)).length, 1);
  assert.equal(await deadLetterCount(), 0);
});

test('should notify a subscriber of a not-served stop when a diversion is registered (AC-19)', { skip }, async () => {
  await subscribe(P1, 'stop', S_B);

  await publishAndWait(E_div);

  const rows = await notificationsOf(P1);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].disruption_type, 'diversion');
  assert.equal(rows[0].event_type, 'disruption.registered');
  assert.equal(rows[0].version, 1);
  assert.equal(rows[0].title, 'Desvio na viagem das 08:15 para Paragem Exemplo C');
  assert.equal(
    rows[0].body,
    'A partir de 09/12/2026 08:00. Paragens não servidas: Paragem Exemplo B. Rua cortada; a paragem Exemplo B não é servida.',
  );
});

test('should follow the affected trips of each version when registered, updated and ended arrive (AC-20)', { skip }, async () => {
  await subscribe(P1, 'trip', T3);

  await publishAndWait(E_reg);
  assert.equal((await notificationsOf(P1)).length, 0);

  await publishAndWait(E_upd);
  let rows = await notificationsOf(P1);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].event_type, 'disruption.updated');
  assert.equal(rows[0].version, 2);

  await publishAndWait(E_end);
  rows = await notificationsOf(P1);
  assert.equal(rows.length, 2);
  assert.equal(rows[1].event_type, 'disruption.ended');
  assert.equal(rows[1].version, 3);
  assert.equal(rows[1].title, 'Terminou: Atraso de 15 min na linha U1');
  assert.equal(rows[1].body, 'Terminou a 09/12/2026 09:30. Trânsito condicionado por obras.');
});

test('should process an event with fields the contract does not have (AC-21)', { skip }, async () => {
  await subscribe(P1, 'line', L1);

  await publishAndWait(E_extra);

  assert.equal((await notificationsOf(P1)).length, 1);
});

test('should dead-letter a valid event after 5 failed attempts and keep processing the queue (AC-22)', { skip }, async () => {
  await subscribe(P1, 'line', L1);
  await subscribe(P2, 'stop', S_B);
  const failing = (E_reg.payload as { disruptionId: string }).disruptionId;
  await db.pool.query(`
    CREATE FUNCTION fail_generic() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW.disruption_id = '${failing}' THEN RAISE EXCEPTION 'generic failure (test)'; END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER fail_generic BEFORE INSERT ON notifications FOR EACH ROW EXECUTE FUNCTION fail_generic();
  `);

  try {
    await publish(publisher, E_reg);
    await publish(publisher, E_div);
    await waitFor(async () => (await deadLetterCount()) === 1, 10_000, 'E_reg in the dead-letter queue');
    await waitFor(() => processed(E_div.eventId), 10_000, 'E_div to be processed');

    const dead = await admin.get(`${queue}.dlq`, { noAck: true });
    assert.ok(dead);
    assert.equal(JSON.parse(dead.content.toString('utf8')).eventId, E_reg.eventId);
    const attempts = logs.filter((entry) => entry.fields?.eventId === E_reg.eventId && entry.message.includes('attempt'));
    assert.equal(attempts.length, 5);
    // E_reg leaves no notification (P1 may still get one from E_div, which also affects L1).
    assert.equal((await notificationsOf(P1)).filter((row) => row.event_id === E_reg.eventId).length, 0);
    assert.equal(await processed(E_reg.eventId), false);
    assert.deepEqual((await notificationsOf(P2)).map((row) => row.event_id), [E_div.eventId]);
  } finally {
    await db.pool.query('DROP TRIGGER fail_generic ON notifications; DROP FUNCTION fail_generic();');
  }
});

test('should log the eventId, disruptionId and correlationId of a processed event (NFR-6)', { skip }, async () => {
  await subscribe(P1, 'line', L1);

  await publishAndWait(E_reg);

  const entry = logs.find((log) => log.fields?.eventId === E_reg.eventId && log.level === 'info');
  assert.ok(entry, 'an info log for the processed event');
  assert.equal(entry.fields?.disruptionId, (E_reg.payload as { disruptionId: string }).disruptionId);
  assert.equal(entry.fields?.correlationId, E_reg.correlationId);
});
