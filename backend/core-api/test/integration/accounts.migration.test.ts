import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { createTestDatabase, type TestDatabase } from '../support/database.js';

// TASK-ACC-06: constraints of the accounts and audit_log tables (design.md §3).
const connectionString = process.env.TEST_DATABASE_URL;
const skip = !connectionString && !process.env.CI ? 'Set TEST_DATABASE_URL to run PostgreSQL integration tests' : false;

let db: TestDatabase;

before(async () => {
  if (skip) return;
  assert.ok(connectionString, 'TEST_DATABASE_URL is required in CI');
  db = await createTestDatabase(connectionString, 'acc06');
});

after(async () => {
  if (db) await db.drop();
});

function insertAccount(email: string) {
  return db.pool.query(
    `INSERT INTO accounts (id, email, password_hash, role) VALUES ($1, $2, 'scrypt$test', 'passenger')`,
    [randomUUID(), email],
  );
}

function sqlState(code: string) {
  return (error: unknown) => {
    assert.equal((error as { code?: string }).code, code, `expected SQLSTATE ${code}, got ${String(error)}`);
    return true;
  };
}

test('should reject a second account with the same email (unique_violation)', { skip }, async () => {
  await insertAccount('same@example.com');

  await assert.rejects(insertAccount('same@example.com'), sqlState('23505'));
});

test('should reject an email that is not lower case and trimmed (check_violation)', { skip }, async () => {
  await assert.rejects(insertAccount('Upper@example.com'), sqlState('23514'));
  await assert.rejects(insertAccount(' padded@example.com'), sqlState('23514'));
});

test('should reject an audit_log row whose actor_id has no account (foreign_key_violation, DD-08)', { skip }, async () => {
  await assert.rejects(
    db.pool.query(
      `INSERT INTO audit_log (id, actor_id, action, entity, entity_id, after) VALUES ($1, $2, 'test.action', 'test', $3, '{}')`,
      [randomUUID(), randomUUID(), randomUUID()],
    ),
    sqlState('23503'),
  );
});
