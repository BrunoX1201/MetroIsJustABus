import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, before, test } from 'node:test';
import express, { type RequestHandler } from 'express';
import { createRouter, publicRoute } from './auth.js';
import { configureProblem, sendProblem } from './problem.js';

const conflict = {
  type: 'https://metroisjustabus.example/problems/test-conflict',
  title: 'Test conflict',
  status: 409,
  detail: 'Only a test.',
};

const fail: RequestHandler = (request, response) => sendProblem(request, response, conflict);

let server: Server;
let baseUrl: string;

before(async () => {
  configureProblem({ publicPathPrefix: '/api' });
  const nested = createRouter();
  nested.get('/:id', publicRoute(), fail);
  const router = createRouter();
  router.use('/v1/things', nested);
  router.get('/v1/internal/thing', publicRoute(), fail);
  router.get('/v1/traced', publicRoute(), (request, response) => {
    response.locals.traceId = '4bf92f3577b34da6a3ce929d0e0e4736';
    sendProblem(request, response, conflict);
  });

  const app = express();
  app.use(router);
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Invalid test address');
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(() => new Promise<void>((resolve) => server.close(() => resolve())));

test('should send the public prefix plus the path without the query string as instance (ADR-0012)', async () => {
  const response = await fetch(`${baseUrl}/v1/things/42?email=ana@example.test`);
  assert.equal(response.status, 409);
  assert.match(response.headers.get('content-type') ?? '', /^application\/problem\+json/);
  assert.deepEqual(await response.json(), { ...conflict, instance: '/api/v1/things/42' });
});

test('should not add the public prefix when the path is internal (ADR-0012)', async () => {
  const response = await fetch(`${baseUrl}/v1/internal/thing?x=1`);
  assert.equal(response.status, 409);
  assert.equal(((await response.json()) as { instance: string }).instance, '/v1/internal/thing');
});

test('should include the trace ID when observability has set it (DD-06)', async () => {
  const response = await fetch(`${baseUrl}/v1/traced`);
  assert.equal(response.status, 409);
  assert.equal(((await response.json()) as { traceId: string }).traceId, '4bf92f3577b34da6a3ce929d0e0e4736');
});

test('should not add the public prefix when the internal path has other letter case, as Express routes it (review of #59)', async () => {
  const response = await fetch(`${baseUrl}/V1/Internal/thing`);
  assert.equal(response.status, 409);
  assert.equal(((await response.json()) as { instance: string }).instance, '/V1/Internal/thing');
});
