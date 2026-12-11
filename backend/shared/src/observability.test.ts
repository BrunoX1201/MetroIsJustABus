import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, before, test } from 'node:test';
import express from 'express';
import { configureAuth, createRouter, requireServiceToken } from './auth.js';
import { configureProblem } from './problem.js';
import { requestTrace } from './observability.js';

const serviceToken = 'test-service-token-0123456789abcdef-012345';
const suppliedTrace = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const tracePattern = /^(?!0{32}$)[0-9a-f]{32}$/;

let server: Server;
let baseUrl: string;

before(async () => {
  configureAuth({ jwtSecret: 'test-jwt-secret-0123456789abcdef-0123456789', serviceToken });
  configureProblem({ publicPathPrefix: '/api' });
  const router = createRouter();
  router.post('/v1/internal/ping', requireServiceToken(), (_request, response) => {
    response.json({ traceId: response.locals.traceId });
  });
  const app = express();
  app.use(requestTrace('core-api'));
  app.use(router);
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Invalid test address');
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(() => new Promise<void>((resolve) => server.close(() => resolve())));

test('should adopt a valid internal trace only after the service token is accepted (AC-02)', async () => {
  const response = await fetch(`${baseUrl}/v1/internal/ping`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${serviceToken}`, 'X-Trace-Id': suppliedTrace },
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-trace-id'), suppliedTrace);
  assert.deepEqual(await response.json(), { traceId: suppliedTrace });
});

test('should reject a bad service token with a fresh trace in the problem response (AC-02)', async () => {
  const response = await fetch(`${baseUrl}/v1/internal/ping`, {
    method: 'POST',
    headers: { Authorization: 'Bearer invalid-token', 'X-Trace-Id': suppliedTrace },
  });
  assert.equal(response.status, 401);
  const effective = response.headers.get('x-trace-id');
  assert.match(effective ?? '', tracePattern);
  assert.notEqual(effective, suppliedTrace);
  const body = await response.json() as { traceId?: string };
  assert.equal(body.traceId, effective);
});

test('should replace a malformed internal trace after authentication (AC-02)', async () => {
  const response = await fetch(`${baseUrl}/v1/internal/ping`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${serviceToken}`, 'X-Trace-Id': 'bad-id' },
  });
  assert.equal(response.status, 200);
  const effective = response.headers.get('x-trace-id');
  assert.match(effective ?? '', tracePattern);
  assert.deepEqual(await response.json(), { traceId: effective });
});
