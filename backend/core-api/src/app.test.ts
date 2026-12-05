import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Server } from 'node:http';
import { app } from './app.js';

let server: Server;
let baseUrl: string;

before(async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Invalid test address');
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(() => new Promise<void>((resolve) => server.close(() => resolve())));

test('health returns the Core identity', async () => {
  const response = await fetch(`${baseUrl}/health`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'ok', service: 'core-api' });
});

test('unknown routes are not presented as healthy', async () => {
  const response = await fetch(`${baseUrl}/missing`);
  assert.equal(response.status, 404);
});

test('SYS-TRACE-01: installed image identifies its source commit', async () => {
  const previousTag = process.env.IMAGE_TAG;
  const previousSha = process.env.GITHUB_SHA;
  process.env.IMAGE_TAG = 'sha-0123456789abcdef0123456789abcdef01234567';
  process.env.GITHUB_SHA = '0123456789abcdef0123456789abcdef01234567';
  try {
    const response = await fetch(`${baseUrl}/version`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { service: 'core-api', imageTag: process.env.IMAGE_TAG, commit: process.env.GITHUB_SHA });
  } finally {
    if (previousTag === undefined) delete process.env.IMAGE_TAG; else process.env.IMAGE_TAG = previousTag;
    if (previousSha === undefined) delete process.env.GITHUB_SHA; else process.env.GITHUB_SHA = previousSha;
  }
});

