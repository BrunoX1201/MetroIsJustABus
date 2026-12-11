import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createTestDatabase } from '../support/database.js';

const run = promisify(execFile);
const require = createRequire(import.meta.url);
const core = fileURLToPath(new URL('../../', import.meta.url));
const tables = [
  'lines', 'stops', 'line_stops', 'schedule_versions', 'schedule_stop_times',
  'trips', 'trip_versions', 'trip_stop_times',
] as const;
const connectionString = process.env.TEST_DATABASE_URL;
const skip = !connectionString && !process.env.CI ? 'Set TEST_DATABASE_URL to use disposable PostgreSQL' : false;
let staging: string;

before(async () => {
  assert.ok(existsSync(join(core, 'src', 'seed-network.ts')), 'the operational seed entry point must exist');
  staging = await mkdtemp(join(core, '.seed-cli-'));
  // CI runs npm test before the full build. Compile the entry point and its imports in isolation.
  const config = join(staging, 'tsconfig.json');
  await writeFile(config, JSON.stringify({
    extends: '../tsconfig.json',
    compilerOptions: { rootDir: '../src', outDir: './dist' },
    include: ['../src/seed-network.ts'],
  }));
  await run(process.execPath, [require.resolve('typescript/bin/tsc'), '-p', config], { cwd: core, timeout: 30_000 });
  await cp(join(core, 'seed'), join(staging, 'seed'), { recursive: true });
  await mkdir(join(staging, 'unrelated'));
});

after(async () => {
  if (staging) await rm(staging, { recursive: true, force: true });
});

function executeSeed(databaseUrl?: string) {
  return run(process.execPath, [join(staging, 'dist', 'seed-network.js')], {
    cwd: join(staging, 'unrelated'),
    env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, DATABASE_URL: databaseUrl },
    timeout: 20_000,
  });
}

function expectProcessFailure(message: RegExp, secret?: string) {
  return (error: unknown) => {
    const failure = error as { code?: unknown; stdout?: string; stderr?: string };
    assert.equal(failure.code, 1, 'expected a regular process exit with code 1');
    assert.match(failure.stderr ?? '', message);
    if (secret) assert.ok(!`${failure.stdout ?? ''}${failure.stderr ?? ''}`.includes(secret));
    return true;
  };
}

test('should reject missing and invalid DATABASE_URL without exposing credentials', async () => {
  await assert.rejects(executeSeed(), expectProcessFailure(/DATABASE_URL/));
  const secret = 'seed-cli-test-secret';
  await assert.rejects(executeSeed(`https://test:${secret}@localhost/catalogue`), expectProcessFailure(/DATABASE_URL/, secret));
});

test('should install the compiled seed, repeat without writes, and reject incompatible data', { skip }, async () => {
  assert.ok(connectionString);
  const db = await createTestDatabase(connectionString, 'seed_cli');
  try {
    await executeSeed(db.url);
    const counts = await Promise.all(tables.map(async (table) => {
      const { rows } = await db.pool.query<{ count: number }>(`SELECT count(*)::int AS count FROM ${table}`);
      return rows[0].count;
    }));
    assert.deepEqual(counts, [5, 39, 412, 1025, 16162, 0, 0, 0]);

    const ids = await db.pool.query(`
      SELECT id FROM lines WHERE source_code = 'U1'
      UNION ALL SELECT id FROM stops WHERE source_stop_id = '273'
      UNION ALL SELECT schedule_id FROM schedule_versions WHERE source_trip_id = 'u1-DU-0-854'
      UNION ALL SELECT id FROM schedule_versions WHERE source_trip_id = 'u1-DU-0-854'
      ORDER BY id`);
    assert.deepEqual(ids.rows.map(({ id }) => id), ['101', '401', '473', '501'].map((suffix) =>
      `01900000-0000-7000-8000-${suffix.padStart(12, '0')}`));
    const publication = () => db.pool.query(`
      SELECT id, published_at::text, effective_from::text,
             effective_from = (published_at AT TIME ZONE 'Europe/Lisbon')::date - 1 AS correct_vigency
      FROM schedule_versions ORDER BY id`);
    const initial = (await publication()).rows;
    assert.equal(initial.length, 1025);
    assert.ok(initial.every(({ correct_vigency }) => correct_vigency));

    await db.pool.query(`
      CREATE SEQUENCE seed_cli_write_attempt;
      CREATE FUNCTION reject_seed_cli_write() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        PERFORM nextval('seed_cli_write_attempt');
        RAISE EXCEPTION 'seed CLI attempted a write';
      END
      $$`);
    for (const table of tables) {
      await db.pool.query(`CREATE TRIGGER reject_seed_cli_write BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE
        ON ${table} FOR EACH STATEMENT EXECUTE FUNCTION reject_seed_cli_write()`);
    }
    await executeSeed(db.url);
    assert.equal((await db.pool.query('SELECT is_called FROM seed_cli_write_attempt')).rows[0].is_called, false);
    assert.deepEqual((await publication()).rows, initial);

    await db.pool.query('DROP TRIGGER reject_seed_cli_write ON schedule_stop_times');
    const changed = await db.pool.query(`
      UPDATE schedule_stop_times SET local_time = '05:05:01'
      WHERE id = '01900000-0000-7000-8000-000000070101' RETURNING id, local_time::text`);
    assert.equal(changed.rowCount, 1);
    await assert.rejects(executeSeed(db.url), expectProcessFailure(/seed-network:.*failed/i, db.url));
    assert.deepEqual((await db.pool.query('SELECT id, local_time::text FROM schedule_stop_times WHERE id = $1',
      [changed.rows[0].id])).rows, changed.rows);
    assert.deepEqual((await publication()).rows, initial);
  } finally {
    await db.drop();
  }
});
