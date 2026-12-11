import { v7 as uuidv7 } from 'uuid';
import type pg from 'pg';
import type { PublicValidationInput } from './validations.schemas.js';

export interface Attempt {
  request_hash: string;
  status: string;
}

export async function beginAttempt(pool: pg.Pool, key: string, hash: string, traceId: string,
  input: PublicValidationInput, staffAccountId: string): Promise<Attempt> {
  const { rows } = await pool.query<Attempt>(`
    INSERT INTO validation_attempts
      (id, operation_id, request_hash, ticket_id, trip_id, validator_id, staff_account_id,
       client_time, status, last_trace_id)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'pending',$9)
    ON CONFLICT (operation_id) DO UPDATE SET
      attempt_count = validation_attempts.attempt_count + 1,
      last_trace_id = EXCLUDED.last_trace_id,
      updated_at = CURRENT_TIMESTAMP
    RETURNING request_hash, status`,
  [uuidv7(), key, hash, input.ticketId, input.tripId, input.validatorId, staffAccountId,
    input.clientTime, traceId]);
  return rows[0]!;
}

/** Completed attempts retain their authoritative 200 snapshot on later failures. */
export async function finishAttempt(pool: pg.Pool, key: string, status: string, httpStatus: number,
  body: unknown): Promise<void> {
  const result = body as { validationId?: unknown; outcome?: unknown; reason?: unknown } | null;
  await pool.query(`UPDATE validation_attempts SET
    status = $2, last_http_status = $3, last_validation_id = $4,
    last_outcome = $5, last_reason = $6, updated_at = CURRENT_TIMESTAMP
    WHERE operation_id = $1 AND status <> 'completed'`,
  [key, status, httpStatus,
    typeof result?.validationId === 'string' ? result.validationId : null,
    result?.outcome === 'accepted' || result?.outcome === 'rejected' ? result.outcome : null,
    typeof result?.reason === 'string' ? result.reason : null]);
}
