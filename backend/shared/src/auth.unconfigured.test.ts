import assert from 'node:assert/strict';
import { test } from 'node:test';
import express from 'express';
import { createRouter, requireRole } from './auth.js';

// Own file (own process under node --test): configureAuth is never called here.
test('should answer 500 and not run the handler when a marker is used before configureAuth (DD-04)', async () => {
  let runs = 0;
  const router = createRouter();
  router.get('/x', requireRole('passenger'), (_request, response) => {
    runs += 1;
    response.end();
  });
  const app = express();
  app.use(router);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Invalid test address');
    const response = await fetch(`http://127.0.0.1:${address.port}/x`, { headers: { authorization: 'Bearer abc' } });
    assert.equal(response.status, 500);
    assert.equal(runs, 0);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
