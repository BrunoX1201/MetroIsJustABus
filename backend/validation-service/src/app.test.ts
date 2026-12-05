import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer, type Server } from 'node:http';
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

test('health returns the validation service identity', async () => {
  const response = await fetch(`${baseUrl}/health`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'ok', service: 'validation-service' });
});

test('unknown routes are not presented as healthy', async () => {
  const response = await fetch(`${baseUrl}/missing`);
  assert.equal(response.status, 404);
});

test('NFR-2: Core indisponível termina a validação e recupera sem reinício', async () => {
  const previous = process.env.CORE_API_URL;
  const previousTimeout = process.env.CORE_REQUEST_TIMEOUT_MS;
  process.env.CORE_API_URL = 'http://127.0.0.1:1';
  process.env.CORE_REQUEST_TIMEOUT_MS = '100';
  const input = { ticketId: '019d0000-0000-7000-8000-000000000001', tripId: 'trip-sat-7', serviceDate: '2026-12-05', validatorAt: new Date().toISOString() };
  const headers = { 'Content-Type': 'application/json', 'Idempotency-Key': 'retry-validation-01' };
  try {
    const started = Date.now();
    const failed = await fetch(`${baseUrl}/v1/validation-attempts`, { method: 'POST', headers, body: JSON.stringify(input) });
    assert.equal(failed.status, 503);
    assert.ok(Date.now() - started < 3500);
    const core = createServer((_request, response) => { response.setHeader('content-type', 'application/json'); response.end(JSON.stringify({ decision: 'accepted', id: 'demo' })); }).listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => core.once('listening', resolve));
    const address = core.address();
    if (!address || typeof address === 'string') throw new Error('Invalid core address');
    process.env.CORE_API_URL = `http://127.0.0.1:${address.port}`;
    const recovered = await fetch(`${baseUrl}/v1/validation-attempts`, { method: 'POST', headers, body: JSON.stringify(input) });
    assert.equal(recovered.status, 200);
    assert.equal(((await recovered.json()) as { decision: string }).decision, 'accepted');
    await new Promise<void>((resolve) => core.close(() => resolve()));
  } finally {
    if (previous === undefined) delete process.env.CORE_API_URL; else process.env.CORE_API_URL = previous;
    if (previousTimeout === undefined) delete process.env.CORE_REQUEST_TIMEOUT_MS; else process.env.CORE_REQUEST_TIMEOUT_MS = previousTimeout;
  }
});

