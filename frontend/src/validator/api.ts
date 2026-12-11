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

export function newValidationIntent(ticketId: string, tripId: string, validatorId: string): ValidationIntent {
  // A new key and timestamp are created only when the operator starts a new operation.
  return {
    key: crypto.randomUUID(),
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
    if (response.status === 503 || response.status >= 500) return { kind: 'unknown', status: response.status };
    const problem = await response.json().catch(() => null) as { detail?: string; title?: string } | null;
    return { kind: 'error', status: response.status, detail: problem?.detail ?? problem?.title ?? 'Pedido recusado.' };
  } catch {
    return { kind: 'unknown', status: null };
  }
}
