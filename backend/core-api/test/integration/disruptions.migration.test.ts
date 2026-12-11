import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { v7 as uuidv7 } from 'uuid';
import { createTestDatabase, type TestDatabase } from '../support/database.js';

// TASK-DIS-05: constraints of the disruptions and outbox tables (disruptions design.md §3).
const connectionString = process.env.TEST_DATABASE_URL;
const skip = !connectionString && !process.env.CI ? 'Set TEST_DATABASE_URL to run PostgreSQL integration tests' : false;

let db: TestDatabase;

before(async () => {
  if (skip) return;
  assert.ok(connectionString, 'TEST_DATABASE_URL is required in CI');
  db = await createTestDatabase(connectionString, 'dis05');
});

after(async () => {
  if (db) await db.drop();
});

function sqlState(code: string) {
  return (error: unknown) => {
    assert.equal((error as { code?: string }).code, code, `expected SQLSTATE ${code}, got ${String(error)}`);
    return true;
  };
}

function insertDisruption(values: { startsAt: string; endsAt: string | null; type?: string; delayMinutes?: number | null }) {
  const actor = uuidv7();
  return db.pool.query(
    `INSERT INTO disruptions (id, type, starts_at, ends_at, delay_minutes, version, created_by, updated_by, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, 1, $6, $6, now(), now())`,
    [uuidv7(), values.type ?? 'delay', values.startsAt, values.endsAt, values.delayMinutes === undefined ? 10 : values.delayMinutes, actor],
  );
}

test('should reject a disruption whose endsAt is not after startsAt (check_violation)', { skip }, async () => {
  await assert.rejects(insertDisruption({ startsAt: '2026-12-14T07:00:00Z', endsAt: '2026-12-14T07:00:00Z' }), sqlState('23514'));
  await insertDisruption({ startsAt: '2026-12-14T07:00:00Z', endsAt: null });
});

test('should require delayMinutes on a delay and only on a delay (check_violation)', { skip }, async () => {
  await assert.rejects(insertDisruption({ startsAt: '2026-12-14T07:00:00Z', endsAt: null, delayMinutes: null }), sqlState('23514'));
  await assert.rejects(
    insertDisruption({ startsAt: '2026-12-14T07:00:00Z', endsAt: null, type: 'cancellation', delayMinutes: 5 }),
    sqlState('23514'),
  );
});

test('should reject a second operation with the same actor and idempotency key (unique_violation, DD-02)', { skip }, async () => {
  const actor = uuidv7();
  const disruptionId = uuidv7();
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    await insertDisruptionWithId(client, disruptionId, actor);
    const insertOperation = () =>
      client.query(
        `INSERT INTO disruption_operations (id, actor_id, idempotency_key, operation, disruption_id, request_hash, created_at, updated_at)
         VALUES ($1, $2, 'K1-abcdefgh', 'register', $3, repeat('a', 64), now(), now())`,
        [uuidv7(), actor, disruptionId],
      );
    await insertOperation();
    await assert.rejects(insertOperation(), sqlState('23505'));
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
});

test('should defer the operation foreign key to the end of the transaction (DD-02)', { skip }, async () => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    // The key row comes first (R-01); the disruption is inserted later in the same transaction.
    await client.query(
      `INSERT INTO disruption_operations (id, actor_id, idempotency_key, operation, disruption_id, request_hash, created_at, updated_at)
       VALUES ($1, $2, 'K2-abcdefgh', 'register', $3, repeat('a', 64), now(), now())`,
      [uuidv7(), uuidv7(), uuidv7()],
    );
    await assert.rejects(client.query('COMMIT'), sqlState('23503'));
  } finally {
    client.release();
  }
});

test('should store outbox events unpublished by default (DD-07)', { skip }, async () => {
  const id = uuidv7();
  await db.pool.query(
    `INSERT INTO outbox_events (id, event_type, envelope, occurred_at) VALUES ($1, 'disruption.registered', '{}', now())`,
    [id],
  );
  const { rows } = await db.pool.query('SELECT published_at, attempts FROM outbox_events WHERE id = $1', [id]);
  assert.deepEqual(rows, [{ published_at: null, attempts: 0 }]);
});

async function insertDisruptionWithId(client: { query: TestDatabase['pool']['query'] }, id: string, actor: string) {
  await client.query(
    `INSERT INTO disruptions (id, type, starts_at, delay_minutes, version, created_by, updated_by, created_at, updated_at)
     VALUES ($1, 'delay', now(), 10, 1, $2, $2, now(), now())`,
    [id, actor],
  );
}

// R-21: targets reference the network model (design §3); the trip FK is anchored on revision 1.
test('should reject targets unknown to the network model (foreign_key_violation)', { skip }, async () => {
  const disruption = uuidv7();
  await insertDisruptionWithId(db.pool, disruption, uuidv7());
  const unknown = uuidv7();
  for (const sql of [
    'INSERT INTO disruption_lines (id, disruption_id, line_id, created_at) VALUES ($1, $2, $3, now())',
    'INSERT INTO disruption_stops (id, disruption_id, stop_id, created_at) VALUES ($1, $2, $3, now())',
    'INSERT INTO disruption_not_served_stops (id, disruption_id, stop_id, created_at) VALUES ($1, $2, $3, now())',
    'INSERT INTO disruption_trips (id, disruption_id, schedule_id, created_at) VALUES ($1, $2, $3, now())',
  ]) {
    await assert.rejects(db.pool.query(sql, [uuidv7(), disruption, unknown]), sqlState('23503'), sql);
  }
});
