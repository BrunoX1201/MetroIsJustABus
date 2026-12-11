import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, before, test } from 'node:test';
import type pg from 'pg';
import { createApp } from './app.js';

let server: Server;
let baseUrl: string;

before(async () => {
  const unavailablePool = {
    query: async () => { throw new Error('test database unavailable'); },
  } as unknown as pg.Pool;
  server = createApp({ pool: unavailablePool }).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Invalid test address');
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(() => new Promise<void>((resolve) => server.close(() => resolve())));

test('should keep Core health alive and report only postgres when its pool fails (AC-06)', async () => {
  const health = await fetch(`${baseUrl}/health`);
  assert.equal(health.status, 200);
  const ready = await fetch(`${baseUrl}/ready`);
  assert.equal(ready.status, 503);
  assert.deepEqual(await ready.json(), { status: 'not_ready', service: 'core-api', dependencies: ['postgres'] });
  assert.match(ready.headers.get('x-trace-id') ?? '', /^(?!0{32}$)[0-9a-f]{32}$/);
});
