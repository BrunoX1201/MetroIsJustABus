/**
 * Contract test of the disruption events (TASK-DIS-13, DD-09, R-14): the events the core-api
 * writes to the outbox for every type and operation, and the contract's examples, validate with
 * `ajv` (draft 2020-12, strict) against backend/contracts/events. The only producer-side check:
 * there is no runtime validation.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { assertValidEvent, at, D, HOUR, skip, startHarness, type Harness } from '../support/disruptions.js';
import { dep, L1, S_IN, S_IN2, T1 } from '../support/network.js';

const examples = fileURLToPath(new URL('../../../contracts/events/examples/', import.meta.url));

test('should accept the valid contract examples and reject the extra-field one with the strict schema', () => {
  const files = readdirSync(examples).filter((f) => f.endsWith('.json'));
  // At least one valid example and the extra-field one; more examples may be added to the contract.
  assert.ok(files.some((f) => !f.includes('extra-field')), 'no valid example');
  assert.ok(files.some((f) => f.includes('extra-field')), 'no extra-field example');
  for (const file of files) {
    const event = JSON.parse(readFileSync(`${examples}${file}`, 'utf8'));
    if (file.includes('extra-field')) assert.throws(() => assertValidEvent(event), /does not match/, file);
    else assertValidEvent(event);
  }
});

let h: Harness;

before(async () => {
  if (skip) return;
  h = await startHarness('dis13');
});

after(async () => {
  if (h) await h.close();
});

test('should write registered, updated and ended events that match the schema for every disruption type', { skip }, async () => {
  const interval = { startsAt: at(dep(T1, D).getTime() - HOUR), endsAt: at(dep(T1, D).getTime() + HOUR) };
  const bodies = [
    { type: 'delay', tripIds: [T1], ...interval, delayMinutes: 10, description: 'Trânsito' },
    { type: 'cancellation', lineIds: [L1], ...interval },
    { type: 'diversion', lineIds: [L1], notServedStopIds: [S_IN], ...interval },
    { type: 'closure', stopIds: [S_IN2], startsAt: interval.startsAt },
  ];
  let key = 0;
  for (const body of bodies) {
    const registered = await h.call('POST', '/v1/disruptions', { token: h.st1.token, key: `dis-key-13-${++key}`, body });
    assert.equal(registered.status, 201, JSON.stringify(registered.body));
    const updated = await h.call('PATCH', `/v1/disruptions/${registered.body.id}`, {
      token: h.st1.token,
      key: `dis-key-13-${++key}`,
      body: { expectedVersion: 1, description: 'Atualizado' },
    });
    assert.equal(updated.status, 200, JSON.stringify(updated.body));
    const ended = await h.call('POST', `/v1/disruptions/${registered.body.id}/end`, { token: h.st1.token, key: `dis-key-13-${++key}`, body: { expectedVersion: 2 } });
    assert.equal(ended.status, 200, JSON.stringify(ended.body));
  }

  const events = await h.events();
  assert.equal(events.length, 12);
  for (const event of events) assertValidEvent(event);
  assert.deepEqual(
    [...new Set(events.map((e) => `${e.eventType}:${e.payload.type}`))].sort(),
    ['delay', 'cancellation', 'diversion', 'closure'].flatMap((t) => ['registered', 'updated', 'ended'].map((k) => `disruption.${k}:${t}`)).sort(),
  );
});
