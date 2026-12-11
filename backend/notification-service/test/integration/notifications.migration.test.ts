/**
 * TASK-NOT-04: the migration creates the 4 tables of design §3 with their unique constraints.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { v7 as uuidv7 } from 'uuid';
import { createTestDatabase, type TestDatabase } from '../support/database.js';

const connectionString = process.env.TEST_DATABASE_URL;
const skip = !connectionString && !process.env.CI ? 'Set TEST_DATABASE_URL to run PostgreSQL integration tests' : false;

let db: TestDatabase;

before(async () => {
  if (skip) return;
  assert.ok(connectionString, 'TEST_DATABASE_URL is required in CI');
  db = await createTestDatabase(connectionString, 'not04');
});

after(async () => {
  if (skip) return;
  await db?.drop();
});

const HASH = 'a'.repeat(64);

async function insertSubscription(values: { passenger: string; targetId: string; key: string; cancelled?: boolean }) {
  await db.pool.query(
    `INSERT INTO subscriptions (id, passenger_id, target_type, target_id, idempotency_key, request_hash, cancelled_at)
     VALUES ($1, $2, 'line', $3, $4, $5, $6)`,
    [uuidv7(), values.passenger, values.targetId, values.key, HASH, values.cancelled ? new Date() : null],
  );
}

test('should create the four tables when the migration runs on an empty schema', { skip }, async () => {
  const { rows } = await db.pool.query<{ table_name: string }>(
    `SELECT table_name FROM information_schema.tables WHERE table_schema = $1 AND table_name <> 'pgmigrations' ORDER BY table_name`,
    [db.schema],
  );

  assert.deepEqual(rows.map((row) => row.table_name), [
    'notification_preferences',
    'notifications',
    'processed_events',
    'subscriptions',
  ]);
});

test('should reject a second subscription with the same idempotency key when the passenger is the same', { skip }, async () => {
  const passenger = uuidv7();
  await insertSubscription({ passenger, targetId: uuidv7(), key: 'key-aaaa-1' });

  await assert.rejects(insertSubscription({ passenger, targetId: uuidv7(), key: 'key-aaaa-1' }), { code: '23505' });
  await insertSubscription({ passenger: uuidv7(), targetId: uuidv7(), key: 'key-aaaa-1' });
});

test('should reject a second active subscription to the same target when the first is not cancelled', { skip }, async () => {
  const passenger = uuidv7();
  const target = uuidv7();
  await insertSubscription({ passenger, targetId: target, key: 'key-bbbb-1', cancelled: true });
  await insertSubscription({ passenger, targetId: target, key: 'key-bbbb-2' });

  await assert.rejects(insertSubscription({ passenger, targetId: target, key: 'key-bbbb-3' }), { code: '23505' });
});

test('should reject a second notification for the same event and passenger', { skip }, async () => {
  const passenger = uuidv7();
  const eventId = uuidv7();
  const insert = () =>
    db.pool.query(
      `INSERT INTO notifications (id, passenger_id, event_id, disruption_id, event_type, disruption_type, version, title, body)
       VALUES ($1, $2, $3, $4, 'disruption.registered', 'delay', 1, 't', 'b')`,
      [uuidv7(), passenger, eventId, uuidv7()],
    );
  await insert();

  await assert.rejects(insert(), { code: '23505' });
});

test('should reject a processed event recorded twice', { skip }, async () => {
  const eventId = uuidv7();
  const insert = () =>
    db.pool.query(
      `INSERT INTO processed_events (id, event_id, event_type, disruption_id, version, outcome, processed_at)
       VALUES ($1, $2, 'disruption.registered', $3, 1, 'notified', now())`,
      [uuidv7(), eventId, uuidv7()],
    );
  await insert();

  await assert.rejects(insert(), { code: '23505' });
});
