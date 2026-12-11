import { z } from 'zod';
import type { ValidationCursor, ValidationFilters } from './occupancy.repository.js';

/** RFC UUID version 7, as in `network` (R-12). */
export const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Strict query of `GET /v1/validations` (DD-02, DD-05, R-02, R-07): repeated parameters arrive as
 * arrays and fail `z.string()`; unknown ones (`offset`) fail `strictObject`; empty values fail too.
 */
const querySchema = z.strictObject({
  ticketId: z.uuid().optional(),
  tripId: z.uuid().optional(),
  outcome: z.enum(['accepted', 'rejected']).optional(),
  limit: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(1).max(100)).optional(),
  cursor: z.string().regex(/^[A-Za-z0-9_-]+$/).optional(),
});

const cursorPayload = z.strictObject({
  v: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/),
  i: z.uuid(),
  f: z.tuple([z.string().nullable(), z.string().nullable(), z.string().nullable()]),
});

function filterKey(filters: ValidationFilters): [string | null, string | null, string | null] {
  return [filters.ticketId ?? null, filters.tripId ?? null, filters.outcome ?? null];
}

/** Opaque cursor: base64url JSON of the last item's position and the active filters (R-02). */
export function encodeCursor(position: ValidationCursor, filters: ValidationFilters): string {
  return Buffer.from(JSON.stringify({ v: position.validatedAt, i: position.id, f: filterKey(filters) })).toString('base64url');
}

export type ValidationsQuery = { filters: ValidationFilters; limit: number; cursor?: ValidationCursor };

/** `null` = 400 invalid-request. */
export function parseValidationsQuery(query: unknown): ValidationsQuery | null {
  const parsed = querySchema.safeParse(query);
  if (!parsed.success) return null;
  const { ticketId, tripId, outcome, limit = 20, cursor } = parsed.data;
  const filters: ValidationFilters = { ticketId, tripId, outcome };
  if (cursor === undefined) return { filters, limit };

  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  const position = cursorPayload.safeParse(payload);
  if (!position.success) return null;
  // Bound to the filters it was issued with: any change is a 400 (R-02).
  if (JSON.stringify(position.data.f) !== JSON.stringify(filterKey(filters))) return null;
  return { filters, limit, cursor: { validatedAt: position.data.v, id: position.data.i } };
}
