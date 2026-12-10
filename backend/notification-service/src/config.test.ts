import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ConfigError, loadConfig } from './config.js';

const SECRET = 'a'.repeat(64);
const BASE = {
  DATABASE_URL: 'postgres://u:p@localhost:5432/metro_notifications',
  AMQP_URL: 'amqp://u:p@localhost:5672',
  AUTH_JWT_SECRET: SECRET,
};

test('should read the configuration with defaults when the required variables are set', () => {
  assert.deepEqual(loadConfig(BASE), {
    port: 3003,
    host: '127.0.0.1',
    databaseUrl: BASE.DATABASE_URL,
    amqpUrl: BASE.AMQP_URL,
    auth: { jwtSecret: SECRET },
    consumerEnabled: true,
  });
});

test('should fail with a clear message when DATABASE_URL is missing', () => {
  assert.throws(
    () => loadConfig({ ...BASE, DATABASE_URL: undefined }),
    (error: unknown) => error instanceof ConfigError && /DATABASE_URL/.test(error.message),
  );
});

test('should name every missing variable when several are missing', () => {
  assert.throws(() => loadConfig({}), /DATABASE_URL, RABBITMQ_URL \(or AMQP_URL\), AUTH_JWT_SECRET/);
});

test('should read the broker URL from RABBITMQ_URL first and accept AMQP_URL', () => {
  const both = loadConfig({ ...BASE, RABBITMQ_URL: 'amqp://rabbit:5672' });
  const amqpOnly = loadConfig(BASE);

  assert.equal(both.amqpUrl, 'amqp://rabbit:5672');
  assert.equal(amqpOnly.amqpUrl, BASE.AMQP_URL);
});

test('should fail when AUTH_JWT_SECRET is shorter than 32 bytes', () => {
  assert.throws(() => loadConfig({ ...BASE, AUTH_JWT_SECRET: 'short' }), /at least 32 bytes/);
});

test('should read PORT, HOST and CONSUMER_ENABLED when they are set', () => {
  const config = loadConfig({ ...BASE, PORT: '4003', HOST: '0.0.0.0', CONSUMER_ENABLED: 'false' });

  assert.equal(config.port, 4003);
  assert.equal(config.host, '0.0.0.0');
  assert.equal(config.consumerEnabled, false);
});

test('should fail when PORT or CONSUMER_ENABLED are invalid', () => {
  assert.throws(() => loadConfig({ ...BASE, PORT: '70000' }), ConfigError);
  assert.throws(() => loadConfig({ ...BASE, CONSUMER_ENABLED: 'yes' }), ConfigError);
});
