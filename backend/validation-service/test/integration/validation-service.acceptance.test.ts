/**
 * Acceptance tests of `ticket-validation` on `validation-service` (TASK-VAL-04):
 * one test per AC of `.ai/sdd/specs/ticket-validation/requirements.md` §7 covering the
 * public entry point (`POST /v1/validations`), real PostgreSQL (`metro_validation`) and
 * the synchronous HTTP boundary to `core-api` (NFR-2, ADR-0001).
 *
 * Red-phase gate: set `VAL_RED=1` to run pending assertions as failing tests (exit 1);
 * without `VAL_RED=1`, pending tests still execute and log their AssertionErrors as `todo`
 * until TASK-VAL-07/08 removes each mark without changing assertions.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import type { Server } from 'node:http';
import { after, before, beforeEach, test } from 'node:test';
import { signTestToken } from '@metro/shared/auth';
import { v7 as uuidv7 } from 'uuid';
import { createPool } from '../../src/infra/db.js';
import {
  assertProblem,
  buildAcceptedResult,
  buildRejectedResult,
  CLIENT_T0,
  CLIENT_T0_NORMALIZED,
  keyFor,
  PROBLEMS,
  sendCoreJson,
  skip,
  startValidationServiceHarness,
  TRACE_ID_PATTERN,
  TRIP_1,
  TRIP_2,
  TRIP_MISSING,
  VALIDATOR,
  type ValidationServiceHarness,
} from '../support/validations.js';

const red = process.env.VAL_RED === '1';

const pendingUntil: Record<string, string | undefined> = {
  'AC-01': 'TASK-VAL-07',
  'AC-06': 'TASK-VAL-07',
  'AC-07': 'TASK-VAL-07',
  'AC-10': 'TASK-VAL-07/08',
  'AC-11': 'TASK-VAL-07/08',
  'AC-14': 'TASK-VAL-07',
  'AC-16': 'TASK-VAL-07',
  'AC-17': 'TASK-VAL-07',
  'AC-21': 'TASK-VAL-07',
  'AC-22': 'TASK-VAL-07',
};

function options(ac: string) {
  const task = pendingUntil[ac];
  return { skip, todo: !red && task ? `pending ${task}` : false };
}

let h: ValidationServiceHarness;

before(async () => {
  if (skip) return;
  h = await startValidationServiceHarness('val04svc');
});

after(async () => {
  if (h) await h.close();
});

beforeEach(async () => {
  if (h) await h.reset();
});

function publicBody(overrides: {
  ticketId?: string;
  tripId?: string;
  validatorId?: string;
  clientTime?: string;
} = {}) {
  return {
    ticketId: overrides.ticketId ?? uuidv7(),
    tripId: overrides.tripId ?? TRIP_1,
    validatorId: overrides.validatorId ?? VALIDATOR,
    clientTime: overrides.clientTime ?? CLIENT_T0,
  };
}

test('should authenticate staff, forward to core with SERVICE_TOKEN and record a completed attempt in metro_validation when validating K1 (AC-01)', options('AC-01'), async () => {
  const ticketId = uuidv7();
  const expected = buildAcceptedResult({ ticketId, tripId: TRIP_1, clientTime: CLIENT_T0 });
  h.core.setHandler((_req, res, captured) => {
    const traceId = String(captured.headers['x-trace-id'] ?? '');
    sendCoreJson(res, 200, expected, { 'x-trace-id': traceId });
  });

  const response = await h.callPublic({
    key: keyFor(1),
    body: publicBody({ ticketId, tripId: TRIP_1, clientTime: CLIENT_T0 }),
  });

  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal(response.headers.get('idempotency-replayed'), null);
  const traceId = response.headers.get('x-trace-id') ?? '';
  assert.match(traceId, TRACE_ID_PATTERN);
  assert.deepEqual(response.body, expected);

  assert.equal(h.core.calls.length, 1);
  const forwarded = h.core.calls[0]!;
  assert.equal(forwarded.method, 'POST');
  assert.equal(forwarded.url, '/v1/internal/validations');
  assert.equal(forwarded.headers.authorization, `Bearer ${h.serviceToken}`);
  assert.equal(forwarded.headers['idempotency-key'], keyFor(1));
  assert.equal(forwarded.headers['x-trace-id'], traceId);
  assert.deepEqual(forwarded.body, {
    ticketId,
    tripId: TRIP_1,
    validatorId: VALIDATOR,
    clientTime: CLIENT_T0_NORMALIZED,
    staffAccountId: h.staff1.accountId,
  });

  const attempt = await h.getAttempt(keyFor(1));
  assert.ok(attempt, 'expected validation_attempts row for K1');
  assert.equal(attempt.status, 'completed');
  assert.equal(attempt.attempt_count, 1);
  assert.equal(attempt.last_http_status, 200);
  assert.equal(attempt.last_validation_id, expected.validationId);
  assert.equal(attempt.last_outcome, 'accepted');
  assert.equal(attempt.last_reason, null);
  assert.equal(attempt.staff_account_id, h.staff1.accountId);
  assert.equal(attempt.last_trace_id, traceId);
});

test('should forward idempotent replays including canonical variants and return Idempotency-Replayed while keeping completed status when repeating K1, K2 or a rejected key (AC-06)', options('AC-06'), async () => {
  const singleId = uuidv7();
  const dailyId = uuidv7();
  const missingId = uuidv7();
  const storedByKey = new Map<string, unknown>();

  h.core.setHandler((_req, res, captured) => {
    const key = String(captured.headers['idempotency-key'] ?? '');
    const traceId = String(captured.headers['x-trace-id'] ?? '');
    if (storedByKey.has(key)) {
      sendCoreJson(res, 200, storedByKey.get(key), {
        'x-trace-id': traceId,
        'idempotency-replayed': 'true',
      });
      return;
    }
    const result =
      key === keyFor(1)
        ? buildAcceptedResult({ ticketId: singleId, tripId: TRIP_1, ticketStatus: 'exhausted', journeysUsed: 1 })
        : key === keyFor(2)
          ? buildAcceptedResult({
              ticketId: dailyId,
              tripId: TRIP_1,
              ticketStatus: 'active',
              journeysUsed: 1,
              expiresAt: '2026-07-11T08:00:00.000Z',
            })
          : buildRejectedResult({ reason: 'ticket-not-found', ticketId: missingId, tripId: TRIP_2 });
    storedByKey.set(key, result);
    sendCoreJson(res, 200, result, { 'x-trace-id': traceId });
  });

  // (a) K1 original + canonical replay (uppercase UUIDs + .000Z clientTime)
  const k1First = await h.callPublic({
    key: keyFor(1),
    body: publicBody({ ticketId: singleId, tripId: TRIP_1, clientTime: CLIENT_T0 }),
  });
  assert.equal(k1First.status, 200, JSON.stringify(k1First.body));

  const k1Replay = await h.callPublic({
    key: keyFor(1),
    body: publicBody({
      ticketId: singleId.toUpperCase(),
      tripId: TRIP_1.toUpperCase(),
      clientTime: CLIENT_T0_NORMALIZED,
    }),
  });
  assert.equal(k1Replay.status, 200, JSON.stringify(k1Replay.body));
  assert.equal(k1Replay.headers.get('idempotency-replayed'), 'true');
  assert.deepEqual(k1Replay.body, k1First.body);

  const k1Attempt = await h.getAttempt(keyFor(1));
  assert.equal(k1Attempt?.status, 'completed');
  assert.equal(k1Attempt?.attempt_count, 2);

  // (b) K2 (day pass snapshot) replay
  const k2First = await h.callPublic({
    key: keyFor(2),
    body: publicBody({ ticketId: dailyId, tripId: TRIP_1, clientTime: CLIENT_T0 }),
  });
  assert.equal(k2First.status, 200, JSON.stringify(k2First.body));

  const k2Replay = await h.callPublic({
    key: keyFor(2),
    body: publicBody({ ticketId: dailyId, tripId: TRIP_1, clientTime: CLIENT_T0 }),
  });
  assert.equal(k2Replay.status, 200, JSON.stringify(k2Replay.body));
  assert.equal(k2Replay.headers.get('idempotency-replayed'), 'true');
  assert.deepEqual(k2Replay.body, k2First.body);
  assert.equal(k2Replay.body?.ticket?.status, 'active');
  assert.equal(k2Replay.body?.ticket?.journeysUsed, 1);

  // (c) Rejected validation replay
  const rejKey = 'val-op-ac06-rej';
  const rejFirst = await h.callPublic({
    key: rejKey,
    body: publicBody({ ticketId: missingId, tripId: TRIP_2, clientTime: CLIENT_T0 }),
  });
  assert.equal(rejFirst.status, 200, JSON.stringify(rejFirst.body));
  assert.equal(rejFirst.body?.outcome, 'rejected');

  const rejReplay = await h.callPublic({
    key: rejKey,
    body: publicBody({ ticketId: missingId, tripId: TRIP_2, clientTime: CLIENT_T0 }),
  });
  assert.equal(rejReplay.status, 200, JSON.stringify(rejReplay.body));
  assert.equal(rejReplay.headers.get('idempotency-replayed'), 'true');
  assert.deepEqual(rejReplay.body, rejFirst.body);
});

test('should return 409 idempotency-key-reused without regressing completed status and after a 404 attempt when K1 or K13 is reused with different data or operator (AC-07)', options('AC-07'), async () => {
  const ticketId = uuidv7();
  const originalResult = buildAcceptedResult({ ticketId, tripId: TRIP_1 });

  h.core.setHandler((_req, res, captured) => {
    const traceId = String(captured.headers['x-trace-id'] ?? '');
    if (captured.body?.tripId === TRIP_MISSING) {
      sendCoreJson(
        res,
        404,
        {
          type: `${PROBLEMS}/trip-not-found`,
          title: 'Trip not found',
          status: 404,
          detail: 'The requested concrete trip does not exist.',
          instance: '/v1/internal/validations',
          traceId,
        },
        { 'x-trace-id': traceId },
      );
      return;
    }
    sendCoreJson(res, 200, originalResult, { 'x-trace-id': traceId });
  });

  const completed = await h.callPublic({
    key: keyFor(1),
    body: publicBody({ ticketId, tripId: TRIP_1 }),
  });
  assert.equal(completed.status, 200, JSON.stringify(completed.body));
  assert.equal(h.core.calls.length, 1);

  // Reuse K1 by STAFF_1 with a different tripId -> 409; must not regress status='completed'.
  const changedTrip = await h.callPublic({
    key: keyFor(1),
    body: publicBody({ ticketId, tripId: TRIP_2 }),
  });
  assertProblem(changedTrip, 409, 'idempotency-key-reused', 'changed tripId');

  // Reuse K1 by STAFF_2 with the exact same body -> 409; must not regress status='completed'.
  const otherStaff = await h.callPublic({
    token: h.staff2.token,
    key: keyFor(1),
    body: publicBody({ ticketId, tripId: TRIP_1 }),
  });
  assertProblem(otherStaff, 409, 'idempotency-key-reused', 'STAFF_2 same body');

  const k1Attempt = await h.getAttempt(keyFor(1));
  assert.ok(k1Attempt);
  assert.equal(k1Attempt.status, 'completed');
  assert.equal(k1Attempt.last_http_status, 200);
  assert.equal(k1Attempt.last_validation_id, originalResult.validationId);
  assert.equal(k1Attempt.last_outcome, 'accepted');
  assert.equal(k1Attempt.attempt_count, 3);
  assert.equal(k1Attempt.last_trace_id, otherStaff.headers.get('x-trace-id'));

  // Reuse K13 after a 404 trip-not-found with a different tripId -> 409 without calling Core again (R-03).
  const notFound = await h.callPublic({
    key: keyFor(13),
    body: publicBody({ ticketId, tripId: TRIP_MISSING }),
  });
  assertProblem(notFound, 404, 'trip-not-found', 'AC-12 setup');
  const callsAfter404 = h.core.calls.length;

  const reusedAfter404 = await h.callPublic({
    key: keyFor(13),
    body: publicBody({ ticketId, tripId: TRIP_1 }),
  });
  assertProblem(reusedAfter404, 409, 'idempotency-key-reused', 'reuse K13 after 404');
  assert.equal(h.core.calls.length, callsAfter404, '409 mismatch on validation_attempts must not call Core');
  const k13Attempt = await h.getAttempt(keyFor(13));
  assert.equal(k13Attempt?.trip_id, TRIP_MISSING);
  assert.equal(k13Attempt?.status, 'rejected_request');
});

test('should return 503 with Retry-After within 3.5s on a single attempt when core times out or is unavailable and accept the first request after recovery (AC-10)', options('AC-10'), async () => {
  const ticketId = uuidv7();
  const activeTimers = new Set<ReturnType<typeof setTimeout>>();

  // Block Core beyond CORE_TIMEOUT_MS (3000 ms).
  h.core.setHandler((req, res) => {
    const timer = setTimeout(() => {
      activeTimers.delete(timer);
      if (!res.writableEnded) {
        sendCoreJson(res, 200, buildAcceptedResult({ ticketId, tripId: TRIP_1 }));
      }
    }, 4_500);
    activeTimers.add(timer);
    req.once('close', () => {
      clearTimeout(timer);
      activeTimers.delete(timer);
    });
  });

  try {
    const started = performance.now();
    const failed = await h.callPublic({
      key: keyFor(10),
      body: publicBody({ ticketId, tripId: TRIP_1 }),
    });
    const elapsedMs = performance.now() - started;

    assertProblem(failed, 503, 'service-unavailable', 'core timeout');
    assert.ok(Number(failed.headers.get('retry-after')) >= 1, 'expected Retry-After header >= 1');
    assert.ok(elapsedMs <= 3_500, `expected <= 3500 ms under NFR-2, got ${Math.round(elapsedMs)} ms`);
    assert.equal(h.core.calls.length, 1, 'must make at most one attempt without automatic retry');

    const k10Attempt = await h.getAttempt(keyFor(10));
    assert.ok(k10Attempt);
    assert.equal(k10Attempt.status, 'core_timeout');
    assert.equal(k10Attempt.last_http_status, 503);
    assert.equal(k10Attempt.last_outcome, null);

    // Restore Core communication without restarting validation-service -> first valid request succeeds immediately.
    const recoveredResult = buildAcceptedResult({ ticketId, tripId: TRIP_1 });
    h.core.setHandler((_req, res, captured) => {
      sendCoreJson(res, 200, recoveredResult, { 'x-trace-id': String(captured.headers['x-trace-id'] ?? '') });
    });

    const recovered = await h.callPublic({
      key: keyFor(11),
      body: publicBody({ ticketId, tripId: TRIP_1 }),
    });
    assert.equal(recovered.status, 200, JSON.stringify(recovered.body));
    assert.equal(recovered.body?.outcome, 'accepted');
    assert.equal(recovered.body?.validationId, recoveredResult.validationId);
  } finally {
    for (const timer of activeTimers) clearTimeout(timer);
  }
});

test('should recover with 200 Idempotency-Replayed on retry with K12 after the core committed and the response was lost (AC-11)', options('AC-11'), async () => {
  const ticketId = uuidv7();
  const committed = buildAcceptedResult({ ticketId, tripId: TRIP_1 });
  let committedInCore = false;

  h.core.setHandler((_req, res, captured) => {
    const traceId = String(captured.headers['x-trace-id'] ?? '');
    if (!committedInCore) {
      // Simulate Core committing the validation and then the response being lost on the wire.
      committedInCore = true;
      res.socket?.destroy();
      return;
    }
    sendCoreJson(res, 200, committed, {
      'x-trace-id': traceId,
      'idempotency-replayed': 'true',
    });
  });

  const body = publicBody({ ticketId, tripId: TRIP_1 });
  const first = await h.callPublic({ key: keyFor(12), body });
  assertProblem(first, 503, 'service-unavailable', 'lost response after core commit');
  assert.ok(Number(first.headers.get('retry-after')) >= 1, 'expected Retry-After header');
  assert.equal(committedInCore, true);

  const retry = await h.callPublic({ key: keyFor(12), body });
  assert.equal(retry.status, 200, JSON.stringify(retry.body));
  assert.equal(retry.headers.get('idempotency-replayed'), 'true');
  assert.deepEqual(retry.body, committed);

  const attempt = await h.getAttempt(keyFor(12));
  assert.ok(attempt);
  assert.equal(attempt.status, 'completed');
  assert.equal(attempt.attempt_count, 2);
  assert.equal(attempt.last_validation_id, committed.validationId);
  assert.equal(attempt.last_outcome, 'accepted');
});

test('should reject unauthenticated, passenger, service-token and orphan-staff requests with 401 or 403 and record rejected_request on orphan staff (AC-14)', options('AC-14'), async () => {
  const body = publicBody();
  const wrongSignature = await signTestToken({
    sub: h.staff1.accountId,
    role: 'staff',
    secret: randomBytes(32).toString('hex'),
  });
  const expired = await signTestToken({
    sub: h.staff1.accountId,
    role: 'staff',
    secret: h.jwtSecret,
    expiresInSeconds: -60,
  });

  // (a) Missing, wrongly signed, or expired JWT -> 401
  for (const [index, [label, token]] of ([
    ['no token', null],
    ['wrong signature', wrongSignature],
    ['expired token', expired],
  ] as Array<[string, string | null]>).entries()) {
    const resp = await h.callPublic({ token, key: `val-op-ac14-a${index}`, body });
    assertProblem(resp, 401, 'unauthenticated', label);
    assert.equal(resp.headers.get('www-authenticate'), 'Bearer', label);
  }

  // (b) Valid passenger JWT -> 403
  const passengerResp = await h.callPublic({
    token: h.pass1.token,
    key: 'val-op-ac14-pass',
    body,
  });
  assertProblem(passengerResp, 403, 'forbidden', 'passenger token');

  // (c) SERVICE_TOKEN on public route -> 401 (auth-token.md §5)
  const serviceTokenResp = await h.callPublic({
    token: h.serviceToken,
    key: 'val-op-ac14-svc',
    body,
  });
  assertProblem(serviceTokenResp, 401, 'unauthenticated', 'SERVICE_TOKEN on public route');
  assert.equal(serviceTokenResp.headers.get('www-authenticate'), 'Bearer');
  assert.equal(h.core.calls.length, 0, 'Core must not be called for (a)-(c)');

  // (d) STAFF_ORPHAN -> Core returns 401 unauthenticated; validation-service records rejected_request/401 and returns 401.
  h.core.setHandler((_req, res, captured) => {
    const traceId = String(captured.headers['x-trace-id'] ?? '');
    sendCoreJson(
      res,
      401,
      {
        type: `${PROBLEMS}/unauthenticated`,
        title: 'Authentication required',
        status: 401,
        detail: 'A valid access token is required.',
        instance: '/v1/internal/validations',
        traceId,
      },
      { 'x-trace-id': traceId, 'www-authenticate': 'Bearer' },
    );
  });

  const orphanKey = 'val-op-ac14-orphan';
  const orphanResp = await h.callPublic({
    token: h.staffOrphan.token,
    key: orphanKey,
    body,
  });
  assertProblem(orphanResp, 401, 'unauthenticated', 'STAFF_ORPHAN');
  const attempt = await h.getAttempt(orphanKey);
  assert.ok(attempt, 'expected validation_attempts row for STAFF_ORPHAN');
  assert.equal(attempt.status, 'rejected_request');
  assert.equal(attempt.last_http_status, 401);
});

test('should return 400 invalid-request without calling core when Idempotency-Key or body fields are missing, malformed or contain extra properties (AC-16)', options('AC-16'), async () => {
  const valid = publicBody();
  const badCases: Array<[string, { key?: string; body: unknown }]> = [
    ['missing Idempotency-Key', { body: valid }],
    ['short Idempotency-Key (3 chars)', { key: 'abc', body: valid }],
    ['invalid chars in Idempotency-Key', { key: 'bad key with spaces!', body: valid }],
    ['non-UUID ticketId', { key: 'val-op-ac16-01', body: { ...valid, ticketId: 'not-a-uuid' } }],
    ['non-UUID tripId', { key: 'val-op-ac16-02', body: { ...valid, tripId: 'not-a-uuid' } }],
    ['empty validatorId', { key: 'val-op-ac16-03', body: { ...valid, validatorId: '' } }],
    ['invalid validatorId chars', { key: 'val-op-ac16-04', body: { ...valid, validatorId: 'VAL 01!' } }],
    ['clientTime without Z', { key: 'val-op-ac16-05', body: { ...valid, clientTime: '2026-07-10T08:00:00+01:00' } }],
    ['invalid clientTime', { key: 'val-op-ac16-06', body: { ...valid, clientTime: 'not-a-date' } }],
    ['extra property staffAccountId', { key: 'val-op-ac16-07', body: { ...valid, staffAccountId: h.staff1.accountId } }],
  ];

  for (const [label, input] of badCases) {
    const resp = await h.callPublic(input);
    assertProblem(resp, 400, 'invalid-request', label);
  }

  assert.equal(h.core.calls.length, 0, 'Core must never be called on 400 validation errors');
  assert.equal(await h.countAttempts(), 0, 'invalid requests must not create validation_attempts rows');
});

test('should propagate generic 500 Problem Details and record core_error without regressing completed attempts when core fails with 500 (AC-17)', options('AC-17'), async () => {
  const ticketId = uuidv7();
  h.core.setHandler((_req, res, captured) => {
    const traceId = String(captured.headers['x-trace-id'] ?? '');
    sendCoreJson(
      res,
      500,
      {
        type: `${PROBLEMS}/internal-error`,
        title: 'Internal error',
        status: 500,
        detail: 'An unexpected error occurred.',
        instance: '/v1/internal/validations',
        traceId,
      },
      { 'x-trace-id': traceId },
    );
  });

  const errResp = await h.callPublic({
    key: keyFor(15),
    body: publicBody({ ticketId, tripId: TRIP_1 }),
  });
  assertProblem(errResp, 500, 'internal-error');
  assert.doesNotMatch(JSON.stringify(errResp.body), /ticket_validations|trip_occupancy|\n\s+at /);

  const attempt = await h.getAttempt(keyFor(15));
  assert.ok(attempt);
  assert.equal(attempt.status, 'core_error');
  assert.equal(attempt.last_http_status, 500);

  // DD-03 non-regression check: an already completed operation must never regress on a later 500.
  const completedKey = 'val-op-ac17-done';
  const accepted = buildAcceptedResult({ ticketId, tripId: TRIP_2 });
  h.core.setHandler((_req, res, captured) => {
    sendCoreJson(res, 200, accepted, { 'x-trace-id': String(captured.headers['x-trace-id'] ?? '') });
  });
  const ok = await h.callPublic({ key: completedKey, body: publicBody({ ticketId, tripId: TRIP_2 }) });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));

  h.core.setHandler((_req, res, captured) => {
    const traceId = String(captured.headers['x-trace-id'] ?? '');
    sendCoreJson(
      res,
      500,
      {
        type: `${PROBLEMS}/internal-error`,
        title: 'Internal error',
        status: 500,
        detail: 'An unexpected error occurred.',
        instance: '/v1/internal/validations',
        traceId,
      },
      { 'x-trace-id': traceId },
    );
  });
  const later500 = await h.callPublic({ key: completedKey, body: publicBody({ ticketId, tripId: TRIP_2 }) });
  assertProblem(later500, 500, 'internal-error', 'subsequent 500 on completed key');

  const completedAttempt = await h.getAttempt(completedKey);
  assert.equal(completedAttempt?.status, 'completed');
  assert.equal(completedAttempt?.last_http_status, 200);
  assert.equal(completedAttempt?.attempt_count, 2);
});

test('should return 503 with Retry-After without calling core when metro_validation database is unavailable (AC-21)', options('AC-21'), async () => {
  const { createApp } = await import('../../src/app.js');
  const deadPool = createPool({
    connectionString: 'postgres://metro_validation:metro_validation_dev@127.0.0.1:1/metro_validation',
  });
  const downServer: Server = createApp({ pool: deadPool }).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => downServer.once('listening', resolve));
  const address = downServer.address();
  if (!address || typeof address === 'string') throw new Error('Invalid down server address');

  try {
    const started = performance.now();
    const response = await h.callPublic({
      url: `http://127.0.0.1:${address.port}`,
      key: keyFor(20),
      body: publicBody(),
    });
    const elapsedMs = performance.now() - started;

    assertProblem(response, 503, 'service-unavailable', 'metro_validation down');
    assert.ok(Number(response.headers.get('retry-after')) >= 1, 'expected Retry-After header');
    assert.ok(elapsedMs <= 3_500, `expected <= 3500 ms, got ${Math.round(elapsedMs)} ms`);
    assert.equal(h.core.calls.length, 0, 'Core must not be called when metro_validation is unavailable');
  } finally {
    await new Promise<void>((resolve) => downServer.close(() => resolve()));
    await deadPool.end();
  }
});

test('should replace external X-Trace-Id, propagate it to core, emit structured JSON logs without secrets and track attempt_count in metro_validation (AC-22)', options('AC-22'), async () => {
  const ticketId = uuidv7();
  const suppliedTrace = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
  const expected = buildAcceptedResult({ ticketId, tripId: TRIP_1 });
  let calls = 0;

  h.core.setHandler((_req, res, captured) => {
    calls += 1;
    const traceId = String(captured.headers['x-trace-id'] ?? '');
    sendCoreJson(res, 200, expected, {
      'x-trace-id': traceId,
      ...(calls > 1 ? { 'idempotency-replayed': 'true' } : {}),
    });
  });

  const capturedLogs: string[] = [];
  const originalLog = console.log;
  console.log = (...values: unknown[]) => {
    capturedLogs.push(values.join(' '));
  };

  let firstResponse;
  try {
    firstResponse = await h.callPublic({
      key: keyFor(21),
      traceId: suppliedTrace,
      body: publicBody({ ticketId, tripId: TRIP_1 }),
    });
  } finally {
    console.log = originalLog;
  }

  assert.equal(firstResponse.status, 200, JSON.stringify(firstResponse.body));
  const effectiveTraceId = firstResponse.headers.get('x-trace-id') ?? '';
  assert.match(effectiveTraceId, TRACE_ID_PATTERN);
  assert.notEqual(effectiveTraceId, suppliedTrace, 'external X-Trace-Id must be ignored');

  assert.equal(h.core.calls.length, 1);
  assert.equal(h.core.calls[0]!.headers['x-trace-id'], effectiveTraceId);

  const jsonRecords = capturedLogs.flatMap((line) => {
    try {
      return [JSON.parse(line) as Record<string, unknown>];
    } catch {
      return [];
    }
  });
  const domainLog = jsonRecords.find(
    (record) =>
      record.service === 'validation-service' &&
      record.traceId === effectiveTraceId &&
      record.operationId === keyFor(21),
  );
  assert.ok(domainLog, `expected structured JSON log with traceId=${effectiveTraceId} and operationId=${keyFor(21)}`);
  assert.equal(typeof domainLog.level, 'string');
  assert.equal(domainLog.validationId, expected.validationId);
  assert.equal(domainLog.ticketId, ticketId);
  assert.equal(domainLog.outcome, 'accepted');
  assert.equal(domainLog.reason, null);

  const allLogsText = capturedLogs.join('\n');
  assert.ok(!allLogsText.includes(suppliedTrace), 'logs must not leak client-supplied traceId');
  assert.ok(!allLogsText.includes(h.staff1.token), 'logs must not contain JWT');
  assert.ok(!allLogsText.includes(h.serviceToken), 'logs must not contain SERVICE_TOKEN');
  assert.doesNotMatch(allLogsText, /Authorization|Bearer /i);

  const attemptAfterFirst = await h.getAttempt(keyFor(21));
  assert.ok(attemptAfterFirst);
  assert.equal(attemptAfterFirst.status, 'completed');
  assert.equal(attemptAfterFirst.last_trace_id, effectiveTraceId);
  assert.equal(attemptAfterFirst.attempt_count, 1);

  const replayResponse = await h.callPublic({
    key: keyFor(21),
    body: publicBody({ ticketId, tripId: TRIP_1 }),
  });
  assert.equal(replayResponse.status, 200, JSON.stringify(replayResponse.body));
  assert.equal(replayResponse.headers.get('idempotency-replayed'), 'true');
  const replayTraceId = replayResponse.headers.get('x-trace-id') ?? '';
  assert.match(replayTraceId, TRACE_ID_PATTERN);

  const attemptAfterReplay = await h.getAttempt(keyFor(21));
  assert.ok(attemptAfterReplay);
  assert.equal(attemptAfterReplay.status, 'completed');
  assert.equal(attemptAfterReplay.attempt_count, 2);
  assert.equal(attemptAfterReplay.last_trace_id, replayTraceId);
});
