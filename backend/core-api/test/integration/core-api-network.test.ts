/**
 * The real entry point (src/index.ts) reads the network tables (R-21 lifted): with the Metrobus seed,
 * registering a delay on U1 returns 201 and the event's `affected` lists U1's schedules.
 */
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { configureAuth } from '@metro/shared/auth';
import { installNetworkSeed } from '../../src/modules/network/network-seed.js';
import { createTestAccount } from '../support/accounts.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';

process.env.AUTH_JWT_SECRET ??= randomBytes(32).toString('hex');
configureAuth({ jwtSecret: process.env.AUTH_JWT_SECRET });

const connectionString = process.env.TEST_DATABASE_URL;
const skip = !connectionString && !process.env.CI ? 'Set TEST_DATABASE_URL to run PostgreSQL integration tests' : false;
const entry = fileURLToPath(new URL('../../src/index.ts', import.meta.url));
const U1 = '01900000-0000-7000-8000-000000000101';
const port = 39_600 + Math.floor(Math.random() * 300);

let db: TestDatabase;
let child: ChildProcess;

before(async () => {
  if (skip) return;
  db = await createTestDatabase(connectionString!, 'corenet');
  await installNetworkSeed(db.pool, {
    sourceDirectory: fileURLToPath(new URL('../../seed/metrobus/', import.meta.url)),
    now: () => new Date(),
  });
  child = spawn(process.execPath, ['--import', 'tsx', '--conditions=development', entry], {
    env: {
      ...process.env,
      DATABASE_URL: db.url,
      PORT: String(port),
      HOST: '127.0.0.1',
      WORKERS: 'off',
      SERVICE_TOKEN: randomBytes(32).toString('hex'),
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('core-api did not start')), 15_000);
    child.stdout!.setEncoding('utf8').on('data', (chunk: string) => {
      if (chunk.includes('listening')) {
        clearTimeout(timer);
        resolve();
      }
    });
    child.once('exit', (code) => reject(new Error(`core-api exited with ${code}`)));
  });
});

after(async () => {
  child?.kill();
  if (db) await db.drop();
});

test('POST /v1/disruptions returns 201 for a line of the seed, with its schedules in the event', { skip }, async () => {
  const staff = await createTestAccount(db.pool, { role: 'staff' });
  const startsAt = new Date(Math.ceil(Date.now() / 1000) * 1000 + 3_600_000);
  const iso = (d: Date) => d.toISOString().replace('.000Z', 'Z');
  const response = await fetch(`http://127.0.0.1:${port}/v1/disruptions`, {
    method: 'POST',
    headers: { authorization: `Bearer ${staff.token}`, 'idempotency-key': 'core-net-1', 'content-type': 'application/json' },
    body: JSON.stringify({
      type: 'delay',
      lineIds: [U1],
      startsAt: iso(startsAt),
      endsAt: iso(new Date(startsAt.getTime() + 24 * 3_600_000)),
      delayMinutes: 5,
    }),
  });
  assert.equal(response.status, 201, JSON.stringify(await response.clone().json()));

  const { rows } = await db.pool.query<{ envelope: { payload: { affected: { tripIds: string[]; stopIds: string[] } } } }>(
    `SELECT envelope FROM outbox_events WHERE event_type = 'disruption.registered'`,
  );
  assert.equal(rows.length, 1);
  assert.ok(rows[0].envelope.payload.affected.tripIds.length > 0, 'U1 has departures in the next 24 h');
  assert.ok(rows[0].envelope.payload.affected.stopIds.length > 0);
});
