/**
 * OpenAPI JSON Schema contract tests of `ticket-validation` on `core-api` (TASK-VAL-04, AC-18):
 * validates `POST /v1/internal/validations` requests, headers and responses (`200`, `400`, `401`,
 * `404`, `409`, `500`, `503`) with Ajv2020 (strict mode) and manually registered `uuid` and
 * `date-time` formats against `backend/contracts/openapi/schemas/ticket-validation/` (DD-07, R-06).
 */
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { test } from 'node:test';
import { v7 as uuidv7 } from 'uuid';
import { createPool } from '../../src/infra/db.js';
import {
  CLIENT_T0,
  CLIENT_T0_NORMALIZED,
  createCoreContractValidators,
  HOUR_MS,
  skip,
  startCoreValidationHarness,
  T0,
  TRIP_1,
  TRIP_2,
  TRIP_MISSING,
  VALIDATOR,
} from '../support/validations.js';

const red = process.env.VAL_RED === '1';
const validators = createCoreContractValidators();

test('should validate valid contract examples and reject invalid payloads using Ajv2020 with manual uuid and date-time formats (AC-18)', () => {
  const sampleTicketId = uuidv7();
  const sampleValidationId = uuidv7();
  const sampleStaffId = uuidv7();

  validators.assertValid(
    validators.internalRequest,
    {
      ticketId: sampleTicketId,
      tripId: TRIP_1,
      validatorId: VALIDATOR,
      clientTime: CLIENT_T0,
      staffAccountId: sampleStaffId,
    },
    'valid internal request',
  );
  assert.equal(
    validators.internalRequest({
      ticketId: 'not-a-uuid',
      tripId: TRIP_1,
      validatorId: VALIDATOR,
      clientTime: CLIENT_T0,
      staffAccountId: sampleStaffId,
    }),
    false,
    'invalid uuid must fail manual uuid format',
  );
  assert.equal(
    validators.internalRequest({
      ticketId: sampleTicketId,
      tripId: TRIP_1,
      validatorId: VALIDATOR,
      clientTime: '2026-02-30T08:00:00Z',
      staffAccountId: sampleStaffId,
    }),
    false,
    'impossible calendar date must fail manual date-time format',
  );
  assert.equal(
    validators.internalRequest({
      ticketId: sampleTicketId,
      tripId: TRIP_1,
      validatorId: VALIDATOR,
      clientTime: CLIENT_T0,
      staffAccountId: sampleStaffId,
      extraField: true,
    }),
    false,
    'unknown property must fail additionalProperties: false',
  );

  validators.assertValid(
    validators.result,
    {
      validationId: sampleValidationId,
      outcome: 'accepted',
      reason: null,
      ticketId: sampleTicketId,
      tripId: TRIP_1,
      validatorId: VALIDATOR,
      clientTime: CLIENT_T0_NORMALIZED,
      validatedAt: T0.toISOString(),
      ticket: {
        id: sampleTicketId,
        status: 'exhausted',
        journeysUsed: 1,
        activatedAt: T0.toISOString(),
        expiresAt: null,
      },
    },
    'valid accepted result',
  );
  validators.assertValid(
    validators.result,
    {
      validationId: sampleValidationId,
      outcome: 'rejected',
      reason: 'already-validated-on-trip',
      ticketId: sampleTicketId,
      tripId: TRIP_1,
      validatorId: VALIDATOR,
      clientTime: CLIENT_T0_NORMALIZED,
      validatedAt: T0.toISOString(),
      ticket: null,
    },
    'valid rejected result',
  );
  assert.equal(
    validators.result({
      validationId: sampleValidationId,
      outcome: 'rejected',
      reason: 'ticket-not-found',
      ticketId: sampleTicketId,
      tripId: TRIP_1,
      validatorId: VALIDATOR,
      clientTime: CLIENT_T0_NORMALIZED,
      validatedAt: T0.toISOString(),
    }),
    false,
    'rejected result missing explicit ticket: null must fail',
  );

  validators.assertValid(
    validators.problem,
    {
      type: 'https://metroisjustabus.example/problems/trip-not-found',
      title: 'Trip not found',
      status: 404,
      detail: 'The requested concrete trip does not exist.',
      instance: '/v1/internal/validations',
      traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
    },
    'valid problem details',
  );
  validators.assertValid(validators.headers.traceId, '4bf92f3577b34da6a3ce929d0e0e4736', 'valid traceId');
  assert.equal(validators.headers.traceId('0'.repeat(32)), false, 'all-zero traceId must fail');
});

test(
  'should produce internal validation responses and headers matching the published JSON schemas for 200, 400, 401, 404, 409, 500 and 503 (AC-18)',
  { skip, todo: red ? false : 'pending TASK-VAL-05/09' },
  async () => {
    const h = await startCoreValidationHarness('val04corec');
    try {
      const singleId = await h.insertTicket({ kind: 'journeys', status: 'issued' });
    const dailyId = await h.insertTicket({ kind: 'duration', status: 'issued' });
    const expiredDailyId = await h.insertTicket({
      kind: 'duration',
      status: 'active',
      journeysUsed: 1,
      activatedAt: new Date(T0.getTime() - 24 * HOUR_MS),
      expiresAt: T0,
    });

    const baseRequest = (ticketId: string, tripId = TRIP_1) => ({
      ticketId,
      tripId,
      validatorId: VALIDATOR,
      clientTime: CLIENT_T0,
      staffAccountId: h.staff1.accountId,
    });

    // 200 accepted (single) + replay
    const reqSingle = baseRequest(singleId, TRIP_1);
    validators.assertValid(validators.internalRequest, reqSingle, '200 single request');
    validators.assertValid(validators.headers.idempotencyKey, 'val-ct-200-single', 'idempotency key');
    const okSingle = await h.callInternal({ key: 'val-ct-200-single', body: reqSingle });
    assert.equal(okSingle.status, 200, JSON.stringify(okSingle.body));
    validators.assertValid(validators.headers.traceId, okSingle.headers.get('x-trace-id'), '200 single X-Trace-Id');
    validators.assertValid(validators.result, okSingle.body, '200 single result');

    const replay = await h.callInternal({ key: 'val-ct-200-single', body: reqSingle });
    assert.equal(replay.status, 200, JSON.stringify(replay.body));
    validators.assertValid(validators.headers.idempotencyReplayed, replay.headers.get('idempotency-replayed'), 'replay header');
    validators.assertValid(validators.headers.traceId, replay.headers.get('x-trace-id'), 'replay X-Trace-Id');
    validators.assertValid(validators.result, replay.body, '200 replay result');

    // 200 accepted (day pass) + 200 rejected (all 4 reasons)
    const okDaily = await h.callInternal({ key: 'val-ct-200-daily', body: baseRequest(dailyId, TRIP_1) });
    assert.equal(okDaily.status, 200, JSON.stringify(okDaily.body));
    validators.assertValid(validators.result, okDaily.body, '200 daily result');

    for (const [key, ticketId, tripId, label] of [
      ['val-ct-rej-anti', dailyId, TRIP_1, 'already-validated-on-trip'],
      ['val-ct-rej-exh', singleId, TRIP_2, 'ticket-exhausted'],
      ['val-ct-rej-exp', expiredDailyId, TRIP_2, 'ticket-expired'],
      ['val-ct-rej-nf', uuidv7(), TRIP_2, 'ticket-not-found'],
    ] as const) {
      const rej = await h.callInternal({ key, body: baseRequest(ticketId, tripId) });
      assert.equal(rej.status, 200, `${label}: ${JSON.stringify(rej.body)}`);
      validators.assertValid(validators.headers.traceId, rej.headers.get('x-trace-id'), `${label} X-Trace-Id`);
      validators.assertValid(validators.result, rej.body, `200 ${label}`);
    }

    // 400 invalid request
    const bad400 = await h.callInternal({ key: 'abc', body: { ticketId: 'bad' } });
    assert.equal(bad400.status, 400, JSON.stringify(bad400.body));
    validators.assertValid(validators.headers.traceId, bad400.headers.get('x-trace-id'), '400 X-Trace-Id');
    validators.assertValid(validators.problem, bad400.body, '400 Problem');

    // 401 unauthenticated
    const unauth401 = await h.callInternal({ token: null, key: 'val-ct-401-unauth', body: reqSingle });
    assert.equal(unauth401.status, 401, JSON.stringify(unauth401.body));
    validators.assertValid(validators.headers.traceId, unauth401.headers.get('x-trace-id'), '401 X-Trace-Id');
    validators.assertValid(validators.headers.wwwAuthenticate, unauth401.headers.get('www-authenticate'), '401 WWW-Authenticate');
    validators.assertValid(validators.problem, unauth401.body, '401 Problem');

    // 404 trip-not-found
    const notFound404 = await h.callInternal({ key: 'val-ct-404-trip', body: baseRequest(singleId, TRIP_MISSING) });
    assert.equal(notFound404.status, 404, JSON.stringify(notFound404.body));
    validators.assertValid(validators.headers.traceId, notFound404.headers.get('x-trace-id'), '404 X-Trace-Id');
    validators.assertValid(validators.problem, notFound404.body, '404 Problem');

    // 409 idempotency-key-reused
    const conflict409 = await h.callInternal({ key: 'val-ct-200-single', body: baseRequest(singleId, TRIP_2) });
    assert.equal(conflict409.status, 409, JSON.stringify(conflict409.body));
    validators.assertValid(validators.headers.traceId, conflict409.headers.get('x-trace-id'), '409 X-Trace-Id');
    validators.assertValid(validators.problem, conflict409.body, '409 Problem');

    // 500 internal error (mid-transaction DB error)
    const freshSingleId = await h.insertTicket({ kind: 'journeys', status: 'issued' });
    await h.db.pool.query(`
      CREATE FUNCTION fail_ct_trip_occupancy() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        RAISE EXCEPTION 'simulated contract 500';
      END
      $$;
      CREATE TRIGGER fail_ct_trip_occupancy
        BEFORE INSERT ON trip_occupancy
        FOR EACH ROW EXECUTE FUNCTION fail_ct_trip_occupancy();
    `);
    try {
      const err500 = await h.callInternal({ key: 'val-ct-500-err', body: baseRequest(freshSingleId, TRIP_2) });
      assert.equal(err500.status, 500, JSON.stringify(err500.body));
      validators.assertValid(validators.headers.traceId, err500.headers.get('x-trace-id'), '500 X-Trace-Id');
      validators.assertValid(validators.problem, err500.body, '500 Problem');
    } finally {
      await h.db.pool.query('DROP TRIGGER IF EXISTS fail_ct_trip_occupancy ON trip_occupancy');
      await h.db.pool.query('DROP FUNCTION IF EXISTS fail_ct_trip_occupancy()');
    }

    // 503 service unavailable (database unreachable)
    const { createApp } = await import('../../src/app.js');
    const deadPool = createPool({ connectionString: 'postgres://metro_core:metro_core_dev@127.0.0.1:1/metro_core' });
    const downServer: Server = createApp({ pool: deadPool, now: () => h.clock.now }).listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => downServer.once('listening', resolve));
    const downAddress = downServer.address();
    if (!downAddress || typeof downAddress === 'string') throw new Error('Invalid down server address');
    try {
      const unavail503 = await h.callInternal({
        url: `http://127.0.0.1:${downAddress.port}`,
        key: 'val-ct-503-down',
        body: baseRequest(freshSingleId, TRIP_1),
      });
      assert.equal(unavail503.status, 503, JSON.stringify(unavail503.body));
      validators.assertValid(validators.headers.traceId, unavail503.headers.get('x-trace-id'), '503 X-Trace-Id');
      validators.assertValid(validators.headers.retryAfter, unavail503.headers.get('retry-after'), '503 Retry-After');
      validators.assertValid(validators.problem, unavail503.body, '503 Problem');
    } finally {
      await new Promise<void>((resolve) => downServer.close(() => resolve()));
      await deadPool.end();
    }
    } finally {
      await h.close();
    }
  },
);
