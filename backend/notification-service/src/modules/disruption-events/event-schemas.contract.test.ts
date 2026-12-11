/**
 * Contract test of the consumer's event validation (TASK-NOT-08, DD-03; `backend/contracts/events/README.md`,
 * "Validação no consumidor"): the runtime `zod` validator must accept and reject the same events as
 * the tolerant copy of each JSON Schema (every `additionalProperties: false` removed), validated with
 * `ajv` 8 (draft 2020-12, strict). `ajv` is a devDependency and is only used here.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { parseDisruptionEvent } from './event.schemas.js';

const contracts = new URL('../../../../contracts/events/', import.meta.url);
const read = (path: string): unknown => JSON.parse(readFileSync(new URL(path, contracts), 'utf8'));

/** Removes `additionalProperties: false` at any depth (step 1 of "Validação no consumidor"). */
function tolerant(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(tolerant);
  if (schema === null || typeof schema !== 'object') return schema;
  const copy: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(schema)) {
    if (key === 'additionalProperties' && value === false) continue;
    copy[key] = tolerant(value);
  }
  return copy;
}

const ajv = new Ajv2020({ strict: true, allErrors: true });
const validators = {
  'disruption.registered': ajv.compile(tolerant(read('disruption.registered.v1.schema.json')) as object),
  'disruption.updated': ajv.compile(tolerant(read('disruption.updated.v1.schema.json')) as object),
  'disruption.ended': ajv.compile(tolerant(read('disruption.ended.v1.schema.json')) as object),
};

/** The tolerant JSON Schema verdict, with the consumer's rules for unknown type and version. */
function ajvAccepts(event: unknown): boolean {
  if (event === null || typeof event !== 'object') return false;
  const type = (event as { eventType?: unknown }).eventType;
  if (typeof type !== 'string' || !(type in validators)) return false;
  return validators[type as keyof typeof validators](event) === true;
}

const zodAccepts = (event: unknown): boolean => parseDisruptionEvent(event).success;

type Event = Record<string, unknown> & { payload: Record<string, unknown> };
const E_reg = read('examples/disruption.registered.v1.example.json') as Event;
const E_upd = read('examples/disruption.updated.v1.example.json') as Event;
const E_end = read('examples/disruption.ended.v1.example.json') as Event;
const E_div = read('examples/disruption.registered.v1.diversion.example.json') as Event;
const E_extra = read('examples/disruption.registered.v1.extra-field.example.json') as Event;

function variant(base: Event, change: (event: Event) => void): Event {
  const copy = structuredClone(base);
  change(copy);
  return copy;
}

const tripLabel = (E_div.payload.targets as { trips: Record<string, unknown>[] }).trips[0];
const withTrip = (change: (trip: Record<string, unknown>) => void) =>
  variant(E_div, (event) => {
    const trip = (event.payload.targets as { trips: Record<string, unknown>[] }).trips[0];
    change(trip);
  });

const VALID: [string, Event][] = [
  ['registered example', E_reg],
  ['updated example', E_upd],
  ['ended example', E_end],
  ['diversion example', E_div],
  ['extra-field example', E_extra],
  ['trip label after midnight (00:25:00, dayOffset 1)', withTrip((trip) => { trip.departureLocalTime = '00:25:00'; trip.dayOffset = 1; })],
  ['description null', variant(E_reg, (event) => { event.payload.description = null; })],
  ['occurredAt with microseconds', variant(E_reg, (event) => { event.occurredAt = '2026-12-09T06:55:00.123456Z'; })],
];

const INVALID: [string, Event][] = [
  ['registered without payload.affected', variant(E_reg, (event) => { delete event.payload.affected; })],
  ['unknown eventType', variant(E_reg, (event) => { event.eventType = 'disruption.paused'; })],
  ['schemaVersion 2', variant(E_reg, (event) => { event.schemaVersion = 2; })],
  ['delay on a stop', variant(E_reg, (event) => {
    event.payload.targets = { lines: [], trips: [], stops: [{ id: '00000000-0000-0000-0002-000000000001', name: 'A' }] };
  })],
  ['closure of a line', variant(E_reg, (event) => { event.payload.type = 'closure'; event.payload.effect = {}; })],
  ['delayMinutes 0', variant(E_reg, (event) => { event.payload.effect = { delayMinutes: 0 }; })],
  ['delayMinutes decimal', variant(E_reg, (event) => { event.payload.effect = { delayMinutes: 1.5 }; })],
  ['delay without delayMinutes', variant(E_reg, (event) => { event.payload.effect = {}; })],
  ['cancellation with an effect property', variant(E_reg, (event) => { event.payload.type = 'cancellation'; event.payload.effect = { delayMinutes: 5 }; })],
  ['diversion without not-served stops', variant(E_div, (event) => { event.payload.effect = { notServedStops: [] }; })],
  ['occurredAt without Z', variant(E_reg, (event) => { event.occurredAt = '2026-12-09T06:55:00'; })],
  ['eventId not v7', variant(E_reg, (event) => { event.eventId = '00000000-0000-4000-8000-000000000001'; })],
  ['disruptionId not v7', variant(E_reg, (event) => { event.payload.disruptionId = '00000000-0000-4000-8000-000000000001'; })],
  ['registered with version 2', variant(E_reg, (event) => { event.payload.version = 2; })],
  ['updated with version 1', variant(E_upd, (event) => { event.payload.version = 1; })],
  ['updated without previousAffected', variant(E_upd, (event) => { delete event.payload.previousAffected; })],
  ['ended without endedAt', variant(E_end, (event) => { event.payload.endedAt = null; })],
  ['registered with endedAt', variant(E_reg, (event) => { event.payload.endedAt = '2026-12-09T09:30:00Z'; })],
  ['without version', variant(E_reg, (event) => { delete event.payload.version; })],
  ['empty description', variant(E_reg, (event) => { event.payload.description = ''; })],
  ['empty correlationId', variant(E_reg, (event) => { event.correlationId = ''; })],
  ['producer other than core-api', variant(E_reg, (event) => { event.producer = 'someone'; })],
  ['repeated id in affected', variant(E_reg, (event) => {
    const affected = event.payload.affected as { lineIds: string[] };
    affected.lineIds = [affected.lineIds[0], affected.lineIds[0]];
  })],
  ['line label without code', variant(E_reg, (event) => {
    (event.payload.targets as { lines: Record<string, unknown>[] }).lines[0].code = '';
  })],
  ['trip label with the old departureTime only', withTrip((trip) => { delete trip.departureLocalTime; trip.departureTime = '08:15'; })],
  ['trip label at 24:25:00', withTrip((trip) => { trip.departureLocalTime = '24:25:00'; })],
  ['trip label without dayOffset', withTrip((trip) => { delete trip.dayOffset; })],
  ['trip label with a negative dayOffset', withTrip((trip) => { trip.dayOffset = -1; })],
  ['trip label with a decimal dayOffset', withTrip((trip) => { trip.dayOffset = 0.5; })],
  ['trip label with dayOffset as text', withTrip((trip) => { trip.dayOffset = '0'; })],
  ['trip label with an unknown dayType', withTrip((trip) => { trip.dayType = 'holiday'; })],
];

test('should accept every valid event in both validators when it follows the contract', () => {
  assert.ok(tripLabel, 'the diversion example has a trip label');
  for (const [name, event] of VALID) {
    assert.equal(ajvAccepts(event), true, `tolerant JSON Schema accepts ${name}`);
    assert.equal(zodAccepts(event), true, `zod accepts ${name}`);
  }
});

test('should reject every invalid variation in both validators when it breaks the contract', () => {
  for (const [name, event] of INVALID) {
    assert.equal(ajvAccepts(event), false, `tolerant JSON Schema rejects ${name}`);
    assert.equal(zodAccepts(event), false, `zod rejects ${name}`);
  }
});

test('should drop unknown fields when the extra-field example is parsed', () => {
  const result = parseDisruptionEvent(E_extra);

  assert.ok(result.success);
  assert.equal('tenant' in result.event, false);
  assert.equal('severity' in result.event.payload, false);
});

test('should reject values that are not events', () => {
  for (const value of [null, 42, 'text', [], {}]) {
    assert.equal(zodAccepts(value), false);
  }
});
