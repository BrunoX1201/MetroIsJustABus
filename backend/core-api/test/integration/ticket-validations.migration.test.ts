/**
 * TASK-VAL-03: schema constraints of ticket_validations and trip_occupancy (design §3.2, DD-02, DD-05).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { v7 as uuidv7 } from 'uuid';
import { createTestDatabase, type TestDatabase } from '../support/database.js';

const connectionString = process.env.TEST_DATABASE_URL;
const skip = !connectionString && !process.env.CI ? 'Set TEST_DATABASE_URL to run PostgreSQL integration tests' : false;

let db: TestDatabase;
let trip1Id: string;
let trip2Id: string;

before(async () => {
  if (skip) return;
  assert.ok(connectionString, 'TEST_DATABASE_URL is required in CI');
  db = await createTestDatabase(connectionString, 'val03core');

  const lineId = uuidv7();
  trip1Id = uuidv7();
  trip2Id = uuidv7();
  await db.pool.query(
    `INSERT INTO lines (id, source_code, line_type, name) VALUES ($1, 'L-VAL-03', 'urban', 'Linha Teste Validação')`,
    [lineId],
  );
  await db.pool.query(
    `INSERT INTO trips (id, line_id, schedule_id, service_date)
     VALUES ($1, $3, $4, '2026-07-10'), ($2, $3, $5, '2026-07-10')`,
    [trip1Id, trip2Id, lineId, uuidv7(), uuidv7()],
  );
});

after(async () => {
  if (db) await db.drop();
});

const HASH = 'a'.repeat(64);

function sqlState(code: string) {
  return (error: unknown) => {
    assert.equal((error as { code?: string }).code, code, `expected SQLSTATE ${code}, got ${String(error)}`);
    return true;
  };
}

function insertValidation(overrides: {
  operationId?: string;
  ticketId?: string;
  tripId?: string;
  outcome?: string;
  reason?: string | null;
} = {}) {
  const outcome = overrides.outcome ?? 'accepted';
  const reason = overrides.reason === undefined ? (outcome === 'accepted' ? null : 'ticket-not-found') : overrides.reason;
  return db.pool.query(
    `INSERT INTO ticket_validations
       (id, operation_id, request_hash, ticket_id, trip_id, validator_id, staff_account_id,
        client_time, validated_at, outcome, reason, response_body)
     VALUES ($1, $2, $3, $4, $5, 'VAL-01', $6, '2026-07-10T08:00:00Z', '2026-07-10T08:00:01Z', $7, $8, '{}'::jsonb)`,
    [
      uuidv7(),
      overrides.operationId ?? `val-core-${randomUUID()}`,
      HASH,
      overrides.ticketId ?? uuidv7(),
      overrides.tripId ?? trip1Id,
      uuidv7(),
      outcome,
      reason,
    ],
  );
}

test('should create ticket_validations and trip_occupancy tables when migrations run on an empty schema', { skip }, async () => {
  const { rows } = await db.pool.query<{ table_name: string }>(
    `SELECT table_name FROM information_schema.tables
      WHERE table_schema = $1 AND table_name IN ('ticket_validations', 'trip_occupancy')
      ORDER BY table_name`,
    [db.schema],
  );

  assert.deepEqual(rows.map((row) => row.table_name), ['ticket_validations', 'trip_occupancy']);
});

test('should reject a duplicate operation_id in ticket_validations (unique_violation)', { skip }, async () => {
  await insertValidation({ operationId: 'val-op-dup-01', outcome: 'rejected', reason: 'ticket-not-found' });

  await assert.rejects(
    insertValidation({ operationId: 'val-op-dup-01', outcome: 'rejected', reason: 'ticket-not-found' }),
    sqlState('23505'),
  );
});

test('should reject a second accepted validation for the same ticket and trip while allowing multiple rejected rows (unique_violation, DD-02)', { skip }, async () => {
  const ticketId = uuidv7();
  await insertValidation({ ticketId, tripId: trip1Id, outcome: 'accepted', reason: null });

  // Second accepted validation on the same (ticket_id, trip_id) violates uq_ticket_validations_accepted_trip.
  await assert.rejects(
    insertValidation({ ticketId, tripId: trip1Id, outcome: 'accepted', reason: null }),
    sqlState('23505'),
  );

  // Same ticket accepted on a different trip is allowed by the schema.
  await insertValidation({ ticketId, tripId: trip2Id, outcome: 'accepted', reason: null });

  // Multiple rejected rows for the same (ticket_id, trip_id) are allowed (DV-12, anti-passback records).
  await insertValidation({ ticketId, tripId: trip1Id, outcome: 'rejected', reason: 'already-validated-on-trip' });
  await insertValidation({ ticketId, tripId: trip1Id, outcome: 'rejected', reason: 'already-validated-on-trip' });
});

test('should allow ticket_validations without a row in tickets while rejecting an unknown trip_id (FD-04, foreign_key_violation)', { skip }, async () => {
  // ticket_id has no FK so ticket-not-found rejections can be persisted (FD-04).
  await insertValidation({ ticketId: uuidv7(), tripId: trip1Id, outcome: 'rejected', reason: 'ticket-not-found' });

  // trip_id has a strict FK to trips(id).
  await assert.rejects(
    insertValidation({ tripId: uuidv7(), outcome: 'rejected', reason: 'ticket-not-found' }),
    sqlState('23503'),
  );
});

test('should reject invalid outcome and reason combinations in ticket_validations (check_violation)', { skip }, async () => {
  await assert.rejects(insertValidation({ outcome: 'accepted', reason: 'ticket-expired' }), sqlState('23514'));
  await assert.rejects(insertValidation({ outcome: 'rejected', reason: null }), sqlState('23514'));
  await assert.rejects(insertValidation({ outcome: 'rejected', reason: 'unknown-reason' }), sqlState('23514'));
  await assert.rejects(insertValidation({ outcome: 'pending', reason: null }), sqlState('23514'));
});

test('should enforce unique trip_id, trip foreign key and non-negative accepted_validations in trip_occupancy', { skip }, async () => {
  await db.pool.query(
    `INSERT INTO trip_occupancy (id, trip_id, accepted_validations) VALUES ($1, $2, 1)`,
    [uuidv7(), trip1Id],
  );

  await assert.rejects(
    db.pool.query(`INSERT INTO trip_occupancy (id, trip_id, accepted_validations) VALUES ($1, $2, 0)`, [uuidv7(), trip1Id]),
    sqlState('23505'),
  );
  await assert.rejects(
    db.pool.query(`INSERT INTO trip_occupancy (id, trip_id, accepted_validations) VALUES ($1, $2, 0)`, [uuidv7(), uuidv7()]),
    sqlState('23503'),
  );
  await assert.rejects(
    db.pool.query(`INSERT INTO trip_occupancy (id, trip_id, accepted_validations) VALUES ($1, $2, -1)`, [uuidv7(), trip2Id]),
    sqlState('23514'),
  );
});
