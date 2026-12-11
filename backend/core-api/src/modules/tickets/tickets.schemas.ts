import { z } from 'zod';

/** FD-08 / ADR-0009: 8 to 128 characters of [A-Za-z0-9_-]. */
export const idempotencyKeySchema = z.string().regex(/^[A-Za-z0-9_-]{8,128}$/);

/** Strict: `passengerId`, a price or any other property is a 400 (REQ-TP-08, DV-15). */
export const purchaseRequestSchema = z.strictObject({ ticketTypeId: z.uuid() });

/** The opaque cursor is base64url JSON of the last item's purchasedAt and id (design §3). */
const cursorSchema = z.string().transform((value, context) => {
  const parsed = z
    .object({ p: z.iso.datetime(), i: z.uuid() })
    .safeParse((() => {
      try {
        return JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
      } catch {
        return undefined;
      }
    })());
  if (!parsed.success) {
    context.addIssue({ code: 'custom', message: 'invalid cursor' });
    return z.NEVER;
  }
  return { purchasedAt: new Date(parsed.data.p), id: parsed.data.i };
});

export const walletQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: cursorSchema.optional(),
});

export const ticketIdSchema = z.uuid();
