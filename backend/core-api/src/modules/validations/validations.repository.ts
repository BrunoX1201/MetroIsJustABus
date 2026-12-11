// Database access for `ticket_validations` and `trip_occupancy` in `metro_core` (TASK-VAL-05).
// Principle 2: only this repository executes SQL on `ticket_validations` and `trip_occupancy`;
// `trips`, `tickets` and `audit_log` are accessed solely through their module services.
import type pg from 'pg';
import { v7 as uuidv7 } from 'uuid';
import type { Tx } from '../../infra/db.js';
import type { ValidationRejectionReason, ValidationResult } from './validations.schemas.js';

/** Statement timeout scoped to each validation transaction (design §7, NFR-2). */
export const VALIDATION_STATEMENT_TIMEOUT_MS = 1_500;

export const OPERATION_ID_CONSTRAINT = 'ticket_validations_operation_id_key';
export const ACCEPTED_TRIP_CONSTRAINT = 'uq_ticket_validations_accepted_trip';

const UNIQUE_VIOLATION = '23505';

export interface StoredValidationRow {
  operation_id: string;
  request_hash: string;
  response_body: ValidationResult;
}

export interface InsertTicketValidationRow {
  id: string;
  operationId: string;
  requestHash: string;
  ticketId: string;
  tripId: string;
  validatorId: string;
  staffAccountId: string;
  clientTime: string;
  validatedAt: Date;
  outcome: 'accepted' | 'rejected';
  reason: ValidationRejectionReason | null;
  responseBody: ValidationResult;
}

export interface ValidationsRepository {
  findValidationByOperationId(db: pg.Pool | Tx, operationId: string): Promise<StoredValidationRow | undefined>;
  setValidationTransactionTimeout(tx: Tx, timeoutMs?: number): Promise<void>;
  acquireAntiPassbackLock(tx: Tx, ticketId: string, tripId: string): Promise<void>;
  hasAcceptedValidationOnTrip(tx: Tx, ticketId: string, tripId: string): Promise<boolean>;
  insertTicketValidation(tx: Tx, row: InsertTicketValidationRow): Promise<void>;
  incrementTripOccupancy(tx: Tx, tripId: string): Promise<void>;
}

export function isUniqueConstraintViolation(error: unknown, constraintName: string): boolean {
  if (!(error instanceof Error)) return false;
  const { code, constraint } = error as { code?: unknown; constraint?: unknown };
  return code === UNIQUE_VIOLATION && constraint === constraintName;
}

export async function findValidationByOperationId(
  db: pg.Pool | Tx,
  operationId: string,
): Promise<StoredValidationRow | undefined> {
  const { rows } = await db.query<StoredValidationRow>(
    `SELECT operation_id, request_hash, response_body
       FROM ticket_validations
      WHERE operation_id = $1`,
    [operationId],
  );
  return rows[0];
}

export async function setValidationTransactionTimeout(
  tx: Tx,
  timeoutMs: number = VALIDATION_STATEMENT_TIMEOUT_MS,
): Promise<void> {
  await tx.query("SELECT set_config('statement_timeout', $1, true)", [`${timeoutMs}ms`]);
}

/**
 * Transaction-scoped advisory lock serializing concurrent validations of the same `(ticketId, tripId)`
 * before anti-passback evaluation and `consumeForValidation` (design §5, DD-02, R-04).
 */
export async function acquireAntiPassbackLock(tx: Tx, ticketId: string, tripId: string): Promise<void> {
  await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1::text || ':' || $2::text, 0))", [
    ticketId,
    tripId,
  ]);
}

export async function hasAcceptedValidationOnTrip(tx: Tx, ticketId: string, tripId: string): Promise<boolean> {
  const { rows } = await tx.query<{ exists: boolean }>(
    `SELECT EXISTS (
       SELECT 1
         FROM ticket_validations
        WHERE ticket_id = $1
          AND trip_id = $2
          AND outcome = 'accepted'
     ) AS exists`,
    [ticketId, tripId],
  );
  return rows[0]?.exists === true;
}

export async function insertTicketValidation(tx: Tx, row: InsertTicketValidationRow): Promise<void> {
  await tx.query(
    `INSERT INTO ticket_validations
       (id, operation_id, request_hash, ticket_id, trip_id, validator_id, staff_account_id,
        client_time, validated_at, outcome, reason, response_body)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb)`,
    [
      row.id,
      row.operationId,
      row.requestHash,
      row.ticketId,
      row.tripId,
      row.validatorId,
      row.staffAccountId,
      row.clientTime,
      row.validatedAt,
      row.outcome,
      row.reason,
      JSON.stringify(row.responseBody),
    ],
  );
}

/** Atomic upsert incrementing the trip's accepted validation counter inside the validation transaction (DD-05). */
export async function incrementTripOccupancy(tx: Tx, tripId: string): Promise<void> {
  await tx.query(
    `INSERT INTO trip_occupancy (id, trip_id, accepted_validations)
     VALUES ($1, $2, 1)
     ON CONFLICT (trip_id) DO UPDATE
       SET accepted_validations = trip_occupancy.accepted_validations + 1,
           updated_at = CURRENT_TIMESTAMP`,
    [uuidv7(), tripId],
  );
}

export const validationsRepository: ValidationsRepository = {
  findValidationByOperationId,
  setValidationTransactionTimeout,
  acquireAntiPassbackLock,
  hasAcceptedValidationOnTrip,
  insertTicketValidation,
  incrementTripOccupancy,
};
