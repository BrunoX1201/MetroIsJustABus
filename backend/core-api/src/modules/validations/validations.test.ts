/**
 * Unit tests for `core-api` validations module (TASK-VAL-05; design §8, DD-07, DD-09, R-08):
 * schemas, canonical request hash, injectable clock/consumer, FD-03 evaluation order and JSON logs.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type pg from 'pg';
import { DomainError } from '../../domain-error.js';
import type { Tx } from '../../infra/db.js';
import type { StoredValidationRow, ValidationsRepository } from './validations.repository.js';
import {
  computeValidationRequestHash,
  idempotencyKeySchema,
  internalValidationRequestSchema,
  isValidUtcInstant,
  type InternalValidationInput,
} from './validations.schemas.js';
import { createValidationsService } from './validations.service.js';

const TICKET_ID = '01a2591c-3d40-7b21-8f3a-6c1e2d4b5a69';
const TRIP_ID = '01900000-0000-7000-8001-202607100100';
const STAFF_ID = '01a25706-e780-76e9-be30-e36bb274bfe1';
const STAFF_2_ID = '01a25706-e780-76e9-be30-e36bb274bfe2';
const BASE_INPUT: InternalValidationInput = {
  ticketId: TICKET_ID,
  tripId: TRIP_ID,
  validatorId: 'VAL-01',
  clientTime: '2026-07-10T08:00:00Z',
  staffAccountId: STAFF_ID,
};

const fakePool = {} as pg.Pool;
const fakeTx = {} as Tx;

function makeInMemoryRepo(initial: Map<string, StoredValidationRow> = new Map()) {
  const rows = new Map(initial);
  const accepted = new Set<string>();
  let occupancyIncrements = 0;

  const repository: ValidationsRepository = {
    async findValidationByOperationId(_db, operationId) {
      return rows.get(operationId);
    },
    async setValidationTransactionTimeout() {
      // no-op in unit test
    },
    async acquireAntiPassbackLock() {
      // no-op in unit test
    },
    async hasAcceptedValidationOnTrip(_tx, ticketId, tripId) {
      return accepted.has(`${ticketId}:${tripId}`);
    },
    async insertTicketValidation(_tx, row) {
      rows.set(row.operationId, {
        operation_id: row.operationId,
        request_hash: row.requestHash,
        response_body: row.responseBody,
      });
      if (row.outcome === 'accepted') {
        accepted.add(`${row.ticketId}:${row.tripId}`);
      }
    },
    async incrementTripOccupancy() {
      occupancyIncrements += 1;
    },
  };

  return {
    repository,
    rows,
    accepted,
    get occupancyIncrements() {
      return occupancyIncrements;
    },
  };
}

test('should validate Idempotency-Key and strict internal validation payloads when inputs match or violate FD-05/FD-06', () => {
  assert.equal(idempotencyKeySchema.safeParse('val-op-k01').success, true);
  assert.equal(idempotencyKeySchema.safeParse('short').success, false);
  assert.equal(idempotencyKeySchema.safeParse('invalid key!').success, false);
  assert.equal(idempotencyKeySchema.safeParse('a'.repeat(129)).success, false);

  const parsed = internalValidationRequestSchema.safeParse({
    ...BASE_INPUT,
    ticketId: TICKET_ID.toUpperCase(),
    tripId: TRIP_ID.toUpperCase(),
    staffAccountId: STAFF_ID.toUpperCase(),
  });
  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.equal(parsed.data.ticketId, TICKET_ID);
    assert.equal(parsed.data.tripId, TRIP_ID);
    assert.equal(parsed.data.staffAccountId, STAFF_ID);
    assert.equal(parsed.data.clientTime, '2026-07-10T08:00:00.000Z');
  }

  // Rejects unknown properties, invalid UUIDs, invalid validatorId, non-UTC or impossible calendar dates.
  assert.equal(internalValidationRequestSchema.safeParse({ ...BASE_INPUT, extra: true }).success, false);
  assert.equal(internalValidationRequestSchema.safeParse({ ...BASE_INPUT, ticketId: 'not-a-uuid' }).success, false);
  assert.equal(internalValidationRequestSchema.safeParse({ ...BASE_INPUT, validatorId: '' }).success, false);
  assert.equal(internalValidationRequestSchema.safeParse({ ...BASE_INPUT, validatorId: 'VAL 01' }).success, false);
  assert.equal(isValidUtcInstant('2026-07-10T08:00:00+01:00'), false);
  assert.equal(isValidUtcInstant('2026-02-30T08:00:00Z'), false);
  assert.equal(isValidUtcInstant('2026-07-10T08:00:00.123456Z'), true);
});

test('should compute identical canonical SHA-256 request hashes for equivalent formatting and distinct hashes when any field changes', () => {
  const baseHash = computeValidationRequestHash(BASE_INPUT);
  assert.match(baseHash, /^[0-9a-f]{64}$/);

  const equivalentHash = computeValidationRequestHash({
    ticketId: TICKET_ID.toUpperCase(),
    tripId: TRIP_ID.toUpperCase(),
    validatorId: 'VAL-01',
    clientTime: '2026-07-10T08:00:00.000Z',
    staffAccountId: STAFF_ID.toUpperCase(),
  });
  assert.equal(equivalentHash, baseHash);

  assert.notEqual(computeValidationRequestHash({ ...BASE_INPUT, staffAccountId: STAFF_2_ID }), baseHash);
  assert.notEqual(computeValidationRequestHash({ ...BASE_INPUT, validatorId: 'VAL-02' }), baseHash);
  assert.notEqual(computeValidationRequestHash({ ...BASE_INPUT, clientTime: '2026-07-10T08:00:01Z' }), baseHash);
});

test('should use the injected Core clock, pass it to consumeForValidation and emit structured JSON logs without secrets', async () => {
  const coreNow = new Date('2026-07-10T09:15:30.000Z');
  const mem = makeInMemoryRepo();
  let observedAt: Date | undefined;
  let auditCalls = 0;

  const service = createValidationsService({
    pool: fakePool,
    now: () => coreNow,
    repository: mem.repository,
    runTransaction: async (_pool, work) => work(fakeTx),
    tripExists: async () => true,
    consumeForValidation: async (_tx, ticketId, at) => {
      observedAt = at;
      return {
        outcome: 'accepted',
        ticket: {
          id: ticketId,
          status: 'exhausted',
          journeysUsed: 1,
          activatedAt: at.toISOString(),
          expiresAt: null,
        },
      };
    },
    recordAudit: async () => {
      auditCalls += 1;
      return { id: '01900000-0000-7000-8000-000000000001', at: coreNow };
    },
  });

  const logs: string[] = [];
  const originalLog = console.log;
  console.log = (...args: unknown[]) => {
    logs.push(args.join(' '));
  };

  let outcome;
  try {
    outcome = await service.validateTicket('val-unit-k01', BASE_INPUT);
  } finally {
    console.log = originalLog;
  }

  assert.equal(outcome.replayed, false);
  assert.equal(outcome.body.outcome, 'accepted');
  assert.equal(outcome.body.reason, null);
  assert.equal(outcome.body.validatedAt, coreNow.toISOString());
  assert.equal(outcome.body.clientTime, '2026-07-10T08:00:00.000Z');
  assert.equal(observedAt?.toISOString(), coreNow.toISOString());
  assert.equal(auditCalls, 1);
  assert.equal(mem.occupancyIncrements, 1);

  const parsedLog = JSON.parse(logs[0]!) as Record<string, unknown>;
  assert.equal(parsedLog.service, 'core-api');
  assert.equal(parsedLog.operationId, 'val-unit-k01');
  assert.equal(parsedLog.validationId, outcome.body.validationId);
  assert.equal(parsedLog.ticketId, TICKET_ID);
  assert.equal(parsedLog.outcome, 'accepted');
  assert.equal(parsedLog.reason, null);
  assert.equal('traceId' in parsedLog, true);
});

test('should enforce FD-03 precedence, replay stored snapshots without side effects and throw 409 on payload mismatch', async () => {
  const coreNow = new Date('2026-07-10T08:00:00.000Z');
  const mem = makeInMemoryRepo();
  let consumeCalls = 0;
  let auditCalls = 0;

  const service = createValidationsService({
    pool: fakePool,
    now: () => coreNow,
    repository: mem.repository,
    runTransaction: async (_pool, work) => work(fakeTx),
    tripExists: async (_tx, tripId) => tripId === TRIP_ID,
    consumeForValidation: async () => {
      consumeCalls += 1;
      return { outcome: 'rejected', reason: 'ticket-expired' };
    },
    recordAudit: async () => {
      auditCalls += 1;
      return { id: '01900000-0000-7000-8000-000000000002', at: coreNow };
    },
  });

  // Missing trip fails with 404 before consumeForValidation or audit.
  await assert.rejects(
    service.validateTicket('val-unit-missing-trip', {
      ...BASE_INPUT,
      tripId: '01900000-0000-7000-8001-202607109999',
    }),
    (error: unknown) => error instanceof DomainError && error.code === 'trip-not-found',
  );
  assert.equal(consumeCalls, 0);
  assert.equal(auditCalls, 0);

  // Anti-passback precedes consumeForValidation and persists ticket: null.
  mem.accepted.add(`${TICKET_ID}:${TRIP_ID}`);
  const antiPassback = await service.validateTicket('val-unit-antipass', BASE_INPUT);
  assert.equal(antiPassback.replayed, false);
  assert.equal(antiPassback.body.outcome, 'rejected');
  assert.equal(antiPassback.body.reason, 'already-validated-on-trip');
  assert.equal(antiPassback.body.ticket, null);
  assert.equal(consumeCalls, 0);
  assert.equal(auditCalls, 1);
  assert.equal(mem.occupancyIncrements, 0);

  // Canonical replay returns exact stored snapshot without re-calling consumeForValidation or audit.
  const replayed = await service.validateTicket('val-unit-antipass', {
    ...BASE_INPUT,
    ticketId: TICKET_ID.toUpperCase(),
    clientTime: '2026-07-10T08:00:00.000Z',
  });
  assert.equal(replayed.replayed, true);
  assert.deepEqual(replayed.body, antiPassback.body);
  assert.equal(consumeCalls, 0);
  assert.equal(auditCalls, 1);

  // Reusing the same key with another staffAccountId throws idempotency-key-reused (409).
  await assert.rejects(
    service.validateTicket('val-unit-antipass', { ...BASE_INPUT, staffAccountId: STAFF_2_ID }),
    (error: unknown) => error instanceof DomainError && error.code === 'idempotency-key-reused',
  );
});
