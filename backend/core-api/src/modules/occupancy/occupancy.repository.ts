// Read-only SQL over `trip_occupancy` and `ticket_validations` (tables of `ticket-validation`).
// shortcut: lives in `occupancy` instead of `modules/validations` (design DD-01/R-01) so as not to
// collide with TASK-VAL-05 in flight; move it there once that module is in main (validation.md §6).
import type pg from 'pg';

export interface ValidationFilters {
  ticketId?: string;
  tripId?: string;
  outcome?: 'accepted' | 'rejected';
}

/** Keyset position: `validated_at` with microseconds (R-02) and `id`. */
export interface ValidationCursor {
  validatedAt: string;
  id: string;
}

export interface ValidationRow {
  validationId: string;
  operationId: string;
  ticketId: string;
  tripId: string;
  validatorId: string;
  staffAccountId: string;
  outcome: 'accepted' | 'rejected';
  reason: string | null;
  clientTime: Date;
  validatedAt: Date;
  cursorAt: string;
}

/** `accepted_validations` of the trip, or 0 when it has no row yet (FD-03, never inserts one). */
export async function findAcceptedValidations(pool: pg.Pool, tripId: string): Promise<number> {
  const { rows } = await pool.query<{ accepted_validations: number }>(
    'SELECT accepted_validations FROM trip_occupancy WHERE trip_id = $1',
    [tripId],
  );
  return rows[0]?.accepted_validations ?? 0;
}

/** One page newest first, `validated_at DESC, id DESC`, after `cursor` (DD-02). Never selects request_hash or response_body. */
export async function findValidationsPage(
  pool: pg.Pool,
  filters: ValidationFilters,
  limit: number,
  cursor: ValidationCursor | undefined,
): Promise<ValidationRow[]> {
  const { rows } = await pool.query<ValidationRow>(
    `SELECT id AS "validationId", operation_id AS "operationId", ticket_id AS "ticketId", trip_id AS "tripId",
            validator_id AS "validatorId", staff_account_id AS "staffAccountId", outcome, reason,
            client_time AS "clientTime", validated_at AS "validatedAt",
            to_char(validated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "cursorAt"
       FROM ticket_validations
      WHERE ($1::uuid IS NULL OR ticket_id = $1)
        AND ($2::uuid IS NULL OR trip_id = $2)
        AND ($3::text IS NULL OR outcome = $3)
        AND ($4::timestamptz IS NULL OR (validated_at, id) < ($4::timestamptz, $5::uuid))
      ORDER BY validated_at DESC, id DESC
      LIMIT $6`,
    [filters.ticketId ?? null, filters.tripId ?? null, filters.outcome ?? null, cursor?.validatedAt ?? null, cursor?.id ?? null, limit],
  );
  return rows;
}
