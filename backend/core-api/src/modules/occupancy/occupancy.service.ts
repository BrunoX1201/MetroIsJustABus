import type pg from 'pg';
import { findAcceptedValidations, findValidationsPage } from './occupancy.repository.js';
import { encodeCursor, type ValidationsQuery } from './occupancy.schemas.js';

export type OccupancyLevel = 'low' | 'medium' | 'high';

/**
 * Occupancy level of DV-04 (occupancy-usage FD-02): exact integer comparison, no rounding and no
 * clamp above 100%. Exact because capacity <= 2147483647 keeps 85 * capacity below 2^53 (FD-01).
 */
export function computeOccupancyLevel(acceptedValidations: number, capacity: number): OccupancyLevel {
  const percent = acceptedValidations * 100;
  if (percent < 50 * capacity) return 'low';
  if (percent <= 85 * capacity) return 'medium';
  return 'high';
}

/** Counter of a concrete trip with the occupancy level; `null` when the trip does not exist (REQ-OCC-03). */
export async function getTripOccupancy(
  pool: pg.Pool,
  network: { readPersistedPlan(tripId: string): Promise<unknown> },
  tripId: string,
  capacity: number,
): Promise<{ acceptedValidations: number; capacity: number; level: OccupancyLevel } | null> {
  if (!(await network.readPersistedPlan(tripId))) return null;
  const acceptedValidations = await findAcceptedValidations(pool, tripId);
  return { acceptedValidations, capacity, level: computeOccupancyLevel(acceptedValidations, capacity) };
}

/** One page of the validation history (REQ-OCC-05, 06): fetches `limit + 1` to know if there is a next page. */
export async function listValidations(pool: pg.Pool, { filters, limit, cursor }: ValidationsQuery) {
  const rows = await findValidationsPage(pool, filters, limit + 1, cursor);
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    items: page.map((row) => ({
      validationId: row.validationId,
      operationId: row.operationId,
      ticketId: row.ticketId,
      tripId: row.tripId,
      validatorId: row.validatorId,
      staffAccountId: row.staffAccountId,
      outcome: row.outcome,
      reason: row.reason,
      clientTime: row.clientTime.toISOString(),
      validatedAt: row.validatedAt.toISOString(),
    })),
    nextCursor: rows.length > limit && last ? encodeCursor({ validatedAt: last.cursorAt, id: last.validationId }, filters) : null,
  };
}
