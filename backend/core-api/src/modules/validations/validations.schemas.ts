// Request validation schemas and canonical request hash for `ticket-validation` on `core-api`
// (TASK-VAL-05; `.ai/sdd/specs/ticket-validation/design.md` §3.2, §4, FD-05, FD-06, DD-07, R-08).
import { createHash } from 'node:crypto';
import { z } from 'zod';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;
const VALIDATOR_ID_PATTERN = /^[A-Za-z0-9_:-]{1,64}$/;
const UTC_INSTANT_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?Z$/;

/** Validates a real ISO 8601 UTC calendar instant ending in `Z` (rejects impossible dates such as Feb 30). */
export function isValidUtcInstant(value: string): boolean {
  const match = UTC_INSTANT_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  if (month < 1 || month > 12 || day < 1 || hour > 23 || minute > 59 || second > 59) return false;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day > daysInMonth) return false;
  return !Number.isNaN(Date.parse(value));
}

/** FD-05 / ADR-0009: 8 to 128 characters of `[A-Za-z0-9_-]`. */
export const idempotencyKeySchema = z.string().regex(IDEMPOTENCY_KEY_PATTERN);

const uuidSchema = z
  .string()
  .regex(UUID_PATTERN)
  .transform((value) => value.toLowerCase());

const clientTimeSchema = z
  .string()
  .refine(isValidUtcInstant, 'clientTime must be a valid ISO 8601 UTC timestamp ending in Z')
  .transform((value) => new Date(value).toISOString());

/** Strict internal validation request body (`backend/contracts/openapi/core-api.yaml`). */
export const internalValidationRequestSchema = z.strictObject({
  ticketId: uuidSchema,
  tripId: uuidSchema,
  validatorId: z.string().regex(VALIDATOR_ID_PATTERN),
  clientTime: clientTimeSchema,
  staffAccountId: uuidSchema,
});

export type InternalValidationInput = z.infer<typeof internalValidationRequestSchema>;

export type ValidationRejectionReason =
  | 'already-validated-on-trip'
  | 'ticket-not-found'
  | 'ticket-exhausted'
  | 'ticket-expired';

export interface ValidatedTicket {
  id: string;
  status: 'active' | 'exhausted';
  journeysUsed: number;
  activatedAt: string;
  expiresAt: string | null;
}

export interface ValidationAcceptedResult {
  validationId: string;
  outcome: 'accepted';
  reason: null;
  ticketId: string;
  tripId: string;
  validatorId: string;
  clientTime: string;
  validatedAt: string;
  ticket: ValidatedTicket;
}

export interface ValidationRejectedResult {
  validationId: string;
  outcome: 'rejected';
  reason: ValidationRejectionReason;
  ticketId: string;
  tripId: string;
  validatorId: string;
  clientTime: string;
  validatedAt: string;
  ticket: null;
}

export type ValidationResult = ValidationAcceptedResult | ValidationRejectedResult;

/**
 * Canonical SHA-256 request hash (FD-05, R-08, ADR-0009):
 * alphabetical keys `{ clientTime, staffAccountId, ticketId, tripId, validatorId }`,
 * UUIDs lower-cased and `clientTime` normalized via `toISOString()`.
 */
export function computeValidationRequestHash(input: InternalValidationInput): string {
  const canonical = JSON.stringify({
    clientTime: new Date(input.clientTime).toISOString(),
    staffAccountId: input.staffAccountId.toLowerCase(),
    ticketId: input.ticketId.toLowerCase(),
    tripId: input.tripId.toLowerCase(),
    validatorId: input.validatorId,
  });
  return createHash('sha256').update(canonical).digest('hex');
}
