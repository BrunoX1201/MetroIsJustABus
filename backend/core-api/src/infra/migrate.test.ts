import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { after, test } from 'node:test';
import pg from 'pg';
import { MIGRATIONS_DIR, runMigrations } from './migrate.js';

// TASK-TP-13: the migrator the containers run (ADR-0010), on an empty schema dropped at the end.
const connectionString = process.env.TEST_DATABASE_URL;
const skip = !connectionString && !process.env.CI ? 'Set TEST_DATABASE_URL to run PostgreSQL integration tests' : false;
const schema = `tp13_${randomUUID().replaceAll('-', '')}`;

after(async () => {
  if (skip || !connectionString) return;
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
  } finally {
    await client.end();
  }
});

test('should create the core tables once when the migrator runs twice', { skip }, async () => {
  assert.ok(connectionString, 'TEST_DATABASE_URL is required in CI');
  await runMigrations({ databaseUrl: connectionString, schema });
  await runMigrations({ databaseUrl: connectionString, schema });

  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    const tables = await client.query<{ tablename: string }>(
      'SELECT tablename FROM pg_tables WHERE schemaname = $1',
      [schema],
    );
    const names = tables.rows.map((row) => row.tablename);
    for (const table of ['ticket_types', 'ticket_purchases', 'tickets', 'accounts']) {
      assert.ok(names.includes(table), `missing table ${table}`);
    }

    const applied = await client.query<{ name: string }>(`SELECT name FROM ${schema}.pgmigrations`);
    const ids = applied.rows.map((row) => row.name);
    assert.equal(new Set(ids).size, ids.length, 'a migration was applied twice');
    // Every file in the folder, so a new migration does not break this test (review of PR #70).
    assert.equal(ids.length, readdirSync(MIGRATIONS_DIR).length);
  } finally {
    await client.end();
  }
});
