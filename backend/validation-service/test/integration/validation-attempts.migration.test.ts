/**
 * TASK-VAL-03: migrations and schema constraints of metro_validation (design §3.1, ADR-0010).
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { v7 as uuidv7 } from 'uuid';
import { MIGRATIONS_DIR, runMigrations } from '../../src/infra/migrate.js';
import { createTestDatabase, resolveValidationDatabaseUrl, type TestDatabase } from '../support/database.js';

const connectionString = resolveValidationDatabaseUrl();
const skip =
  !connectionString && !process.env.CI
    ? 'Set TEST_VALIDATION_DATABASE_URL or TEST_DATABASE_URL to run PostgreSQL integration tests'
    : false;

const migrateCli = fileURLToPath(new URL('../../src/migrate-cli.ts', import.meta.url));
const entry = fileURLToPath(new URL('../../src/index.ts', import.meta.url));

let db: TestDatabase;

before(async () => {
  if (skip) return;
  assert.ok(connectionString, 'TEST_VALIDATION_DATABASE_URL or TEST_DATABASE_URL is required in CI');
  db = await createTestDatabase(connectionString, 'val03');
});

after(async () => {
  if (skip) return;
  await db?.drop();
});

const HASH = 'a'.repeat(64);
const TRACE_ID = '4bf92f3577b34da6a3ce929d0e0e4736';

function sqlState(code: string) {
  return (error: unknown) => {
    assert.equal((error as { code?: string }).code, code, `expected SQLSTATE ${code}, got ${String(error)}`);
    return true;
  };
}

async function dropSchema(schema: string): Promise<void> {
  assert.ok(connectionString);
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
  } finally {
    await client.end();
  }
}

async function insertAttempt(overrides: {
  operationId?: string;
  attemptCount?: number;
  status?: string;
  lastOutcome?: string | null;
} = {}): Promise<void> {
  await db.pool.query(
    `INSERT INTO validation_attempts
       (id, operation_id, request_hash, ticket_id, trip_id, validator_id, staff_account_id,
        client_time, attempt_count, status, last_outcome, last_trace_id)
     VALUES ($1, $2, $3, $4, $5, 'VAL-01', $6, '2026-07-10T08:00:00Z', $7, $8, $9, $10)`,
    [
      uuidv7(),
      overrides.operationId ?? `val-op-${randomUUID()}`,
      HASH,
      uuidv7(),
      uuidv7(),
      uuidv7(),
      overrides.attemptCount ?? 1,
      overrides.status ?? 'pending',
      overrides.lastOutcome ?? null,
      TRACE_ID,
    ],
  );
}

test('should create validation_attempts once when runMigrations runs twice on an empty schema', { skip }, async () => {
  assert.ok(connectionString);
  await runMigrations({ databaseUrl: connectionString, schema: db.schema });

  const tables = await db.pool.query<{ table_name: string }>(
    `SELECT table_name FROM information_schema.tables
      WHERE table_schema = $1 AND table_name <> 'pgmigrations' ORDER BY table_name`,
    [db.schema],
  );
  assert.deepEqual(tables.rows.map((row) => row.table_name), ['validation_attempts']);

  const applied = await db.pool.query<{ name: string }>('SELECT name FROM pgmigrations');
  const ids = applied.rows.map((row) => row.name);
  assert.equal(new Set(ids).size, ids.length, 'a migration was applied twice');
  assert.equal(ids.length, readdirSync(MIGRATIONS_DIR).length);
});

test('should reject a duplicate operation_id in validation_attempts (unique_violation)', { skip }, async () => {
  await insertAttempt({ operationId: 'val-op-unique-01' });

  await assert.rejects(insertAttempt({ operationId: 'val-op-unique-01' }), sqlState('23505'));
});

test('should accept core_error status and reject invalid status, attempt_count or last_outcome (check_violation)', { skip }, async () => {
  await insertAttempt({ status: 'core_error' });
  await insertAttempt({ status: 'completed', lastOutcome: 'accepted' });
  await insertAttempt({ status: 'completed', lastOutcome: 'rejected' });

  await assert.rejects(insertAttempt({ status: 'unknown_status' }), sqlState('23514'));
  await assert.rejects(insertAttempt({ attemptCount: 0 }), sqlState('23514'));
  await assert.rejects(insertAttempt({ lastOutcome: 'unknown' }), sqlState('23514'));
});

test('should apply migrations through the one-shot migrate-cli script on an empty schema (ADR-0010)', { skip }, async () => {
  assert.ok(connectionString);
  const schema = `valcli_${randomUUID().replaceAll('-', '')}`;
  try {
    const exitCode = await new Promise<number | null>((resolve) => {
      const child = spawn(process.execPath, ['--import', 'tsx', '--conditions=development', migrateCli], {
        env: { ...process.env, DATABASE_URL: connectionString, MIGRATIONS_SCHEMA: schema },
      });
      const timer = setTimeout(() => child.kill(), 15_000);
      child.once('close', (code) => {
        clearTimeout(timer);
        resolve(code);
      });
    });

    assert.equal(exitCode, 0);
    const client = new pg.Client({ connectionString });
    await client.connect();
    try {
      const tables = await client.query<{ tablename: string }>(
        'SELECT tablename FROM pg_tables WHERE schemaname = $1',
        [schema],
      );
      assert.ok(tables.rows.some((row) => row.tablename === 'validation_attempts'));
    } finally {
      await client.end();
    }
  } finally {
    await dropSchema(schema);
  }
});

test('should apply migrations on startup when MIGRATE_ON_START is true', { skip }, async () => {
  assert.ok(connectionString);
  const schema = `valstart_${randomUUID().replaceAll('-', '')}`;
  try {
    const child = spawn(process.execPath, ['--import', 'tsx', '--conditions=development', entry], {
      env: {
        ...process.env,
        PORT: '39504',
        HOST: '127.0.0.1',
        DATABASE_URL: connectionString,
        MIGRATIONS_SCHEMA: schema,
        CORE_API_URL: 'http://127.0.0.1:3001',
        AUTH_JWT_SECRET: 'a'.repeat(32),
        SERVICE_TOKEN: 'b'.repeat(32),
        MIGRATE_ON_START: 'true',
      },
    });
    let output = '';
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => (output += chunk));
    const listening = new Promise<void>((resolve) =>
      child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
        output += chunk;
        if (output.includes('listening')) resolve();
      }),
    );
    const closed = new Promise<number | null>((resolve) => child.once('close', resolve));
    const kill = setTimeout(() => child.kill('SIGKILL'), 15_000);

    await Promise.race([listening, closed]);
    assert.equal(child.exitCode, null, `validation-service failed to start: ${output}`);
    child.kill('SIGTERM');
    await closed;
    clearTimeout(kill);

    const client = new pg.Client({ connectionString });
    await client.connect();
    try {
      const tables = await client.query<{ tablename: string }>(
        'SELECT tablename FROM pg_tables WHERE schemaname = $1',
        [schema],
      );
      assert.ok(tables.rows.some((row) => row.tablename === 'validation_attempts'));
    } finally {
      await client.end();
    }
  } finally {
    await dropSchema(schema);
  }
});
