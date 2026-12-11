import { apiFetch } from '../auth/apiFetch.ts';

// Shapes from backend/contracts/openapi/core-api.yaml (TicketType, Ticket, TicketPurchase, TicketPage).
export type Validity = { kind: 'journeys'; journeys: number } | { kind: 'duration'; durationMinutes: number };
export type TicketType = { id: string; code: string; name: string; description: string; priceCents: number; currency: string; validity: Validity; version: number };
export type Ticket = {
  id: string; ticketTypeId: string; ticketTypeVersion: number; name: string; pricePaidCents: number; currency: string;
  validity: Validity; status: 'issued' | 'active' | 'exhausted' | 'expired'; journeysUsed: number;
  activatedAt: string | null; expiresAt: string | null; purchasedAt: string;
};
export type TicketPurchase = { purchaseId: string; ticket: Ticket };
export type TicketPage = { items: Ticket[]; nextCursor: string | null };

/** One purchase intent: the key is reused on every retry of the same purchase (REQ-TP-11). */
export type PurchaseIntent = { ticketTypeId: string; key: string };
export type PurchaseOutcome =
  | { kind: 'issued'; purchase: TicketPurchase; replayed: boolean }
  | { kind: 'retry' }
  | { kind: 'rejected'; status: number };

// 32 hex chars from getRandomValues: also works outside a secure context, where crypto.randomUUID does not exist.
export const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');

/** Keeps the pending intent for the same type (a retry); any other type starts a new intent. */
export function intentFor(current: PurchaseIntent | null, ticketTypeId: string): PurchaseIntent {
  return current?.ticketTypeId === ticketTypeId ? current : { ticketTypeId, key: newKey() };
}

/** `retry` means the outcome is unknown (lost response or 5xx): repeat with the same intent. */
export async function purchase(intent: PurchaseIntent): Promise<PurchaseOutcome> {
  let response: Response;
  try {
    response = await apiFetch('/api/v1/ticket-purchases', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': intent.key },
      body: JSON.stringify({ ticketTypeId: intent.ticketTypeId }),
    });
  } catch {
    return { kind: 'retry' };
  }
  if (response.status === 201) {
    return { kind: 'issued', purchase: await response.json() as TicketPurchase, replayed: response.headers.get('Idempotency-Replayed') === 'true' };
  }
  return response.status >= 500 ? { kind: 'retry' } : { kind: 'rejected', status: response.status };
}

export async function getJson<T>(path: string): Promise<T> {
  const response = await apiFetch(path, { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return await response.json() as T;
}
