// Request schemas of `disruptions` (design §4.1, FD-05, FD-07, FD-12; core-api.yaml, TASK-DIS-02).
// Strict objects: any property outside the contract (for example actorId or, on PATCH, type) is 400.
import { z } from 'zod';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A UUID; lower-cased so a retry in upper case hashes the same (ADR-0009). */
export const uuidSchema = z
  .string()
  .regex(UUID)
  .transform((id) => id.toLowerCase());

/** UtcInstant of the contract: no fractional seconds, `Z`. */
const instant = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/)
  .refine((value) => new Date(value).toISOString() === value.replace('Z', '.000Z'), 'not a valid instant');

/** Repeated ids or more than 100 → 400 (design §4.1). */
const ids = z
  .array(uuidSchema)
  .max(100)
  .refine((list) => new Set(list).size === list.length, 'repeated ids');

const description = z.string().min(1).max(500);
const delayMinutes = z.number().int().min(1); // FD-12: no upper bound

const common = {
  lineIds: ids.optional(),
  stopIds: ids.optional(),
  tripIds: ids.optional(),
  startsAt: instant,
  endsAt: instant.nullable().optional(), // null = omitted (design §4.1)
  description: description.optional(),
};

export const createDisruptionSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('delay'), ...common, delayMinutes }),
  z.strictObject({ type: z.literal('cancellation'), ...common }),
  z.strictObject({ type: z.literal('diversion'), ...common, notServedStopIds: ids.min(1) }),
  z.strictObject({ type: z.literal('closure'), ...common }),
]);
export type CreateDisruptionInput = z.infer<typeof createDisruptionSchema>;

const expectedVersion = z.number().int().min(1);

export const updateDisruptionSchema = z
  .strictObject({
    expectedVersion,
    lineIds: ids.optional(),
    stopIds: ids.optional(),
    tripIds: ids.optional(),
    notServedStopIds: ids.min(1).optional(),
    startsAt: instant.optional(),
    endsAt: instant.nullable().optional(), // null clears the planned end
    delayMinutes: delayMinutes.optional(),
    description: description.nullable().optional(), // null removes it
  })
  .refine((body) => Object.keys(body).length > 1, 'The request changes nothing besides expectedVersion.');
export type UpdateDisruptionInput = z.infer<typeof updateDisruptionSchema>;

export const endDisruptionSchema = z.strictObject({ expectedVersion });

/** ADR-0009 / FD-07: 8 to 128 characters of [A-Za-z0-9_-]. */
export const idempotencyKeySchema = z.string().regex(/^[A-Za-z0-9_-]{8,128}$/);

export const STATUSES = ['scheduled', 'active', 'expired', 'ended'] as const;
export type Status = (typeof STATUSES)[number];

export const listQuerySchema = z.object({
  lineId: uuidSchema.optional(),
  stopId: uuidSchema.optional(),
  tripId: uuidSchema.optional(),
  status: z
    .string()
    .optional()
    .transform((value, context) => {
      const list = (value ?? 'active,scheduled').split(',');
      if (list.some((s) => !(STATUSES as readonly string[]).includes(s)) || new Set(list).size !== list.length) {
        context.addIssue({ code: 'custom', message: 'invalid status' });
        return z.NEVER;
      }
      return list as Status[];
    }),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().min(1).optional(),
});
