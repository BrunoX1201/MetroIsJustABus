import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEvent } from './envelope.js';

const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
// Same pattern as `$defs.utcInstant` in backend/contracts/events/*.schema.json.
const UTC_INSTANT = /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,6})?Z$/;

test('should build the envelope of conventions.md when given a type, producer, correlation id and payload', () => {
  const event = createEvent({
    eventType: 'disruption.registered',
    producer: 'core-api',
    correlationId: 'req-123',
    payload: { disruptionId: 'd1' },
    now: new Date('2026-12-09T07:00:00.000Z'),
  });

  assert.match(event.eventId, UUID_V7);
  assert.equal(event.eventType, 'disruption.registered');
  assert.equal(event.schemaVersion, 1);
  assert.equal(event.occurredAt, '2026-12-09T07:00:00.000Z');
  assert.match(event.occurredAt, UTC_INSTANT);
  assert.equal(event.producer, 'core-api');
  assert.equal(event.correlationId, 'req-123');
  assert.deepEqual(event.payload, { disruptionId: 'd1' });
  assert.deepEqual(Object.keys(event).sort(), [
    'correlationId', 'eventId', 'eventType', 'occurredAt', 'payload', 'producer', 'schemaVersion',
  ]);
});

test('should generate a different event id when two events are created', () => {
  const first = createEvent({ eventType: 'a.happened', producer: 'p', correlationId: 'c', payload: {} });
  const second = createEvent({ eventType: 'a.happened', producer: 'p', correlationId: 'c', payload: {} });

  assert.notEqual(first.eventId, second.eventId);
});

test('should keep an explicit schema version and event id when they are given', () => {
  const event = createEvent({
    eventType: 'a.happened',
    schemaVersion: 2,
    eventId: '0193a1b2-0000-7000-8000-000000000001',
    producer: 'p',
    correlationId: 'c',
    payload: {},
  });

  assert.equal(event.schemaVersion, 2);
  assert.equal(event.eventId, '0193a1b2-0000-7000-8000-000000000001');
});

test('should reject an empty correlation id when the event is created', () => {
  assert.throws(
    () => createEvent({ eventType: 'a.happened', producer: 'p', correlationId: '', payload: {} }),
    /correlationId/,
  );
});
