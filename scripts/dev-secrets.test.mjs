import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ensureDevelopmentSecrets } from './dev-secrets.mjs';

test('P-1: local development without explicit secrets provisions two distinct 256-bit values', () => {
  const env = {};
  const generated = ensureDevelopmentSecrets(env);
  assert.deepEqual(generated, ['AUTH_JWT_SECRET', 'SERVICE_TOKEN']);
  for (const name of generated) assert.match(env[name], /^[0-9a-f]{64}$/);
  assert.notEqual(env.AUTH_JWT_SECRET, env.SERVICE_TOKEN);
});

test('P-1: existing user-provided values are never silently replaced', () => {
  const env = { AUTH_JWT_SECRET: 'explicit-secret-value', SERVICE_TOKEN: 'explicit-service-token' };
  const generated = ensureDevelopmentSecrets(env, () => { throw new Error('random generator should not run'); });
  assert.deepEqual(generated, []);
  assert.equal(env.AUTH_JWT_SECRET, 'explicit-secret-value');
  assert.equal(env.SERVICE_TOKEN, 'explicit-service-token');
});

test('P-1: blank variable generates only the missing secret, preserving the other', () => {
  const env = { AUTH_JWT_SECRET: '', SERVICE_TOKEN: 'explicit-service-token' };
  const generated = ensureDevelopmentSecrets(env);
  assert.deepEqual(generated, ['AUTH_JWT_SECRET']);
  assert.match(env.AUTH_JWT_SECRET, /^[0-9a-f]{64}$/);
  assert.equal(env.SERVICE_TOKEN, 'explicit-service-token');
});

test('P-1: each development invocation generates fresh in-memory values', () => {
  const first = {};
  const second = {};
  ensureDevelopmentSecrets(first);
  ensureDevelopmentSecrets(second);
  assert.notEqual(first.AUTH_JWT_SECRET, second.AUTH_JWT_SECRET);
  assert.notEqual(first.SERVICE_TOKEN, second.SERVICE_TOKEN);
});
