import { createHash } from 'node:crypto';
import { z } from 'zod';

const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)
  .transform((value) => value.toLowerCase());
const utcTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/)
  .refine((value) => !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 19) === value.slice(0, 19))
  .transform((value) => new Date(value).toISOString());

export const idempotencyKeySchema = z.string().regex(/^[A-Za-z0-9_-]{8,128}$/);
export const publicValidationRequestSchema = z.strictObject({
  ticketId: uuid,
  tripId: uuid,
  validatorId: z.string().regex(/^[A-Za-z0-9_:-]{1,64}$/),
  clientTime: utcTime,
});

export type PublicValidationInput = z.infer<typeof publicValidationRequestSchema>;

export function requestHash(input: PublicValidationInput, staffAccountId: string): string {
  return createHash('sha256').update(JSON.stringify({
    clientTime: input.clientTime,
    staffAccountId: staffAccountId.toLowerCase(),
    ticketId: input.ticketId,
    tripId: input.tripId,
    validatorId: input.validatorId,
  })).digest('hex');
}
