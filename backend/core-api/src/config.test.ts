import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ConfigError, loadConfig, loadWorkersConfig } from './config.js';

const DATABASE_URL = 'postgres://metro_core:metro_core_dev@127.0.0.1:55432/metro_core';

test('should return the configuration with defaults when DATABASE_URL is set', () => {
  const config = loadConfig({ DATABASE_URL });

  assert.deepEqual(config, { port: 3001, host: '127.0.0.1', databaseUrl: DATABASE_URL, defaultTripCapacity: 50 });
});

test('should read PORT and HOST when they are set', () => {
  const config = loadConfig({ DATABASE_URL, PORT: '4001', HOST: '0.0.0.0' });

  assert.equal(config.port, 4001);
  assert.equal(config.host, '0.0.0.0');
});

test('should fail naming DATABASE_URL when it is missing', () => {
  assert.throws(() => loadConfig({}), (error: unknown) => {
    assert.ok(error instanceof ConfigError, 'expected a ConfigError');
    assert.match(error.message, /DATABASE_URL/);
    return true;
  });
});

test('should fail naming DATABASE_URL when it is empty', () => {
  assert.throws(() => loadConfig({ DATABASE_URL: '  ' }), (error: unknown) => {
    assert.ok(error instanceof ConfigError, 'expected a ConfigError');
    assert.match(error.message, /DATABASE_URL/);
    return true;
  });
});

test('should fail when PORT is not a valid TCP port', () => {
  for (const PORT of ['abc', '0', '65536', '3001.5']) {
    assert.throws(() => loadConfig({ DATABASE_URL, PORT }), ConfigError, `PORT=${PORT}`);
  }
});

// AC-11 (occupancy-usage REQ-OCC-02, FD-01, R-04): DEFAULT_TRIP_CAPACITY, /^\d+$/ in 1..2147483647, default 50.
test('should default DEFAULT_TRIP_CAPACITY to 50 when it is unset, empty or blank (AC-11)', () => {
  for (const DEFAULT_TRIP_CAPACITY of [undefined, '', '   ']) {
    assert.equal(loadConfig({ DATABASE_URL, DEFAULT_TRIP_CAPACITY }).defaultTripCapacity, 50, `DEFAULT_TRIP_CAPACITY=${JSON.stringify(DEFAULT_TRIP_CAPACITY)}`);
  }
});

test('should read DEFAULT_TRIP_CAPACITY up to 2147483647 when it is a decimal integer (AC-11)', () => {
  assert.equal(loadConfig({ DATABASE_URL, DEFAULT_TRIP_CAPACITY: '500' }).defaultTripCapacity, 500);
  assert.equal(loadConfig({ DATABASE_URL, DEFAULT_TRIP_CAPACITY: '1' }).defaultTripCapacity, 1);
  assert.equal(loadConfig({ DATABASE_URL, DEFAULT_TRIP_CAPACITY: '2147483647' }).defaultTripCapacity, 2147483647);
});

test('should fail with ConfigError when DEFAULT_TRIP_CAPACITY is invalid (AC-11)', () => {
  for (const DEFAULT_TRIP_CAPACITY of ['0', '-5', 'abc', '50.5', '1e2', '2147483648']) {
    assert.throws(() => loadConfig({ DATABASE_URL, DEFAULT_TRIP_CAPACITY }), ConfigError, `DEFAULT_TRIP_CAPACITY=${DEFAULT_TRIP_CAPACITY}`);
  }
});

test('should enable the workers by default and read the AMQP URL and poll period (ADR-0014)', () => {
  assert.deepEqual(loadWorkersConfig({ RABBITMQ_URL: 'amqp://u:p@h:5672' }), { enabled: true, amqpUrl: 'amqp://u:p@h:5672', outboxPollMs: 1000 });
  assert.deepEqual(loadWorkersConfig({ AMQP_URL: 'amqp://h', OUTBOX_POLL_MS: '250', WORKERS: 'ON' }), { enabled: true, amqpUrl: 'amqp://h', outboxPollMs: 250 });
});

test('should not need an AMQP URL when WORKERS=off', () => {
  assert.deepEqual(loadWorkersConfig({ WORKERS: 'off' }), { enabled: false });
});

test('should fail on a missing AMQP URL, an unknown WORKERS value or a bad poll period', () => {
  assert.throws(() => loadWorkersConfig({}), /RABBITMQ_URL/);
  assert.throws(() => loadWorkersConfig({ WORKERS: 'yes', RABBITMQ_URL: 'amqp://h' }), /WORKERS/);
  assert.throws(() => loadWorkersConfig({ RABBITMQ_URL: 'amqp://h', OUTBOX_POLL_MS: 'fast' }), /OUTBOX_POLL_MS/);
});
