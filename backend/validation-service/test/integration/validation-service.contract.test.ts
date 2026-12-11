/**
 * OpenAPI JSON Schema contract tests of `ticket-validation` on `validation-service` (TASK-VAL-04, AC-18):
 * validates `POST /v1/validations` requests, headers and responses (`200`, `400`, `401`, `403`,
 * `404`, `409`, `500`, `503`) with Ajv2020 (strict mode) and manually registered `uuid` and
 * `date-time` formats against `backend/contracts/openapi/schemas/ticket-validation/` (DD-07, R-06).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { v7 as uuidv7 } from 'uuid';
import {
  buildAcceptedResult,
  buildRejectedResult,
  CLIENT_T0,
  CLIENT_T0_NORMALIZED,
  createValidationServiceContractValidators,
  PROBLEMS,
  sendCoreJson,
  skip,
  startValidationServiceHarness,
  T0,
  TRIP_1,
  TRIP_2,
  TRIP_MISSING,
  VALIDATOR,
} from '../support/validations.js';

const red = process.env.VAL_RED === '1';
const validators = createValidationServiceContractValidators();

test('should validate valid public contract examples and reject invalid payloads using Ajv2020 with manual uuid and date-time formats (AC-18)', () => {
  const sampleTicketId = uuidv7();
  const sampleValidationId = uuidv7();

  validators.assertValid(
    validators.publicRequest,
    {
      ticketId: sampleTicketId,
      tripId: TRIP_1,
      validatorId: VALIDATOR,
      clientTime: CLIENT_T0,
    },
    'valid public request',
  );
  assert.equal(
    validators.publicRequest({
      ticketId: 'not-a-uuid',
      tripId: TRIP_1,
      validatorId: VALIDATOR,
      clientTime: CLIENT_T0,
    }),
    false,
    'invalid uuid must fail manual uuid format',
  );
  assert.equal(
    validators.publicRequest({
      ticketId: sampleTicketId,
      tripId: TRIP_1,
      validatorId: VALIDATOR,
      clientTime: '2026-02-30T08:00:00Z',
    }),
    false,
    'impossible calendar date must fail manual date-time format',
  );
  assert.equal(
    validators.publicRequest({
      ticketId: sampleTicketId,
      tripId: TRIP_1,
      validatorId: VALIDATOR,
      clientTime: CLIENT_T0,
      staffAccountId: uuidv7(),
    }),
    false,
    'staffAccountId must be rejected on public request schema',
  );

  validators.assertValid(
    validators.result,
    buildAcceptedResult({ validationId: sampleValidationId, ticketId: sampleTicketId }),
    'valid accepted result',
  );
  validators.assertValid(
    validators.result,
    buildRejectedResult({
      validationId: sampleValidationId,
      reason: 'ticket-expired',
      ticketId: sampleTicketId,
    }),
    'valid rejected result',
  );
  assert.equal(
    validators.result({
      validationId: sampleValidationId,
      outcome: 'accepted',
      reason: 'ticket-expired',
      ticketId: sampleTicketId,
      tripId: TRIP_1,
      validatorId: VALIDATOR,
      clientTime: CLIENT_T0_NORMALIZED,
      validatedAt: T0,
      ticket: null,
    }),
    false,
    'accepted result with reason/null ticket must fail',
  );

  validators.assertValid(
    validators.problem,
    {
      type: `${PROBLEMS}/service-unavailable`,
      title: 'Service unavailable',
      status: 503,
      detail: 'The validation authority is temporarily unavailable.',
      instance: '/api/validation/v1/validations',
      traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
    },
    'valid Problem Details',
  );
  validators.assertValid(validators.headers.retryAfter, '5', 'Retry-After header');
  validators.assertValid(validators.headers.wwwAuthenticate, 'Bearer', 'WWW-Authenticate header');
});

test(
  'should produce public validation responses and headers matching the published JSON schemas for 200, 400, 401, 403, 404, 409, 500 and 503 (AC-18)',
  { skip, todo: red ? false : 'pending TASK-VAL-07/09' },
  async () => {
    const h = await startValidationServiceHarness('val04svcc');
    try {
      const singleId = uuidv7();
    const dailyId = uuidv7();
    const reqSingle = { ticketId: singleId, tripId: TRIP_1, validatorId: VALIDATOR, clientTime: CLIENT_T0 };
    validators.assertValid(validators.publicRequest, reqSingle, 'public request');
    validators.assertValid(validators.headers.idempotencyKey, 'val-sv-200-single', 'idempotency key');

    // 200 accepted (single) + replay
    const singleAccepted = buildAcceptedResult({ ticketId: singleId, tripId: TRIP_1, ticketStatus: 'exhausted' });
    let singleCalls = 0;
    h.core.setHandler((_req, res, captured) => {
      singleCalls += 1;
      sendCoreJson(res, 200, singleAccepted, {
        'x-trace-id': String(captured.headers['x-trace-id'] ?? ''),
        ...(singleCalls > 1 ? { 'idempotency-replayed': 'true' } : {}),
      });
    });

    const okSingle = await h.callPublic({ key: 'val-sv-200-single', body: reqSingle });
    assert.equal(okSingle.status, 200, JSON.stringify(okSingle.body));
    validators.assertValid(validators.headers.traceId, okSingle.headers.get('x-trace-id'), '200 single X-Trace-Id');
    validators.assertValid(validators.result, okSingle.body, '200 single result');

    const replay = await h.callPublic({ key: 'val-sv-200-single', body: reqSingle });
    assert.equal(replay.status, 200, JSON.stringify(replay.body));
    validators.assertValid(validators.headers.idempotencyReplayed, replay.headers.get('idempotency-replayed'), 'replay header');
    validators.assertValid(validators.headers.traceId, replay.headers.get('x-trace-id'), 'replay X-Trace-Id');
    validators.assertValid(validators.result, replay.body, '200 replay result');

    // 200 accepted (day pass)
    h.core.setHandler((_req, res, captured) => {
      sendCoreJson(
        res,
        200,
        buildAcceptedResult({
          ticketId: dailyId,
          tripId: TRIP_1,
          ticketStatus: 'active',
          journeysUsed: 1,
          expiresAt: '2026-07-11T08:00:00.000Z',
        }),
        { 'x-trace-id': String(captured.headers['x-trace-id'] ?? '') },
      );
    });
    const okDaily = await h.callPublic({
      key: 'val-sv-200-daily',
      body: { ticketId: dailyId, tripId: TRIP_1, validatorId: VALIDATOR, clientTime: CLIENT_T0 },
    });
    assert.equal(okDaily.status, 200, JSON.stringify(okDaily.body));
    validators.assertValid(validators.result, okDaily.body, '200 daily result');

    // 200 rejected (all 4 stable reasons)
    for (const reason of [
      'already-validated-on-trip',
      'ticket-not-found',
      'ticket-exhausted',
      'ticket-expired',
    ] as const) {
      h.core.setHandler((_req, res, captured) => {
        sendCoreJson(res, 200, buildRejectedResult({ reason, ticketId: dailyId, tripId: TRIP_2 }), {
          'x-trace-id': String(captured.headers['x-trace-id'] ?? ''),
        });
      });
      const rej = await h.callPublic({
        key: `val-sv-rej-${reason}`,
        body: { ticketId: dailyId, tripId: TRIP_2, validatorId: VALIDATOR, clientTime: CLIENT_T0 },
      });
      assert.equal(rej.status, 200, `${reason}: ${JSON.stringify(rej.body)}`);
      validators.assertValid(validators.headers.traceId, rej.headers.get('x-trace-id'), `${reason} X-Trace-Id`);
      validators.assertValid(validators.result, rej.body, `200 ${reason}`);
    }

    // 400 invalid request
    const bad400 = await h.callPublic({ key: 'abc', body: { ticketId: 'bad' } });
    assert.equal(bad400.status, 400, JSON.stringify(bad400.body));
    validators.assertValid(validators.headers.traceId, bad400.headers.get('x-trace-id'), '400 X-Trace-Id');
    validators.assertValid(validators.problem, bad400.body, '400 Problem');

    // 401 unauthenticated
    const unauth401 = await h.callPublic({ token: null, key: 'val-sv-401-unauth', body: reqSingle });
    assert.equal(unauth401.status, 401, JSON.stringify(unauth401.body));
    validators.assertValid(validators.headers.traceId, unauth401.headers.get('x-trace-id'), '401 X-Trace-Id');
    validators.assertValid(validators.headers.wwwAuthenticate, unauth401.headers.get('www-authenticate'), '401 WWW-Authenticate');
    validators.assertValid(validators.problem, unauth401.body, '401 Problem');

    // 403 forbidden
    const forbidden403 = await h.callPublic({ token: h.pass1.token, key: 'val-sv-403-pass', body: reqSingle });
    assert.equal(forbidden403.status, 403, JSON.stringify(forbidden403.body));
    validators.assertValid(validators.headers.traceId, forbidden403.headers.get('x-trace-id'), '403 X-Trace-Id');
    validators.assertValid(validators.problem, forbidden403.body, '403 Problem');

    // 404 trip-not-found
    h.core.setHandler((_req, res, captured) => {
      const traceId = String(captured.headers['x-trace-id'] ?? '');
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
    });
    const notFound404 = await h.callPublic({
      key: 'val-sv-404-trip',
      body: { ticketId: singleId, tripId: TRIP_MISSING, validatorId: VALIDATOR, clientTime: CLIENT_T0 },
    });
    assert.equal(notFound404.status, 404, JSON.stringify(notFound404.body));
    validators.assertValid(validators.headers.traceId, notFound404.headers.get('x-trace-id'), '404 X-Trace-Id');
    validators.assertValid(validators.problem, notFound404.body, '404 Problem');

    // 409 idempotency-key-reused
    const conflict409 = await h.callPublic({
      key: 'val-sv-200-single',
      body: { ticketId: singleId, tripId: TRIP_2, validatorId: VALIDATOR, clientTime: CLIENT_T0 },
    });
    assert.equal(conflict409.status, 409, JSON.stringify(conflict409.body));
    validators.assertValid(validators.headers.traceId, conflict409.headers.get('x-trace-id'), '409 X-Trace-Id');
    validators.assertValid(validators.problem, conflict409.body, '409 Problem');

    // 500 internal error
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
    const err500 = await h.callPublic({ key: 'val-sv-500-err', body: reqSingle });
    assert.equal(err500.status, 500, JSON.stringify(err500.body));
    validators.assertValid(validators.headers.traceId, err500.headers.get('x-trace-id'), '500 X-Trace-Id');
    validators.assertValid(validators.problem, err500.body, '500 Problem');

    // 503 service unavailable (Core drops connection)
    h.core.setHandler((_req, res) => {
      res.socket?.destroy();
    });
    const unavail503 = await h.callPublic({ key: 'val-sv-503-down', body: reqSingle });
    assert.equal(unavail503.status, 503, JSON.stringify(unavail503.body));
    validators.assertValid(validators.headers.traceId, unavail503.headers.get('x-trace-id'), '503 X-Trace-Id');
    validators.assertValid(validators.headers.retryAfter, unavail503.headers.get('retry-after'), '503 Retry-After');
    validators.assertValid(validators.problem, unavail503.body, '503 Problem');
    } finally {
      await h.close();
    }
  },
);
