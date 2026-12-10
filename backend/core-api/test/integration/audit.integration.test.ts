import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { DomainError } from '../../src/domain-error.js';
import { withTransaction } from '../../src/infra/db.js';
import { audit } from '../../src/modules/audit/audit.service.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';

// TASK-ACC-10: audit.record against real PostgreSQL (accounts-access AC-18, AC-24).
const connectionString = process.env.TEST_DATABASE_URL;
const skip = !connectionString && !process.env.CI ? 'Set TEST_DATABASE_URL to run PostgreSQL integration tests' : false;
const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

let db: TestDatabase;
let actorId: string;

before(async () => {
  if (skip) return;
  assert.ok(connectionString, 'TEST_DATABASE_URL is required in CI');
  db = await createTestDatabase(connectionString, 'acc10');
  actorId = randomUUID();
  await db.pool.query(
    `INSERT INTO accounts (id, email, password_hash, role) VALUES ($1, 'actor@example.com', 'scrypt$test', 'staff')`,
    [actorId],
  );
});

after(async () => {
  if (db) await db.drop();
});

async function countRows(): Promise<number> {
  const result = await db.pool.query<{ count: number }>('SELECT count(*)::int AS count FROM audit_log');
  return result.rows[0]!.count;
}

function entry(actor = actorId) {
  return { actorId: actor, action: 'test.action', entity: 'test', entityId: randomUUID(), after: { x: 1 } };
}

const rollback = new Error('rollback requested by the test');

test('should store one row with the given values, a UUID v7 id and a UTC at when the transaction commits (AC-18)', { skip }, async () => {
  const input = entry();
  const before = await countRows();
  const started = new Date();

  const recorded = await withTransaction(db.pool, (tx) => audit.record(tx, input));

  const ended = new Date();
  assert.equal(await countRows(), before + 1);
  assert.match(recorded.id, UUID_V7);
  assert.ok(recorded.at >= started && recorded.at <= ended, `at ${recorded.at.toISOString()} outside the test`);

  const row = await db.pool.query('SELECT actor_id, action, entity, entity_id, after, at FROM audit_log WHERE id = $1', [recorded.id]);
  assert.deepEqual(row.rows, [
    { actor_id: actorId, action: 'test.action', entity: 'test', entity_id: input.entityId, after: { x: 1 }, at: recorded.at },
  ]);
});

test('should leave no row when the caller rolls the transaction back (AC-18)', { skip }, async () => {
  const before = await countRows();

  await assert.rejects(
    withTransaction(db.pool, async (tx) => {
      await audit.record(tx, entry());
      throw rollback;
    }),
    (error) => error === rollback,
  );

  assert.equal(await countRows(), before);
});

test('should fail with the unauthenticated domain error and store nothing when the actor has no account (AC-18, FD-12)', { skip }, async () => {
  const before = await countRows();

  await assert.rejects(
    withTransaction(db.pool, (tx) => audit.record(tx, entry(randomUUID()))),
    (error) => {
      assert.ok(error instanceof DomainError, `expected a DomainError, got ${String(error)}`);
      assert.equal(error.code, 'unauthenticated');
      return true;
    },
  );

  assert.equal(await countRows(), before);
});

test('should reject UPDATE and DELETE of an audit_log row and keep it unchanged (AC-24)', { skip }, async () => {
  const { id } = await withTransaction(db.pool, (tx) => audit.record(tx, entry()));
  const select = () => db.pool.query('SELECT * FROM audit_log WHERE id = $1', [id]);
  const original = await select();
  assert.equal(original.rowCount, 1);

  await assert.rejects(db.pool.query(`UPDATE audit_log SET action = 'changed' WHERE id = $1`, [id]));
  await assert.rejects(db.pool.query('DELETE FROM audit_log WHERE id = $1', [id]));

  assert.deepEqual((await select()).rows, original.rows);
});
