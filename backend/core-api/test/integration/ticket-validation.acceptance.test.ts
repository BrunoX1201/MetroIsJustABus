/**
 * Acceptance tests of `ticket-validation` on `core-api` (TASK-VAL-04):
 * one test per AC of `.ai/sdd/specs/ticket-validation/requirements.md` §7 covering the
 * authoritative Core transaction (`POST /v1/internal/validations`) against real PostgreSQL
 * (`metro_core`).
 *
 * Red-phase gate: set `VAL_RED=1` to run pending assertions as failing tests (exit 1);
 * without `VAL_RED=1`, pending tests still execute and log their AssertionErrors as `todo`
 * until TASK-VAL-05/06 removes each mark without changing assertions.
 */
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { v7 as uuidv7 } from 'uuid';
import {
  assertProblem,
  CLIENT_T0,
  CLIENT_T0_NORMALIZED,
  HOUR_MS,
  keyFor,
  MINUTE_MS,
  skip,
  startCoreValidationHarness,
  T0,
  TRACE_ID_PATTERN,
  TRIP_1,
  TRIP_2,
  TRIP_MISSING,
  UUID_V7_PATTERN,
  VALIDATOR,
  type CoreValidationHarness,
} from '../support/validations.js';

const red = process.env.VAL_RED === '1';

const pendingUntil: Record<string, string | undefined> = {
  'AC-01': 'TASK-VAL-05',
  'AC-02': 'TASK-VAL-05',
  'AC-03': 'TASK-VAL-05',
  'AC-04': 'TASK-VAL-05',
  'AC-05': 'TASK-VAL-05',
  'AC-06': 'TASK-VAL-05',
  'AC-07': 'TASK-VAL-05',
  'AC-08a': 'TASK-VAL-05/06',
  'AC-08b': 'TASK-VAL-05/06',
  'AC-09': 'TASK-VAL-05/06',
  'AC-12': 'TASK-VAL-05',
  'AC-13': 'TASK-VAL-05',
  'AC-14': 'TASK-VAL-05',
  'AC-15': 'TASK-VAL-05',
  'AC-17': 'TASK-VAL-05',
  'AC-20': 'TASK-VAL-05',
};

function options(ac: string) {
  const task = pendingUntil[ac];
  return { skip, todo: !red && task ? `pending ${task}` : false };
}

let h: CoreValidationHarness;

before(async () => {
  if (skip) return;
  h = await startCoreValidationHarness('val04core');
});

after(async () => {
  if (h) await h.close();
});

beforeEach(async () => {
  if (h) await h.reset();
});

function internalBody(overrides: {
  ticketId: string;
  tripId?: string;
  validatorId?: string;
  clientTime?: string;
  staffAccountId?: string;
}) {
  return {
    ticketId: overrides.ticketId,
    tripId: overrides.tripId ?? TRIP_1,
    validatorId: overrides.validatorId ?? VALIDATOR,
    clientTime: overrides.clientTime ?? CLIENT_T0,
    staffAccountId: overrides.staffAccountId ?? h.staff1.accountId,
  };
}

test('should accept an issued single ticket, exhaust it, record audit and increment trip occupancy when core validates K1 (AC-01)', options('AC-01'), async () => {
  const singleId = await h.insertTicket({ kind: 'journeys', status: 'issued' });

  const response = await h.callInternal({
    key: keyFor(1),
    body: internalBody({ ticketId: singleId, tripId: TRIP_1, clientTime: CLIENT_T0 }),
  });

  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal(response.headers.get('idempotency-replayed'), null);
  assert.match(response.headers.get('x-trace-id') ?? '', TRACE_ID_PATTERN);
  assert.match(String(response.body?.validationId), UUID_V7_PATTERN);
  assert.deepEqual(response.body, {
    validationId: response.body.validationId,
    outcome: 'accepted',
    reason: null,
    ticketId: singleId,
    tripId: TRIP_1,
    validatorId: VALIDATOR,
    clientTime: CLIENT_T0_NORMALIZED,
    validatedAt: T0.toISOString(),
    ticket: {
      id: singleId,
      status: 'exhausted',
      journeysUsed: 1,
      activatedAt: T0.toISOString(),
      expiresAt: null,
    },
  });

  const validations = await h.getValidations(keyFor(1));
  assert.equal(validations.length, 1);
  assert.equal(validations[0]!.staff_account_id, h.staff1.accountId);
  assert.equal(validations[0]!.outcome, 'accepted');
  assert.equal(validations[0]!.reason, null);

  const audits = await h.getAuditRows(response.body.validationId);
  assert.equal(audits.length, 1);
  assert.equal(audits[0]!.actor_id, h.staff1.accountId);
  assert.equal(audits[0]!.action, 'validation.record');
  assert.equal(audits[0]!.entity, 'ticket_validation');
  assert.equal(audits[0]!.entity_id, response.body.validationId);

  const ticket = await h.getTicket(singleId);
  assert.equal(ticket.status, 'exhausted');
  assert.equal(ticket.journeys_used, 1);
  assert.equal(ticket.activated_at?.toISOString(), T0.toISOString());

  assert.equal(await h.getOccupancy(TRIP_1), 1);
});

test('should activate an issued day pass on TRIP_1 and accept a second validation on TRIP_2 two hours later when core validates K2 and K3 (AC-02)', options('AC-02'), async () => {
  const dailyId = await h.insertTicket({ kind: 'duration', status: 'issued' });
  const expectedExpiresAt = '2026-07-11T08:00:00.000Z';

  const first = await h.callInternal({
    key: keyFor(2),
    body: internalBody({ ticketId: dailyId, tripId: TRIP_1 }),
  });

  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.equal(first.body?.outcome, 'accepted');
  assert.equal(first.body?.reason, null);
  assert.deepEqual(first.body?.ticket, {
    id: dailyId,
    status: 'active',
    journeysUsed: 1,
    activatedAt: T0.toISOString(),
    expiresAt: expectedExpiresAt,
  });
  assert.equal(await h.getOccupancy(TRIP_1), 1);

  h.clock.now = new Date(T0.getTime() + 2 * HOUR_MS);
  const second = await h.callInternal({
    key: keyFor(3),
    body: internalBody({
      ticketId: dailyId,
      tripId: TRIP_2,
      clientTime: new Date(T0.getTime() + 2 * HOUR_MS).toISOString(),
    }),
  });

  assert.equal(second.status, 200, JSON.stringify(second.body));
  assert.equal(second.body?.outcome, 'accepted');
  assert.equal(second.body?.reason, null);
  assert.deepEqual(second.body?.ticket, {
    id: dailyId,
    status: 'active',
    journeysUsed: 2,
    activatedAt: T0.toISOString(),
    expiresAt: expectedExpiresAt,
  });
  assert.equal(await h.getOccupancy(TRIP_2), 1);
});

test('should reject with already-validated-on-trip and leave ticket and occupancy unchanged when an already accepted day pass is validated again on TRIP_1 (AC-03)', options('AC-03'), async () => {
  const dailyId = await h.insertTicket({ kind: 'duration', status: 'issued' });

  const first = await h.callInternal({
    key: keyFor(2),
    body: internalBody({ ticketId: dailyId, tripId: TRIP_1 }),
  });
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.equal(first.body?.outcome, 'accepted');

  h.clock.now = new Date(T0.getTime() + 5 * MINUTE_MS);
  const second = await h.callInternal({
    key: keyFor(4),
    body: internalBody({ ticketId: dailyId, tripId: TRIP_1 }),
  });

  assert.equal(second.status, 200, JSON.stringify(second.body));
  assert.equal(second.body?.outcome, 'rejected');
  assert.equal(second.body?.reason, 'already-validated-on-trip');
  assert.equal(second.body?.ticket, null);

  const ticket = await h.getTicket(dailyId);
  assert.equal(ticket.status, 'active');
  assert.equal(ticket.journeys_used, 1);
  assert.equal(await h.getOccupancy(TRIP_1), 1);

  const storedRejection = await h.getValidations(keyFor(4));
  assert.equal(storedRejection.length, 1);
  assert.equal(storedRejection[0]!.outcome, 'rejected');
  assert.equal(storedRejection[0]!.reason, 'already-validated-on-trip');

  const audits = await h.getAuditRows(second.body.validationId);
  assert.equal(audits.length, 1);
  assert.equal(audits[0]!.actor_id, h.staff1.accountId);
  assert.equal(audits[0]!.action, 'validation.record');
  assert.equal(audits[0]!.entity, 'ticket_validation');
  assert.equal(audits[0]!.entity_id, second.body.validationId);
});

test('should reject exhausted, expired at boundary and missing tickets with 200 and persist all three rejections when core validates on TRIP_2 (AC-04)', options('AC-04'), async () => {
  const t1 = new Date('2026-07-11T08:00:00.000Z');
  const exhaustedId = await h.insertTicket({
    kind: 'journeys',
    status: 'exhausted',
    journeysUsed: 1,
    activatedAt: T0,
  });
  const expiringDailyId = await h.insertTicket({
    kind: 'duration',
    status: 'active',
    journeysUsed: 1,
    activatedAt: T0,
    expiresAt: t1,
  });
  const missingTicketId = uuidv7();

  h.clock.now = t1;

  const exhaustedResp = await h.callInternal({
    key: 'val-op-ac04-exhausted',
    body: internalBody({ ticketId: exhaustedId, tripId: TRIP_2 }),
  });
  const expiredResp = await h.callInternal({
    key: 'val-op-ac04-expired',
    body: internalBody({ ticketId: expiringDailyId, tripId: TRIP_2 }),
  });
  const missingResp = await h.callInternal({
    key: 'val-op-ac04-missing',
    body: internalBody({ ticketId: missingTicketId, tripId: TRIP_2 }),
  });

  for (const [resp, expectedReason] of [
    [exhaustedResp, 'ticket-exhausted'],
    [expiredResp, 'ticket-expired'],
    [missingResp, 'ticket-not-found'],
  ] as const) {
    assert.equal(resp.status, 200, `${expectedReason}: ${JSON.stringify(resp.body)}`);
    assert.equal(resp.body?.outcome, 'rejected');
    assert.equal(resp.body?.reason, expectedReason);
    assert.equal(resp.body?.ticket, null);
  }

  assert.equal((await h.getTicket(exhaustedId)).journeys_used, 1);
  assert.equal((await h.getTicket(expiringDailyId)).journeys_used, 1);
  assert.equal((await h.getTicket(expiringDailyId)).status, 'active');
  assert.equal(await h.getOccupancy(TRIP_2), 0);

  const validations = await h.getValidations();
  assert.equal(validations.length, 3);
  assert.deepEqual(
    validations.map((row) => [row.outcome, row.reason]),
    [
      ['rejected', 'ticket-exhausted'],
      ['rejected', 'ticket-expired'],
      ['rejected', 'ticket-not-found'],
    ],
  );

  const audits = await h.getAuditRows();
  assert.equal(audits.length, 3);
  for (const auditRow of audits) {
    assert.equal(auditRow.actor_id, h.staff1.accountId);
    assert.equal(auditRow.action, 'validation.record');
    assert.equal(auditRow.entity, 'ticket_validation');
  }
});

test('should decide expiration solely from the core UTC clock and ignore clientTime when clientTime disagrees with expires_at (AC-05)', options('AC-05'), async () => {
  const dailyId = await h.insertTicket({
    kind: 'duration',
    status: 'active',
    journeysUsed: 1,
    activatedAt: new Date(T0.getTime() - 24 * HOUR_MS),
    expiresAt: T0,
  });

  // Core clock is T0 + 1 min (expired), while clientTime is T0 - 10 min (appears unexpired).
  const coreAfter = new Date(T0.getTime() + MINUTE_MS);
  const clientBefore = new Date(T0.getTime() - 10 * MINUTE_MS);
  h.clock.now = coreAfter;

  const rejected = await h.callInternal({
    key: keyFor(5),
    body: internalBody({
      ticketId: dailyId,
      tripId: TRIP_2,
      clientTime: clientBefore.toISOString().replace('.000Z', 'Z'),
    }),
  });

  assert.equal(rejected.status, 200, JSON.stringify(rejected.body));
  assert.equal(rejected.body?.outcome, 'rejected');
  assert.equal(rejected.body?.reason, 'ticket-expired');
  assert.equal(rejected.body?.ticket, null);
  assert.equal(rejected.body?.clientTime, clientBefore.toISOString());
  assert.equal(rejected.body?.validatedAt, coreAfter.toISOString());
  assert.equal((await h.getTicket(dailyId)).journeys_used, 1);
  assert.equal(await h.getOccupancy(TRIP_2), 0);

  // Core clock is T0 - 1 min (still valid), while clientTime is T0 + 10 min (appears expired).
  const coreBefore = new Date(T0.getTime() - MINUTE_MS);
  const clientAfter = new Date(T0.getTime() + 10 * MINUTE_MS);
  h.clock.now = coreBefore;

  const accepted = await h.callInternal({
    key: keyFor(6),
    body: internalBody({
      ticketId: dailyId,
      tripId: TRIP_2,
      clientTime: clientAfter.toISOString().replace('.000Z', 'Z'),
    }),
  });

  assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
  assert.equal(accepted.body?.outcome, 'accepted');
  assert.equal(accepted.body?.reason, null);
  assert.equal(accepted.body?.clientTime, clientAfter.toISOString());
  assert.equal(accepted.body?.validatedAt, coreBefore.toISOString());
  assert.equal(await h.getOccupancy(TRIP_2), 1);
});

test('should replay the original validation snapshot with Idempotency-Replayed without duplicating effects when repeating canonical K1, later-mutated K2 or a rejected key (AC-06)', options('AC-06'), async () => {
  // (a) Repeat K1 with canonically equivalent payload (uppercase UUIDs, .000Z clientTime).
  const singleId = await h.insertTicket({ kind: 'journeys', status: 'issued' });
  const originalK1 = await h.callInternal({
    key: keyFor(1),
    body: internalBody({ ticketId: singleId, tripId: TRIP_1, clientTime: CLIENT_T0 }),
  });
  assert.equal(originalK1.status, 200, JSON.stringify(originalK1.body));

  const replayK1 = await h.callInternal({
    key: keyFor(1),
    body: internalBody({
      ticketId: singleId.toUpperCase(),
      tripId: TRIP_1.toUpperCase(),
      clientTime: CLIENT_T0_NORMALIZED,
      staffAccountId: h.staff1.accountId.toUpperCase(),
    }),
  });

  assert.equal(replayK1.status, 200, JSON.stringify(replayK1.body));
  assert.equal(replayK1.headers.get('idempotency-replayed'), 'true');
  assert.deepEqual(replayK1.body, originalK1.body);
  assert.equal((await h.getValidations(keyFor(1))).length, 1);
  assert.equal((await h.getAuditRows(originalK1.body.validationId)).length, 1);
  assert.equal((await h.getTicket(singleId)).journeys_used, 1);
  assert.equal(await h.getOccupancy(TRIP_1), 1);

  // (b) Repeat K2 after K3 mutates T_daily and after T_daily expires (proves DD-01 response_body snapshot).
  const dailyId = await h.insertTicket({ kind: 'duration', status: 'issued' });
  const originalK2 = await h.callInternal({
    key: keyFor(2),
    body: internalBody({ ticketId: dailyId, tripId: TRIP_1, clientTime: CLIENT_T0 }),
  });
  assert.equal(originalK2.status, 200, JSON.stringify(originalK2.body));
  assert.equal(originalK2.body?.ticket?.journeysUsed, 1);

  h.clock.now = new Date(T0.getTime() + 2 * HOUR_MS);
  const k3 = await h.callInternal({
    key: keyFor(3),
    body: internalBody({ ticketId: dailyId, tripId: TRIP_2, clientTime: CLIENT_T0 }),
  });
  assert.equal(k3.status, 200, JSON.stringify(k3.body));
  assert.equal(k3.body?.ticket?.journeysUsed, 2);

  // Advance past expiry (T0 + 25 h) and replay K2.
  h.clock.now = new Date(T0.getTime() + 25 * HOUR_MS);
  const replayK2 = await h.callInternal({
    key: keyFor(2),
    body: internalBody({ ticketId: dailyId, tripId: TRIP_1, clientTime: CLIENT_T0 }),
  });
  assert.equal(replayK2.status, 200, JSON.stringify(replayK2.body));
  assert.equal(replayK2.headers.get('idempotency-replayed'), 'true');
  assert.deepEqual(replayK2.body, originalK2.body);
  assert.equal(replayK2.body?.outcome, 'accepted');
  assert.equal(replayK2.body?.ticket?.status, 'active');
  assert.equal(replayK2.body?.ticket?.journeysUsed, 1);

  // (c) Repeat a rejected validation key.
  const missingId = uuidv7();
  const rejectedKey = 'val-op-ac06-rej';
  const originalRej = await h.callInternal({
    key: rejectedKey,
    body: internalBody({ ticketId: missingId, tripId: TRIP_2, clientTime: CLIENT_T0 }),
  });
  assert.equal(originalRej.status, 200, JSON.stringify(originalRej.body));
  assert.equal(originalRej.body?.outcome, 'rejected');

  const replayRej = await h.callInternal({
    key: rejectedKey,
    body: internalBody({ ticketId: missingId, tripId: TRIP_2, clientTime: CLIENT_T0 }),
  });
  assert.equal(replayRej.status, 200, JSON.stringify(replayRej.body));
  assert.equal(replayRej.headers.get('idempotency-replayed'), 'true');
  assert.deepEqual(replayRej.body, originalRej.body);
  assert.equal((await h.getValidations(rejectedKey)).length, 1);
  assert.equal((await h.getAuditRows(originalRej.body.validationId)).length, 1);
});

test('should return 409 idempotency-key-reused without side effects when STAFF_1 alters the payload or STAFF_2 reuses K1 (AC-07)', options('AC-07'), async () => {
  const singleId = await h.insertTicket({ kind: 'journeys', status: 'issued' });
  const otherTicketId = await h.insertTicket({ kind: 'journeys', status: 'issued' });

  const original = await h.callInternal({
    key: keyFor(1),
    body: internalBody({ ticketId: singleId, tripId: TRIP_1 }),
  });
  assert.equal(original.status, 200, JSON.stringify(original.body));

  const variants: Array<[string, ReturnType<typeof internalBody>]> = [
    ['different tripId', internalBody({ ticketId: singleId, tripId: TRIP_2 })],
    ['different ticketId', internalBody({ ticketId: otherTicketId, tripId: TRIP_1 })],
    ['different validatorId', internalBody({ ticketId: singleId, tripId: TRIP_1, validatorId: 'VAL-02' })],
    ['different clientTime', internalBody({ ticketId: singleId, tripId: TRIP_1, clientTime: '2026-07-10T08:05:00Z' })],
    ['different staffAccountId (STAFF_2)', internalBody({ ticketId: singleId, tripId: TRIP_1, staffAccountId: h.staff2.accountId })],
  ];

  for (const [label, body] of variants) {
    const conflict = await h.callInternal({ key: keyFor(1), body });
    assertProblem(conflict, 409, 'idempotency-key-reused', label);
    assert.equal(conflict.headers.get('idempotency-replayed'), null, label);
  }

  assert.equal((await h.getValidations()).length, 1);
  assert.equal((await h.getAuditRows()).length, 1);
  assert.equal((await h.getAuditRows())[0]!.actor_id, h.staff1.accountId);
  assert.equal((await h.getTicket(otherTicketId)).status, 'issued');
  assert.equal(await h.getOccupancy(TRIP_1), 1);
  assert.equal(await h.getOccupancy(TRIP_2), 0);
});

test('should accept exactly one request and reject the other as ticket-exhausted when two concurrent requests validate T_single on different trips (AC-08a)', options('AC-08a'), async () => {
  const singleId = await h.insertTicket({ kind: 'journeys', status: 'issued' });

  const [first, second] = await Promise.all([
    h.callInternal({ key: keyFor(7), body: internalBody({ ticketId: singleId, tripId: TRIP_1 }) }),
    h.callInternal({ key: keyFor(8), body: internalBody({ ticketId: singleId, tripId: TRIP_2 }) }),
  ]);

  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.equal(second.status, 200, JSON.stringify(second.body));

  const responses = [first.body, second.body];
  const accepted = responses.filter((body) => body.outcome === 'accepted');
  const rejected = responses.filter((body) => body.outcome === 'rejected');
  assert.equal(accepted.length, 1, `expected 1 accepted, got ${JSON.stringify(responses)}`);
  assert.equal(rejected.length, 1, `expected 1 rejected, got ${JSON.stringify(responses)}`);
  assert.equal(rejected[0].reason, 'ticket-exhausted');
  assert.equal(rejected[0].ticket, null);

  const ticket = await h.getTicket(singleId);
  assert.equal(ticket.status, 'exhausted');
  assert.equal(ticket.journeys_used, 1);
  assert.equal((await h.getOccupancy(TRIP_1)) + (await h.getOccupancy(TRIP_2)), 1);
});

test('should accept exactly one request and reject the other as already-validated-on-trip when two concurrent requests validate T_daily on the same trip (AC-08b)', options('AC-08b'), async () => {
  const dailyId = await h.insertTicket({ kind: 'duration', status: 'issued' });

  const [first, second] = await Promise.all([
    h.callInternal({ key: keyFor(16), body: internalBody({ ticketId: dailyId, tripId: TRIP_1 }) }),
    h.callInternal({ key: keyFor(17), body: internalBody({ ticketId: dailyId, tripId: TRIP_1 }) }),
  ]);

  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.equal(second.status, 200, JSON.stringify(second.body));

  const responses = [first.body, second.body];
  const accepted = responses.filter((body) => body.outcome === 'accepted');
  const rejected = responses.filter((body) => body.outcome === 'rejected');
  assert.equal(accepted.length, 1, `expected 1 accepted, got ${JSON.stringify(responses)}`);
  assert.equal(rejected.length, 1, `expected 1 rejected, got ${JSON.stringify(responses)}`);
  assert.equal(accepted[0].ticket?.status, 'active');
  assert.equal(accepted[0].ticket?.journeysUsed, 1);
  assert.equal(rejected[0].reason, 'already-validated-on-trip');
  assert.equal(rejected[0].ticket, null);

  const ticket = await h.getTicket(dailyId);
  assert.equal(ticket.journeys_used, 1);
  assert.equal(await h.getOccupancy(TRIP_1), 1);
});

test('should return the same validationId with a single consumption and occupancy increment when two concurrent requests share K9 (AC-09)', options('AC-09'), async () => {
  const singleId = await h.insertTicket({ kind: 'journeys', status: 'issued' });
  const body = internalBody({ ticketId: singleId, tripId: TRIP_1 });

  const [first, second] = await Promise.all([
    h.callInternal({ key: keyFor(9), body }),
    h.callInternal({ key: keyFor(9), body }),
  ]);

  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.equal(second.status, 200, JSON.stringify(second.body));
  assert.equal(first.body?.outcome, 'accepted');
  assert.equal(second.body?.outcome, 'accepted');
  assert.equal(second.body?.validationId, first.body?.validationId);

  assert.equal((await h.getValidations(keyFor(9))).length, 1);
  assert.equal((await h.getAuditRows(first.body.validationId)).length, 1);
  assert.equal((await h.getTicket(singleId)).journeys_used, 1);
  assert.equal(await h.getOccupancy(TRIP_1), 1);
});

test('should return 404 trip-not-found without modifying the ticket or recording a validation when tripId does not exist (AC-12)', options('AC-12'), async () => {
  const singleId = await h.insertTicket({ kind: 'journeys', status: 'issued' });

  const response = await h.callInternal({
    key: keyFor(13),
    body: internalBody({ ticketId: singleId, tripId: TRIP_MISSING }),
  });

  assertProblem(response, 404, 'trip-not-found');
  const ticket = await h.getTicket(singleId);
  assert.equal(ticket.status, 'issued');
  assert.equal(ticket.journeys_used, 0);
  assert.equal((await h.getValidations(keyFor(13))).length, 0);
  assert.equal((await h.getAuditRows()).length, 0);
});

test('should accept validation and increment occupancy from 100 to 101 when trip occupancy is already high (AC-13)', options('AC-13'), async () => {
  const singleId = await h.insertTicket({ kind: 'journeys', status: 'issued' });
  await h.db.pool.query(
    'INSERT INTO trip_occupancy (id, trip_id, accepted_validations) VALUES ($1, $2, 100)',
    [uuidv7(), TRIP_1],
  );

  const response = await h.callInternal({
    key: keyFor(14),
    body: internalBody({ ticketId: singleId, tripId: TRIP_1 }),
  });

  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal(response.body?.outcome, 'accepted');
  assert.equal(await h.getOccupancy(TRIP_1), 101);
});

test('should return 401 unauthenticated and roll back all changes when staffAccountId does not exist in accounts (AC-14)', options('AC-14'), async () => {
  const singleId = await h.insertTicket({ kind: 'journeys', status: 'issued' });

  const response = await h.callInternal({
    key: 'val-op-ac14-orphan',
    body: internalBody({ ticketId: singleId, tripId: TRIP_1, staffAccountId: h.staffOrphan.accountId }),
  });

  assertProblem(response, 401, 'unauthenticated', 'orphan staffAccountId');
  assert.equal(response.headers.get('www-authenticate'), 'Bearer');
  const ticket = await h.getTicket(singleId);
  assert.equal(ticket.status, 'issued');
  assert.equal(ticket.journeys_used, 0);
  assert.equal((await h.getValidations()).length, 0);
  assert.equal((await h.getAuditRows()).length, 0);
  assert.equal(await h.getOccupancy(TRIP_1), 0);
});

test('should return 401 unauthenticated without adopting supplied X-Trace-Id or modifying data when internal route is called without valid SERVICE_TOKEN (AC-15)', options('AC-15'), async () => {
  const singleId = await h.insertTicket({ kind: 'journeys', status: 'issued' });
  const suppliedTrace = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
  const body = internalBody({ ticketId: singleId, tripId: TRIP_1 });

  const cases: Array<[string, string | null]> = [
    ['missing Authorization', null],
    ['wrong SERVICE_TOKEN', 'wrong-service-token-value-1234567890'],
    ['valid staff JWT', h.staff1.token],
    ['valid passenger JWT', h.pass1.token],
  ];

  for (const [index, [label, token]] of cases.entries()) {
    const response = await h.callInternal({
      token,
      key: `val-op-ac15-${index + 1}`,
      traceId: suppliedTrace,
      body,
    });
    assertProblem(response, 401, 'unauthenticated', label);
    assert.equal(response.headers.get('www-authenticate'), 'Bearer', label);
    const effectiveTrace = response.headers.get('x-trace-id') ?? '';
    assert.match(effectiveTrace, TRACE_ID_PATTERN, label);
    assert.notEqual(effectiveTrace, suppliedTrace, `${label}: untrusted trace ID must not be adopted`);
  }

  assert.equal((await h.getTicket(singleId)).status, 'issued');
  assert.equal((await h.getValidations()).length, 0);
  assert.equal((await h.getAuditRows()).length, 0);
  assert.equal(await h.getOccupancy(TRIP_1), 0);
});

test('should return generic 500 Problem Details and roll back ticket, validation, occupancy and audit_log when a database failure occurs mid-transaction (AC-17)', options('AC-17'), async () => {
  const singleId = await h.insertTicket({ kind: 'journeys', status: 'issued' });

  // Simulate a PostgreSQL failure inside the transaction after consumeForValidation and ticket_validations insert.
  await h.db.pool.query(`
    CREATE FUNCTION fail_trip_occupancy_insert() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      RAISE EXCEPTION 'simulated_db_failure on trip_occupancy';
    END
    $$;
    CREATE TRIGGER fail_trip_occupancy_insert
      BEFORE INSERT ON trip_occupancy
      FOR EACH ROW EXECUTE FUNCTION fail_trip_occupancy_insert();
  `);

  try {
    const response = await h.callInternal({
      key: keyFor(15),
      body: internalBody({ ticketId: singleId, tripId: TRIP_1 }),
    });

    assertProblem(response, 500, 'internal-error');
    const serialized = JSON.stringify(response.body);
    assert.doesNotMatch(serialized, /simulated_db_failure|trip_occupancy|ticket_validations|\n\s+at /);

    const ticket = await h.getTicket(singleId);
    assert.equal(ticket.status, 'issued');
    assert.equal(ticket.journeys_used, 0);
    assert.equal((await h.getValidations(keyFor(15))).length, 0);
    assert.equal((await h.getAuditRows()).length, 0);
    assert.equal(await h.getOccupancy(TRIP_1), 0);
  } finally {
    await h.db.pool.query('DROP TRIGGER IF EXISTS fail_trip_occupancy_insert ON trip_occupancy');
    await h.db.pool.query('DROP FUNCTION IF EXISTS fail_trip_occupancy_insert()');
  }
});

test('should enforce FD-03 precedence for missing trip over missing ticket and anti-passback over expired pass when multiple conditions coexist (AC-20)', options('AC-20'), async () => {
  // (a) Missing trip + missing ticket -> 404 trip-not-found (step 2 precedes step 4).
  const missingTripResp = await h.callInternal({
    key: keyFor(18),
    body: internalBody({ ticketId: uuidv7(), tripId: TRIP_MISSING }),
  });
  assertProblem(missingTripResp, 404, 'trip-not-found', 'missing trip + missing ticket');
  assert.equal((await h.getValidations()).length, 0);

  // (b) Expired day pass already accepted on TRIP_1 -> already-validated-on-trip (step 3 precedes step 4).
  const dailyId = await h.insertTicket({ kind: 'duration', status: 'issued' });
  const initial = await h.callInternal({
    key: 'val-op-ac20-init',
    body: internalBody({ ticketId: dailyId, tripId: TRIP_1 }),
  });
  assert.equal(initial.status, 200, JSON.stringify(initial.body));
  assert.equal(initial.body?.outcome, 'accepted');

  // Move Core clock past expiry (T0 + 25 h) and validate again on TRIP_1.
  h.clock.now = new Date(T0.getTime() + 25 * HOUR_MS);
  const precedence = await h.callInternal({
    key: keyFor(19),
    body: internalBody({ ticketId: dailyId, tripId: TRIP_1 }),
  });

  assert.equal(precedence.status, 200, JSON.stringify(precedence.body));
  assert.equal(precedence.body?.outcome, 'rejected');
  assert.equal(precedence.body?.reason, 'already-validated-on-trip');
  assert.equal(precedence.body?.ticket, null);
  assert.equal((await h.getTicket(dailyId)).journeys_used, 1);
  assert.equal(await h.getOccupancy(TRIP_1), 1);
});
