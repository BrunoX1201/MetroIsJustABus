/**
 * Acceptance tests of `disruptions` (TASK-DIS-06) through the HTTP API with a real PostgreSQL:
 * AC-01..AC-12, AC-20, AC-21 and AC-24 of `.ai/sdd/specs/disruptions/requirements.md` §7.
 * AC-13..AC-19 are in disruptions.effective.test.ts and AC-22/AC-23 in outbox.relay.test.ts.
 * The network model is the in-memory one of test/support/network.ts (R-21).
 * Paths are the ones the core-api mounts (`/v1/...`); the browser reaches them under `/api`.
 */
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { v7 as uuidv7 } from 'uuid';
import { createPool } from '../../src/infra/db.js';
import { signTestToken } from '../support/auth.js';
import {
  assertValidEvent,
  at,
  call,
  D,
  HOUR,
  MINUTE,
  skip,
  startHarness,
  type ApiResponse,
  type Harness,
} from '../support/disruptions.js';
import { dep, L1, S_IN, S_OUT, T1, T2 } from '../support/network.js';

const PROBLEMS = 'https://metroisjustabus.example/problems';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const K1 = 'dis-key-K1';
const K2 = 'dis-key-K2';
const K3 = 'dis-key-K3';
const K4 = 'dis-key-K4';
const K5 = 'dis-key-K5';

let h: Harness;

before(async () => {
  if (skip) return;
  h = await startHarness('dis06');
});

after(async () => {
  if (h) await h.close();
});

beforeEach(async () => {
  if (h) await h.reset();
});

// ---------------------------------------------------------------------------------------------
// Helpers

/** The AC-01 body: a 10-minute delay of T1 from dep(T1,D) − 1 h to dep(T1,D) + 1 h. */
function ac01Body() {
  return {
    type: 'delay',
    tripIds: [T1],
    startsAt: at(dep(T1, D).getTime() - HOUR),
    endsAt: at(dep(T1, D).getTime() + HOUR),
    delayMinutes: 10,
  };
}

function register(body: unknown, key: string, token = h.st1.token): Promise<ApiResponse> {
  return h.call('POST', '/v1/disruptions', { token, key, body });
}

function update(id: string, body: unknown, key: string, token = h.st1.token): Promise<ApiResponse> {
  return h.call('PATCH', `/v1/disruptions/${id}`, { token, key, body });
}

function end(id: string, body: unknown, key: string, token = h.st1.token): Promise<ApiResponse> {
  return h.call('POST', `/v1/disruptions/${id}/end`, { token, key, body });
}

/** AC-01 done: returns the 201 body. */
async function givenAc01(): Promise<Record<string, unknown> & { id: string }> {
  const response = await register(ac01Body(), K1);
  assert.equal(response.status, 201, `AC-01 precondition: ${JSON.stringify(response.body)}`);
  return response.body;
}

function assertProblem(response: ApiResponse, status: number, type?: string): void {
  assert.equal(response.status, status, JSON.stringify(response.body));
  assert.match(response.headers.get('content-type') ?? '', /application\/problem\+json/);
  if (type) assert.equal(response.body.type, `${PROBLEMS}/${type}`);
}

async function auditRows(disruptionId?: string) {
  const { rows } = await h.db.pool.query<{ actor_id: string; action: string; entity_id: string; after: Record<string, unknown> }>(
    `SELECT actor_id, action, entity_id, after FROM audit_log
     WHERE entity = 'disruption' AND ($1::uuid IS NULL OR entity_id = $1) ORDER BY at, id`,
    [disruptionId ?? null],
  );
  return rows;
}

// ---------------------------------------------------------------------------------------------
// Registration

test('should register a delay with version 1, an audit row and a registered event when staff post it (AC-01)', { skip }, async () => {
  const response = await register(ac01Body(), K1);

  assert.equal(response.status, 201, JSON.stringify(response.body));
  assert.match(response.body.id, UUID);
  assert.equal(response.body.version, 1);
  assert.equal(response.body.status, 'active');
  assert.equal(response.body.type, 'delay');
  assert.equal(response.body.startsAt, ac01Body().startsAt);
  assert.equal(response.body.endsAt, ac01Body().endsAt);
  assert.equal(response.body.endedAt, null);
  assert.deepEqual(response.body.effect, { delayMinutes: 10 });
  assert.equal(response.body.description, null);
  assert.deepEqual(response.body.targets, { lineIds: [], stopIds: [], tripIds: [T1] });

  assert.deepEqual(await h.counts(), { disruptions: 1, audit: 1, outbox: 1 });
  const [audit] = await auditRows();
  assert.equal(audit!.actor_id, h.st1.accountId);
  assert.equal(audit!.action, 'disruption.register');
  assert.equal(audit!.entity_id, response.body.id);

  const [event] = await h.events('disruption.registered');
  assert.ok(event, 'no disruption.registered event in the outbox');
  assertValidEvent(event);
  assert.ok(event.payload.affected.tripIds.includes(T1));
  assert.equal(event.payload.type, 'delay');
  assert.equal(event.payload.version, 1);
});

test('should replay the original response without new effects when the same request is repeated with K1 (AC-02)', { skip }, async () => {
  const first = await givenAc01();

  const repeat = await register(ac01Body(), K1);

  assert.equal(repeat.status, 201);
  assert.deepEqual(repeat.body, first);
  assert.equal(repeat.headers.get('idempotency-replayed'), 'true');
  assert.deepEqual(await h.counts(), { disruptions: 1, audit: 1, outbox: 1 });
});

test('should answer 409 without effects when K1 is reused with a different body (AC-03)', { skip }, async () => {
  await givenAc01();

  const response = await register({ ...ac01Body(), delayMinutes: 20 }, K1);

  assertProblem(response, 409, 'idempotency-key-reused');
  assert.deepEqual(await h.counts(), { disruptions: 1, audit: 1, outbox: 1 });
});

test('should answer 400 without effects when the Idempotency-Key is missing or too short (AC-04)', { skip }, async () => {
  const missing = await h.call('POST', '/v1/disruptions', { token: h.st1.token, body: ac01Body() });
  const short = await register(ac01Body(), 'abc');

  assertProblem(missing, 400, 'validation-error');
  assertProblem(short, 400, 'validation-error');
  assert.deepEqual(await h.counts(), { disruptions: 0, audit: 0, outbox: 0 });
});

test('should answer 401 without a token and 403 for a passenger, and list publicly without a token (AC-05)', { skip }, async () => {
  const anonymous = await h.call('POST', '/v1/disruptions', { key: K1, body: ac01Body() });
  const passenger = await register(ac01Body(), K1, h.p1);

  assert.equal(anonymous.status, 401);
  assert.equal(passenger.status, 403);
  assert.deepEqual(await h.counts(), { disruptions: 0, audit: 0, outbox: 0 });
  const list = await h.call('GET', '/v1/disruptions');
  assert.equal(list.status, 200, JSON.stringify(list.body));
});

test('should answer 422 for rule violations and 400 for malformed effects, accepting a 600-minute delay (AC-06)', { skip }, async () => {
  const base = ac01Body();
  const now = h.clock.now.getTime();
  const rules: [string, unknown, string][] = [
    ['a', { ...base, endsAt: base.startsAt }, 'disruption-invalid-interval'],
    ['b', { type: 'delay', lineIds: [uuidv7()], startsAt: base.startsAt, endsAt: base.endsAt, delayMinutes: 5 }, 'disruption-target-not-found'],
    ['c', { type: 'delay', stopIds: [S_IN], startsAt: base.startsAt, endsAt: base.endsAt, delayMinutes: 5 }, 'disruption-invalid-target'],
    ['d', { type: 'diversion', lineIds: [L1], notServedStopIds: [S_OUT], startsAt: base.startsAt, endsAt: base.endsAt }, 'disruption-invalid-target'],
    ['e', { type: 'closure', lineIds: [L1], startsAt: base.startsAt, endsAt: base.endsAt }, 'disruption-invalid-target'],
    ['f-now', { ...base, startsAt: at(now - HOUR), endsAt: at(now) }, 'disruption-invalid-interval'],
    ['f-past', { ...base, startsAt: at(now - HOUR), endsAt: at(now - MINUTE) }, 'disruption-invalid-interval'],
  ];
  for (const [label, body, type] of rules) {
    const response = await register(body, `dis-ac06-rule-${label}`);
    assert.equal(response.status, 422, `case (${label}): ${JSON.stringify(response.body)}`);
    assertProblem(response, 422, type);
  }

  const shapes: [string, unknown][] = [
    ['delayMinutes 0', { ...base, delayMinutes: 0 }],
    ['actorId', { ...base, actorId: h.st2.accountId }],
    ['delay without delayMinutes', { type: 'delay', tripIds: [T1], startsAt: base.startsAt, endsAt: base.endsAt }],
    ['cancellation with delayMinutes', { ...base, type: 'cancellation' }],
    ['closure with notServedStopIds', { type: 'closure', stopIds: [S_IN], notServedStopIds: [S_IN], startsAt: base.startsAt }],
    ['diversion with []', { type: 'diversion', lineIds: [L1], notServedStopIds: [], startsAt: base.startsAt }],
  ];
  for (const [label, body] of shapes) {
    const response = await register(body, `dis-ac06-shape-${label.replaceAll(' ', '_')}`);
    assert.equal(response.status, 400, `case "${label}": ${JSON.stringify(response.body)}`);
    assertProblem(response, 400, 'validation-error');
  }
  assert.deepEqual(await h.counts(), { disruptions: 0, audit: 0, outbox: 0 });

  const long = await register({ ...base, delayMinutes: 600 }, 'dis-ac06-600');
  assert.equal(long.status, 201, JSON.stringify(long.body));
  assert.deepEqual(await h.counts(), { disruptions: 1, audit: 1, outbox: 1 });
});

// ---------------------------------------------------------------------------------------------
// Update and end

test('should update to version 2 with an audit row by ST2 and an updated event when staff patch it (AC-07)', { skip }, async () => {
  const registered = await givenAc01();
  const endsAt = at(dep(T2, D).getTime() + HOUR);

  const response = await update(registered.id, { expectedVersion: 1, delayMinutes: 15, endsAt }, K2, h.st2.token);

  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal(response.body.version, 2);
  assert.deepEqual(response.body.effect, { delayMinutes: 15 });
  assert.equal(response.body.endsAt, endsAt);
  const audit = await auditRows(registered.id);
  assert.equal(audit.length, 2);
  assert.equal(audit[1]!.actor_id, h.st2.accountId);
  assert.equal(audit[1]!.action, 'disruption.update');
  const updated = await h.events('disruption.updated');
  assert.equal(updated.length, 1);
  assertValidEvent(updated[0]!);
  assert.equal(updated[0]!.payload.version, 2);
});

test('should answer 409 for a stale version and 404 for an unknown id, without effects (AC-08)', { skip }, async () => {
  const registered = await givenAc01();
  const updated = await update(registered.id, { expectedVersion: 1, delayMinutes: 15 }, K2, h.st2.token);
  assert.equal(updated.status, 200, 'AC-07 precondition');

  const stale = await update(registered.id, { expectedVersion: 1, delayMinutes: 20 }, K3);

  assertProblem(stale, 409, 'disruption-version-conflict');
  assert.equal((await h.call('GET', `/v1/disruptions/${registered.id}`)).body.version, 2);
  assert.deepEqual(await h.counts(), { disruptions: 1, audit: 2, outbox: 2 });

  const unknown = uuidv7();
  assertProblem(await update(unknown, { expectedVersion: 1, delayMinutes: 20 }, 'dis-ac08-patch'), 404, 'disruption-not-found');
  assertProblem(await end(unknown, { expectedVersion: 1 }, 'dis-ac08-end'), 404, 'disruption-not-found');
  assert.deepEqual(await h.counts(), { disruptions: 1, audit: 2, outbox: 2 });
});

test('should accept one of two concurrent updates with version 1 and reject the other with 409 (AC-09)', { skip }, async () => {
  const registered = await givenAc01();

  const responses = await Promise.all([
    update(registered.id, { expectedVersion: 1, delayMinutes: 15 }, 'dis-ac09-a'),
    update(registered.id, { expectedVersion: 1, delayMinutes: 25 }, 'dis-ac09-b', h.st2.token),
  ]);

  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await h.call('GET', `/v1/disruptions/${registered.id}`)).body.version, 2);
  assert.equal((await auditRows(registered.id)).length, 2);
  assert.equal((await h.events('disruption.updated')).length, 1);
});

test('should reject a type change or an empty patch with 400 and an end before the start with 422 (AC-10)', { skip }, async () => {
  const registered = await givenAc01();

  const typeChange = await update(registered.id, { expectedVersion: 1, type: 'cancellation' }, 'dis-ac10-type');
  const empty = await update(registered.id, { expectedVersion: 1 }, 'dis-ac10-empty');
  const backwards = await update(
    registered.id,
    { expectedVersion: 1, endsAt: at(dep(T1, D).getTime() - 2 * HOUR) },
    'dis-ac10-interval',
  );

  assertProblem(typeChange, 400, 'validation-error');
  assertProblem(empty, 400, 'validation-error');
  assertProblem(backwards, 422, 'disruption-invalid-interval');
  assert.equal((await h.call('GET', `/v1/disruptions/${registered.id}`)).body.version, 1);
  assert.deepEqual(await h.counts(), { disruptions: 1, audit: 1, outbox: 1 });
});

test('should end the disruption at the server instant with version 2 and an ended event, still readable (AC-11)', { skip }, async () => {
  const registered = await givenAc01();

  const response = await end(registered.id, { expectedVersion: 1 }, K4);

  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal(response.body.status, 'ended');
  assert.equal(response.body.endedAt, at(h.clock.now));
  assert.equal(response.body.version, 2);
  const ended = await h.events('disruption.ended');
  assert.equal(ended.length, 1);
  assertValidEvent(ended[0]!);
  assert.equal(ended[0]!.payload.version, 2);
  const read = await h.call('GET', `/v1/disruptions/${registered.id}`);
  assert.equal(read.status, 200);
  assert.equal(read.body.status, 'ended');
});

test('should refuse to change or end an ended disruption and replay the end with K4 (AC-12)', { skip }, async () => {
  const registered = await givenAc01();
  const ended = await end(registered.id, { expectedVersion: 1 }, K4);
  assert.equal(ended.status, 200, 'AC-11 precondition');

  const change = await update(registered.id, { expectedVersion: 2, delayMinutes: 30 }, 'dis-ac12-patch');
  const again = await end(registered.id, { expectedVersion: 2 }, 'dis-ac12-end');

  assertProblem(change, 409, 'disruption-ended');
  assertProblem(again, 409, 'disruption-ended');
  assert.deepEqual(await h.counts(), { disruptions: 1, audit: 2, outbox: 2 });
  const replay = await end(registered.id, { expectedVersion: 1 }, K4);
  assert.equal(replay.status, 200);
  assert.deepEqual(replay.body, ended.body);
  assert.equal(replay.headers.get('idempotency-replayed'), 'true');
});

// ---------------------------------------------------------------------------------------------
// Consultation

test('should list active and scheduled publicly, all four to staff, and page with a cursor (AC-20)', { skip }, async () => {
  const now = h.clock.now.getTime();
  const lineDelay = (startsAt: number, endsAt: number | null) => ({
    type: 'delay',
    lineIds: [L1],
    startsAt: at(startsAt),
    ...(endsAt === null ? {} : { endsAt: at(endsAt) }),
    delayMinutes: 5,
  });
  const scheduled = await register(lineDelay(now + 24 * HOUR, null), 'dis-ac20-scheduled');
  const active = await register(lineDelay(now - HOUR, null), 'dis-ac20-active');
  const expired = await register(lineDelay(now - 2 * HOUR, now + 30 * MINUTE), 'dis-ac20-expired');
  const toEnd = await register(lineDelay(now - HOUR, null), 'dis-ac20-ended');
  for (const r of [scheduled, active, expired, toEnd]) assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal((await end(toEnd.body.id, { expectedVersion: 1 }, 'dis-ac20-end')).status, 200);
  h.clock.now = new Date(now + HOUR); // the third one is now expired

  const anonymous = await h.call('GET', `/v1/disruptions?lineId=${L1}`);
  assert.equal(anonymous.status, 200, JSON.stringify(anonymous.body));
  const statusById = new Map(anonymous.body.items.map((d: { id: string; status: string }) => [d.id, d.status]));
  assert.deepEqual(
    [...statusById.entries()].sort(),
    [
      [active.body.id, 'active'],
      [scheduled.body.id, 'scheduled'],
    ].sort(),
  );

  const all = 'status=active,scheduled,expired,ended';
  const staff = await h.call('GET', `/v1/disruptions?lineId=${L1}&${all}`, { token: h.st1.token });
  assert.equal(staff.status, 200);
  assert.deepEqual(
    staff.body.items.map((d: { status: string }) => d.status).sort(),
    ['active', 'ended', 'expired', 'scheduled'],
  );

  const passenger = await h.call('GET', `/v1/disruptions?lineId=${L1}&${all}`, { token: h.p1 });
  assert.equal(passenger.status, 200);
  assert.deepEqual(passenger.body.items.map((d: { status: string }) => d.status).sort(), ['active', 'scheduled']);

  const expiredToken = await signTestToken({ sub: h.st1.accountId, role: 'staff', expiresInSeconds: -60 });
  assert.equal((await h.call('GET', '/v1/disruptions', { token: expiredToken })).status, 401);

  const first = await h.call('GET', `/v1/disruptions?lineId=${L1}&limit=1`);
  assert.equal(first.status, 200);
  assert.equal(first.body.items.length, 1);
  assert.equal(typeof first.body.nextCursor, 'string');
  const second = await h.call('GET', `/v1/disruptions?lineId=${L1}&limit=1&cursor=${encodeURIComponent(first.body.nextCursor)}`);
  assert.equal(second.status, 200);
  assert.equal(second.body.items.length, 1);
  assert.notEqual(second.body.items[0].id, first.body.items[0].id);
  assert.deepEqual(
    [first.body.items[0].id, second.body.items[0].id].sort(),
    [scheduled.body.id, active.body.id].sort(),
  );
});

// ---------------------------------------------------------------------------------------------
// Failures

test('should leave no trace when the outbox write fails, and answer 503 when the database is down (AC-21)', { skip }, async () => {
  const pool = h.db.pool;
  await pool.query(`CREATE FUNCTION dis_fail_outbox() RETURNS trigger LANGUAGE plpgsql AS $$
                    BEGIN RAISE EXCEPTION 'forced outbox failure (DD-10)'; END $$`);
  const addTrigger = () =>
    pool.query('CREATE TRIGGER dis_fail_outbox BEFORE INSERT ON outbox_events FOR EACH ROW EXECUTE FUNCTION dis_fail_outbox()');
  const dropTrigger = () => pool.query('DROP TRIGGER dis_fail_outbox ON outbox_events');
  try {
    await addTrigger();
    const failed = await register(ac01Body(), K5);
    assertProblem(failed, 500);
    assert.deepEqual(await h.counts(), { disruptions: 0, audit: 0, outbox: 0 });

    await dropTrigger();
    const registered = await givenAc01();
    await addTrigger();
    assertProblem(await update(registered.id, { expectedVersion: 1, delayMinutes: 15 }, K2), 500);
    assertProblem(await end(registered.id, { expectedVersion: 1 }, K4), 500);
    assert.deepEqual(await h.counts(), { disruptions: 1, audit: 1, outbox: 1 });
    const read = await h.call('GET', `/v1/disruptions/${registered.id}`);
    assert.equal(read.body.version, 1);
    assert.equal(read.body.endedAt, null);
  } finally {
    await pool.query('DROP TRIGGER IF EXISTS dis_fail_outbox ON outbox_events');
    await pool.query('DROP FUNCTION dis_fail_outbox()');
  }

  // Database down: a pool to a closed port.
  const { createApp } = await import('../../src/app.js');
  const { fakeNetwork } = await import('../support/network.js');
  const deadPool = createPool({ connectionString: 'postgres://nobody:nothing@127.0.0.1:1/none' });
  const server = createApp({ pool: deadPool, network: fakeNetwork, now: () => h.clock.now }).listen(0, '127.0.0.1');
  try {
    await new Promise<void>((resolve) => server.once('listening', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Invalid test address');
    const down = await call(`http://127.0.0.1:${address.port}`, 'POST', '/v1/disruptions', {
      token: h.st1.token,
      key: 'dis-ac21-down',
      body: ac01Body(),
    });
    assertProblem(down, 503, 'service-unavailable');
    assert.ok(down.headers.get('retry-after'), 'Retry-After is missing');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await deadPool.end();
  }
});

// ---------------------------------------------------------------------------------------------
// History

test('should keep one audit row per version with the full response body as the new state (AC-24)', { skip }, async () => {
  const registered = await givenAc01();
  const updated = await update(
    registered.id,
    { expectedVersion: 1, delayMinutes: 15, endsAt: at(dep(T2, D).getTime() + HOUR) },
    K2,
    h.st2.token,
  );
  assert.equal(updated.status, 200, 'AC-07 precondition');

  const ended = await end(registered.id, { expectedVersion: 2 }, K4);

  assert.equal(ended.status, 200, JSON.stringify(ended.body));
  assert.equal(ended.body.status, 'ended');
  assert.equal(ended.body.version, 3);
  const audit = await auditRows(registered.id);
  assert.equal(audit.length, 3);
  assert.deepEqual(
    audit.map((row) => row.after.version),
    [1, 2, 3],
  );
  assert.deepEqual(
    audit.map((row) => row.actor_id),
    [h.st1.accountId, h.st2.accountId, h.st1.accountId],
  );
  assert.deepEqual(
    audit.map((row) => row.after),
    [registered, updated.body, ended.body],
  );
});
