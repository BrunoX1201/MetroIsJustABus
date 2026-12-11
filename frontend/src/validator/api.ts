import { apiFetch } from '../auth/apiFetch.ts';

export type ValidationIntent = {
  key: string;
  body: { ticketId: string; tripId: string; validatorId: string; clientTime: string };
};
export type ValidationResult = {
  validationId: string;
  outcome: 'accepted' | 'rejected';
  reason: 'already-validated-on-trip' | 'ticket-not-found' | 'ticket-exhausted' | 'ticket-expired' | null;
  ticketId: string;
  tripId: string;
  validatedAt: string;
};
export type ValidationOutcome =
  | { kind: 'result'; result: ValidationResult; replayed: boolean }
  | { kind: 'unknown'; status: number | null }
  | { kind: 'error'; status: number; detail: string };

/** RFC 4122 UUID v4 using getRandomValues (available on private-IP HTTP contexts). */
export function newValidationKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function newValidationIntent(ticketId: string, tripId: string, validatorId: string): ValidationIntent {
  // A new key and timestamp are created only when the operator starts a new operation.
  return {
    key: newValidationKey(),
    body: { ticketId: ticketId.trim(), tripId, validatorId: validatorId.trim(), clientTime: new Date().toISOString() },
  };
}

/** One HTTP attempt per deliberate click; repeat the identical payload after 503 / lost response. */
export async function submitValidation(intent: ValidationIntent): Promise<ValidationOutcome> {
  try {
    const response = await apiFetch('/api/validation/v1/validations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'Idempotency-Key': intent.key },
      body: JSON.stringify(intent.body),
    });
    if (response.status === 200) {
      return {
        kind: 'result',
        result: await response.json() as ValidationResult,
        replayed: response.headers.get('Idempotency-Replayed') === 'true',
      };
    }
    if (response.status >= 500) return { kind: 'unknown', status: response.status };
    const problem = await response.json().catch(() => null) as { detail?: string; title?: string } | null;
    return { kind: 'error', status: response.status, detail: problem?.detail ?? problem?.title ?? 'Pedido recusado.' };
  } catch {
    return { kind: 'unknown', status: null };
  }
}
