import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Server } from 'node:http';
import { app } from './app.js';

const tracePattern = /^(?!0{32}$)[0-9a-f]{32}$/;
const suppliedTrace = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const red = process.env.OBS_RED === '1';
const pending = (task: string) => ({ todo: red ? false : `pending ${task}` });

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

test('should return a generated trace ID for a Core request without one (AC-01)', pending('TASK-OBS-04'), async () => {
  const response = await fetch(`${baseUrl}/health`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('x-trace-id') ?? '', tracePattern);
});

test('should ignore a client supplied trace ID at the public Core boundary (AC-02)', pending('TASK-OBS-04'), async () => {
  const response = await fetch(`${baseUrl}/health`, { headers: { 'X-Trace-Id': suppliedTrace } });
  const effective = response.headers.get('x-trace-id') ?? '';
  assert.match(effective, tracePattern);
  assert.notEqual(effective, suppliedTrace);
});

test('should reject a bad service token without adopting its trace ID (AC-02)', pending('TASK-OBS-04'), async () => {
  const response = await fetch(`${baseUrl}/v1/internal/validations`, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer invalid-service-token',
      'Content-Type': 'application/json',
      'X-Trace-Id': suppliedTrace,
    },
    body: '{}',
  });
  assert.equal(response.status, 401);
  const effective = response.headers.get('x-trace-id') ?? '';
  assert.match(effective, tracePattern);
  assert.notEqual(effective, suppliedTrace);
  const problem = await response.json() as { traceId?: string };
  assert.equal(problem.traceId, effective);
});

test('should expose normalized Core request metrics without raw identifiers (AC-05)', pending('TASK-OBS-06'), async () => {
  await fetch(`${baseUrl}/health`);
  await fetch(`${baseUrl}/missing/01938a60-1a2b-7c3d-8e4f-000000000001?email=private@example.org`);
  const response = await fetch(`${baseUrl}/metrics`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') ?? '', /^text\/plain/);
  const metrics = await response.text();
  assert.match(metrics, /http_requests_total/);
  assert.match(metrics, /service="core-api"/);
  assert.match(metrics, /route="\/health"/);
  assert.match(metrics, /route="unmatched"/);
  assert.doesNotMatch(metrics, /01938a60|private@example\.org/);
});

test('should keep Core health alive while exposing readiness separately (AC-06)', pending('TASK-OBS-06'), async () => {
  const health = await fetch(`${baseUrl}/health`);
  const ready = await fetch(`${baseUrl}/ready`);
  assert.equal(health.status, 200);
  assert.equal(ready.status, 200);
  assert.deepEqual(await ready.json(), { status: 'ready', service: 'core-api' });
});
