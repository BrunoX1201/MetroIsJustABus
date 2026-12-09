import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Client } from 'pg';

const connectionString = process.env.TEST_DATABASE_URL;

test('should execute SELECT 1 against the integration database', {
  skip: !connectionString && !process.env.CI ? 'Set TEST_DATABASE_URL to run PostgreSQL integration tests' : false,
}, async () => {
  assert.ok(connectionString, 'TEST_DATABASE_URL is required in CI');
  const client = new Client({ connectionString, connectionTimeoutMillis: 5_000, query_timeout: 5_000 });

  try {
    await client.connect();
    const result = await client.query('SELECT 1 AS value');
    assert.deepEqual(result.rows, [{ value: 1 }]);
  } finally {
    await client.end();
  }
});
