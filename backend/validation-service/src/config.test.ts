import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ConfigError, loadConfig } from './config.js';

const JWT_SECRET = 'a'.repeat(32);
const SERVICE_TOKEN = 'b'.repeat(32);
const BASE = {
  DATABASE_URL: 'postgres://metro_validation:dev@127.0.0.1:55432/metro_validation',
  CORE_API_URL: 'http://127.0.0.1:3001',
  AUTH_JWT_SECRET: JWT_SECRET,
  SERVICE_TOKEN,
};

test('should read the configuration with defaults when required variables are set', () => {
  assert.deepEqual(loadConfig(BASE), {
    port: 3002,
    host: '127.0.0.1',
    databaseUrl: BASE.DATABASE_URL,
    coreApiUrl: 'http://127.0.0.1:3001',
    coreTimeoutMs: 3_000,
    auth: { jwtSecret: JWT_SECRET, serviceToken: SERVICE_TOKEN },
    migrateOnStart: false,
  });
});

test('should read PORT, HOST, CORE_TIMEOUT_MS and MIGRATE_ON_START when they are set', () => {
  const config = loadConfig({
    ...BASE,
    PORT: '4002',
    HOST: '0.0.0.0',
    CORE_API_URL: 'http://core-api:3001///',
    CORE_TIMEOUT_MS: '2500',
    MIGRATE_ON_START: 'true',
  });

  assert.equal(config.port, 4002);
  assert.equal(config.host, '0.0.0.0');
  assert.equal(config.coreApiUrl, 'http://core-api:3001');
  assert.equal(config.coreTimeoutMs, 2500);
  assert.equal(config.migrateOnStart, true);
});

test('should name every missing required variable when several are missing', () => {
  assert.throws(
    () => loadConfig({}),
    (error: unknown) =>
      error instanceof ConfigError &&
      /DATABASE_URL, CORE_API_URL, AUTH_JWT_SECRET, SERVICE_TOKEN/.test(error.message),
  );
});

test('should fail when AUTH_JWT_SECRET or SERVICE_TOKEN is too short or identical', () => {
  assert.throws(() => loadConfig({ ...BASE, AUTH_JWT_SECRET: 'short' }), (error: unknown) => {
    assert.ok(error instanceof ConfigError);
    assert.match(error.message, /AUTH_JWT_SECRET/);
    return true;
  });
  assert.throws(() => loadConfig({ ...BASE, SERVICE_TOKEN: 'short' }), (error: unknown) => {
    assert.ok(error instanceof ConfigError);
    assert.match(error.message, /SERVICE_TOKEN/);
    return true;
  });
  assert.throws(() => loadConfig({ ...BASE, SERVICE_TOKEN: JWT_SECRET }), (error: unknown) => {
    assert.ok(error instanceof ConfigError);
    assert.match(error.message, /SERVICE_TOKEN/);
    return true;
  });
});

test('should fail when PORT, CORE_API_URL, CORE_TIMEOUT_MS or MIGRATE_ON_START is invalid', () => {
  for (const PORT of ['abc', '0', '65536', '3002.5']) {
    assert.throws(() => loadConfig({ ...BASE, PORT }), ConfigError, `PORT=${PORT}`);
  }
  for (const CORE_API_URL of ['not-a-url', 'ftp://core-api:3001']) {
    assert.throws(() => loadConfig({ ...BASE, CORE_API_URL }), ConfigError, `CORE_API_URL=${CORE_API_URL}`);
  }
  for (const CORE_TIMEOUT_MS of ['0', '-5', 'fast', '12.5']) {
    assert.throws(() => loadConfig({ ...BASE, CORE_TIMEOUT_MS }), ConfigError, `CORE_TIMEOUT_MS=${CORE_TIMEOUT_MS}`);
  }
  assert.throws(() => loadConfig({ ...BASE, MIGRATE_ON_START: 'yes' }), ConfigError);
});
