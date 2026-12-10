import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import type pg from 'pg';
import { createApp } from '../../app.js';

test('should answer 503 with Retry-After when the database is unreachable while listing ticket types (design §6)', async () => {
  const down = Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:1'), { code: 'ECONNREFUSED' });
  const pool = { query: () => Promise.reject(down) } as unknown as pg.Pool;
  const server = createApp({ pool }).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));

  try {
    const { port } = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${port}/v1/ticket-types`);

    assert.equal(response.status, 503);
    assert.equal(response.headers.get('retry-after'), '5');
    assert.match(response.headers.get('content-type') ?? '', /^application\/problem\+json/);
    assert.doesNotMatch(await response.text(), /ECONNREFUSED/, 'no internal details');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
