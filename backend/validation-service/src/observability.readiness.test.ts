import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, before, test } from 'node:test';
import type pg from 'pg';
import { createApp } from './app.js';

let server: Server;
let url: string;
let healthy = false;
let probeCount = 0;

before(async () => {
  const pool = {
    query: async () => {
      probeCount++;
      if (!healthy) throw new Error('test database unavailable: sensitive diagnostic');
      return { rows: [{ '?column?': 1 }] };
    },
  } as unknown as pg.Pool;
  server = createApp({ pool }).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Invalid test address');
  url = 'http://127.0.0.1:' + address.port;
});

after(() => new Promise<void>((resolve) => server.close(() => resolve())));

test('OBS-06/AC-06: validation-service health remains live while PostgreSQL is unavailable', async () => {
  healthy = false;
  const initialProbes = probeCount;
  const health = await fetch(url + '/health');
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: 'ok', service: 'validation-service' });
  assert.equal(probeCount, initialProbes, 'health must not query PostgreSQL');

  const ready = await fetch(url + '/ready');
  assert.equal(ready.status, 503);
  assert.deepEqual(await ready.json(), {
    status: 'not_ready', service: 'validation-service', dependencies: ['postgres'],
  });
  assert.match(ready.headers.get('x-trace-id') ?? '', /^(?!0{32}$)[a-f0-9]{32}$/);
});

test('OBS-06/AC-06: readiness recovers without restarting validation-service', async () => {
  healthy = true;
  const ready = await fetch(url + '/ready');
  assert.equal(ready.status, 200);
  assert.deepEqual(await ready.json(), { status: 'ready', service: 'validation-service' });
  assert.ok(probeCount >= 2, 'readiness must probe the real injected pool');
});

test('OBS-06/AC-05: metrics do not leak PostgreSQL errors or requests', async () => {
  healthy = false;
  await fetch(url + '/ready');
  const metrics = await fetch(url + '/metrics');
  assert.equal(metrics.status, 200);
  const content = await metrics.text();
  assert.match(content, /http_requests_total/);
  assert.doesNotMatch(content, /sensitive diagnostic|database unavailable/);
});
