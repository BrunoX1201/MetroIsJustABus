// Authoritative ticket validation domain service in `core-api` (TASK-VAL-05).
// Implements the deterministic ACID evaluation order FD-03, idempotency FD-05 / DD-01 / ADR-0009,
// concurrency DD-02, occupancy DD-05, audit FD-09, and injectable clock/consumer DD-09.
import { currentTraceId } from '@metro/shared/observability';
import type pg from 'pg';
import { v7 as uuidv7 } from 'uuid';
import { DomainError } from '../../domain-error.js';
import { withTransaction, type Tx } from '../../infra/db.js';
import { audit, type AuditEntry } from '../audit/audit.service.js';
import { tripExists as networkTripExists } from '../network/network-plans.service.js';
import { ticketsService, type ConsumeResult } from '../tickets/tickets.service.js';
import {
  ACCEPTED_TRIP_CONSTRAINT,
  isUniqueConstraintViolation,
  OPERATION_ID_CONSTRAINT,
  validationsRepository,
  type ValidationsRepository,
} from './validations.repository.js';
import {
  computeValidationRequestHash,
  type InternalValidationInput,
  type ValidationAcceptedResult,
  type ValidationRejectedResult,
  type ValidationResult,
} from './validations.schemas.js';

export type ConsumeForValidationFn = (tx: Tx, ticketId: string, at: Date) => Promise<ConsumeResult>;
export type TripExistsFn = (tx: Tx, tripId: string) => Promise<boolean>;
export type RecordAuditFn = (tx: Tx, entry: AuditEntry) => Promise<{ id: string; at: Date }>;
export type RunTransactionFn = <T>(pool: pg.Pool, work: (tx: Tx) => Promise<T>) => Promise<T>;

export interface ValidationsServiceDeps {
  pool: pg.Pool;
  now?: () => Date;
  consumeForValidation?: ConsumeForValidationFn;
  tripExists?: TripExistsFn;
  recordAudit?: RecordAuditFn;
  repository?: ValidationsRepository;
  runTransaction?: RunTransactionFn;
}

export interface ValidationOutcome {
  replayed: boolean;
  body: ValidationResult;
}

const MAX_CONFLICT_ROUNDS = 3;

/**
 * Structured JSON domain log required by REQ-VAL-11 and AC-22 (decision recorded in TASK-VAL-04):
 * top-level `traceId`, `operationId`, `validationId`, `ticketId`, `outcome` and `reason`,
 * with no Authorization headers, tokens or personal data.
 */
function logValidationDecision(operationId: string, body: ValidationResult, replayed: boolean): void {
  console.log(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      level: 'info',
      service: 'core-api',
      traceId: currentTraceId() ?? null,
      msg: replayed ? 'Ticket validation replayed' : 'Ticket validation completed',
      operationId,
      validationId: body.validationId,
      ticketId: body.ticketId,
      outcome: body.outcome,
      reason: body.reason,
      replayed,
    }),
  );
}

export function createValidationsService(deps: ValidationsServiceDeps) {
  const now = deps.now ?? (() => new Date());
  const consumeTicket = deps.consumeForValidation ?? ticketsService.consumeForValidation;
  const checkTripExists = deps.tripExists ?? networkTripExists;
  const recordAudit = deps.recordAudit ?? audit.record;
  const repo = deps.repository ?? validationsRepository;
  const runTransaction = deps.runTransaction ?? withTransaction;

  async function validateTicket(operationId: string, rawInput: InternalValidationInput): Promise<ValidationOutcome> {
    const input: InternalValidationInput = {
      ticketId: rawInput.ticketId.toLowerCase(),
      tripId: rawInput.tripId.toLowerCase(),
      validatorId: rawInput.validatorId,
      clientTime: new Date(rawInput.clientTime).toISOString(),
      staffAccountId: rawInput.staffAccountId.toLowerCase(),
    };
    const requestHash = computeValidationRequestHash(input);

    const replayOrConflict = async (): Promise<{ replayed: true; body: ValidationResult } | undefined> => {
      const existing = await repo.findValidationByOperationId(deps.pool, operationId);
      if (!existing) return undefined;
      if (existing.request_hash !== requestHash) {
        throw new DomainError('idempotency-key-reused', 'This Idempotency-Key was already used with a different request.');
      }
      return { replayed: true, body: existing.response_body };
    };

    const evaluateInTransaction = async (tx: Tx): Promise<ValidationResult> => {
      await repo.setValidationTransactionTimeout(tx);

      // Step (2) of FD-03: verify concrete trip existence through the network module within tx.
      if (!(await checkTripExists(tx, input.tripId))) {
        throw new DomainError('trip-not-found', 'The requested concrete trip does not exist.');
      }

      // Step (3) of FD-03 + DD-02: serialize concurrent validations on (ticketId, tripId), then check anti-passback.
      await repo.acquireAntiPassbackLock(tx, input.ticketId, input.tripId);
      const alreadyValidated = await repo.hasAcceptedValidationOnTrip(tx, input.ticketId, input.tripId);

      // Authoritative Core UTC clock (DV-02): clientTime is stored only and never used for validity.
      const coreNow = now();
      const validatedAt = coreNow.toISOString();
      const validationId = uuidv7();

      if (alreadyValidated) {
        const result: ValidationRejectedResult = {
          validationId,
          outcome: 'rejected',
          reason: 'already-validated-on-trip',
          ticketId: input.ticketId,
          tripId: input.tripId,
          validatorId: input.validatorId,
          clientTime: input.clientTime,
          validatedAt,
          ticket: null,
        };
        await repo.insertTicketValidation(tx, {
          id: validationId,
          operationId,
          requestHash,
          ticketId: input.ticketId,
          tripId: input.tripId,
          validatorId: input.validatorId,
          staffAccountId: input.staffAccountId,
          clientTime: input.clientTime,
          validatedAt: coreNow,
          outcome: 'rejected',
          reason: result.reason,
          responseBody: result,
        });
        await recordAudit(tx, {
          actorId: input.staffAccountId,
          action: 'validation.record',
          entity: 'ticket_validation',
          entityId: validationId,
          after: result,
        });
        return result;
      }

      // Step (4) of FD-03: delegate ticket state evaluation and consumption to the tickets module.
      const consumed = await consumeTicket(tx, input.ticketId, coreNow);

      if (consumed.outcome === 'rejected') {
        const result: ValidationRejectedResult = {
          validationId,
          outcome: 'rejected',
          reason: consumed.reason,
          ticketId: input.ticketId,
          tripId: input.tripId,
          validatorId: input.validatorId,
          clientTime: input.clientTime,
          validatedAt,
          ticket: null,
        };
        await repo.insertTicketValidation(tx, {
          id: validationId,
          operationId,
          requestHash,
          ticketId: input.ticketId,
          tripId: input.tripId,
          validatorId: input.validatorId,
          staffAccountId: input.staffAccountId,
          clientTime: input.clientTime,
          validatedAt: coreNow,
          outcome: 'rejected',
          reason: result.reason,
          responseBody: result,
        });
        await recordAudit(tx, {
          actorId: input.staffAccountId,
          action: 'validation.record',
          entity: 'ticket_validation',
          entityId: validationId,
          after: result,
        });
        return result;
      }

      const result: ValidationAcceptedResult = {
        validationId,
        outcome: 'accepted',
        reason: null,
        ticketId: input.ticketId,
        tripId: input.tripId,
        validatorId: input.validatorId,
        clientTime: input.clientTime,
        validatedAt,
        ticket: consumed.ticket,
      };
      await repo.insertTicketValidation(tx, {
        id: validationId,
        operationId,
        requestHash,
        ticketId: input.ticketId,
        tripId: input.tripId,
        validatorId: input.validatorId,
        staffAccountId: input.staffAccountId,
        clientTime: input.clientTime,
        validatedAt: coreNow,
        outcome: 'accepted',
        reason: null,
        responseBody: result,
      });
      await recordAudit(tx, {
        actorId: input.staffAccountId,
        action: 'validation.record',
        entity: 'ticket_validation',
        entityId: validationId,
        after: result,
      });
      await repo.incrementTripOccupancy(tx, input.tripId);
      return result;
    };

    for (let round = 0; round < MAX_CONFLICT_ROUNDS; round++) {
      // Step (1) of FD-03: check Idempotency-Key before opening a write transaction.
      const existing = await replayOrConflict();
      if (existing) {
        logValidationDecision(operationId, existing.body, true);
        return existing;
      }

      try {
        const body = await runTransaction(deps.pool, evaluateInTransaction);
        logValidationDecision(operationId, body, false);
        return { replayed: false, body };
      } catch (error) {
        if (isUniqueConstraintViolation(error, OPERATION_ID_CONSTRAINT)) {
          // Concurrent request with the same Idempotency-Key committed first; transaction rolled back.
          continue;
        }
        if (isUniqueConstraintViolation(error, ACCEPTED_TRIP_CONSTRAINT)) {
          // Defensive anti-passback guard (DD-02): transaction rolled back; retry sees the accepted row.
          continue;
        }
        if (error instanceof DomainError && error.code === 'trip-not-found') {
          // A concurrent request with the same key may have committed meanwhile (ADR-0009).
          const committed = await replayOrConflict();
          if (committed) {
            logValidationDecision(operationId, committed.body, true);
            return committed;
          }
        }
        throw error;
      }
    }

    throw new Error('Validation concurrency conflict did not resolve');
  }

  return { validateTicket };
}
