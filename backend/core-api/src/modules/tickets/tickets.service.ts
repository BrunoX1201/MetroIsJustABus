import { createHash } from 'node:crypto';
import type pg from 'pg';
import { v7 as uuidv7, validate as validateUuid } from 'uuid';
import { DomainError } from '../../domain-error.js';
import { withTransaction, type Tx } from '../../infra/db.js';
import {
  findPassengerTicket,
  findPurchaseByKey,
  listPassengerTickets,
  insertPurchase,
  insertTicket,
  listTicketTypesOnSale,
  lockTicket,
  lockTicketTypeOnSale,
  setPurchaseResponse,
  updateTicketLifecycle,
  type TicketRow,
  type TicketTypeRow,
} from './tickets.repository.js';

type Validity = { kind: 'journeys'; journeys: number } | { kind: 'duration'; durationMinutes: number };

// The CHECK of design §2 guarantees the column of the other kind is null.
function toValidity(row: Pick<TicketTypeRow, 'validity_kind' | 'journeys' | 'duration_minutes'>): Validity {
  return row.validity_kind === 'journeys'
    ? { kind: 'journeys', journeys: row.journeys! }
    : { kind: 'duration', durationMinutes: row.duration_minutes! };
}

/** TicketType of the OpenAPI contract (`backend/contracts/openapi/core-api.yaml`). */
export interface TicketType {
  id: string;
  code: string;
  name: string;
  description: string;
  priceCents: number;
  currency: string;
  validity: Validity;
  version: number;
}

function toTicketType(row: TicketTypeRow): TicketType {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description,
    priceCents: row.price_cents,
    currency: row.currency,
    validity: toValidity(row),
    version: row.version,
  };
}

export async function listTicketTypes(pool: pg.Pool): Promise<TicketType[]> {
  return (await listTicketTypesOnSale(pool)).map(toTicketType);
}

/** Ticket of the OpenAPI contract; dates in UTC with Z. */
export interface Ticket {
  id: string;
  ticketTypeId: string;
  ticketTypeVersion: number;
  name: string;
  pricePaidCents: number;
  currency: string;
  validity: Validity;
  status: TicketRow['status'];
  journeysUsed: number;
  activatedAt: string | null;
  expiresAt: string | null;
  purchasedAt: string;
}

function toTicket(row: TicketRow): Ticket {
  return {
    id: row.id,
    ticketTypeId: row.ticket_type_id,
    ticketTypeVersion: row.ticket_type_version,
    name: row.name,
    pricePaidCents: row.price_paid_cents,
    currency: row.currency,
    validity: toValidity(row),
    status: row.status,
    journeysUsed: row.journeys_used,
    activatedAt: row.activated_at?.toISOString() ?? null,
    expiresAt: row.expires_at?.toISOString() ?? null,
    purchasedAt: row.purchased_at.toISOString(),
  };
}

export interface TicketPurchase {
  purchaseId: string;
  ticket: Ticket;
}

/**
 * Idempotent purchase (design §4, ADR-0009, FD-05 to FD-08). Throws DomainError
 * `idempotency-key-reused` (409) or `ticket-type-not-available` (422); 4xx leave no trace.
 */
export async function purchaseTicket(
  pool: pg.Pool,
  passengerId: string,
  key: string,
  input: { ticketTypeId: string },
  now: () => Date = () => new Date(),
): Promise<{ replayed: boolean; body: TicketPurchase }> {
  // Canonical JSON of the validated body: its only key, so the order is fixed. A UUID is
  // case-insensitive, so it is lower-cased first and an upper-case retry still replays.
  const ticketTypeId = input.ticketTypeId.toLowerCase();
  const requestHash = createHash('sha256').update(JSON.stringify({ ticketTypeId })).digest('hex');

  const replayOrConflict = async (): Promise<{ replayed: true; body: TicketPurchase } | undefined> => {
    const existing = await findPurchaseByKey(pool, passengerId, key);
    if (!existing) return undefined;
    if (existing.request_hash !== requestHash) {
      throw new DomainError('idempotency-key-reused', 'This Idempotency-Key was already used with a different request.');
    }
    return { replayed: true, body: existing.response_body as TicketPurchase };
  };

  // Two rounds at most: a conflict on insert means another request with this key committed first,
  // so the second lookup finds it (if that one rolled back, our insert would not have conflicted).
  for (let round = 0; round < 2; round++) {
    const existing = await replayOrConflict();
    if (existing) return existing;

    let created: TicketPurchase | undefined;
    try {
      created = await withTransaction(pool, purchaseInTransaction);
    } catch (error) {
      // The key may have been committed by a concurrent request after the lookup above; a committed
      // key wins over the on-sale rule (AC-14, ADR-0009). If that request is still in flight, the 422
      // is what a serial order with this request first would give, and it leaves no trace.
      if (error instanceof DomainError && error.code === 'ticket-type-not-available') {
        const committed = await replayOrConflict();
        if (committed) return committed;
      }
      throw error;
    }
    if (created) {
      console.log(`core-api: ticket purchase ${created.purchaseId} issued ticket ${created.ticket.id}`); // REQ-TP-10, no personal data
      return { replayed: false, body: created };
    }
  }
  throw new Error('Idempotency key conflict did not resolve');

  async function purchaseInTransaction(tx: Tx): Promise<TicketPurchase | undefined> {
    const type = await lockTicketTypeOnSale(tx, ticketTypeId);
    if (!type) throw new DomainError('ticket-type-not-available', 'The requested ticket type is not on sale.');
    const purchaseId = uuidv7();
    if (!(await insertPurchase(tx, { id: purchaseId, passengerId, key, requestHash, type }))) return undefined;
    const ticket = await insertTicket(tx, { id: uuidv7(), passengerId, purchaseId, type, purchasedAt: now() });
    const body: TicketPurchase = { purchaseId, ticket: toTicket(ticket) };
    await setPurchaseResponse(tx, purchaseId, body);
    return body;
  }
}

export interface WalletCursor {
  purchasedAt: Date;
  id: string;
}

// shortcut: the cursor keeps milliseconds; purchased_at is always written from a JS Date, so no
// row has microseconds. Revisit if anything else ever writes purchased_at.
export function encodeCursor(ticket: Ticket): string {
  return Buffer.from(JSON.stringify({ p: ticket.purchasedAt, i: ticket.id })).toString('base64url');
}

/** Wallet page (REQ-TP-07, REQ-TP-12): effective status, never writes (FD-09). */
export async function listMyTickets(
  pool: pg.Pool,
  passengerId: string,
  page: { limit: number; after?: WalletCursor },
  now: Date = new Date(),
): Promise<{ items: Ticket[]; nextCursor: string | null }> {
  const rows = await listPassengerTickets(pool, passengerId, now, { limit: page.limit + 1, after: page.after });
  const items = rows.slice(0, page.limit).map(toTicket);
  return { items, nextCursor: rows.length > page.limit ? encodeCursor(items.at(-1)!) : null };
}

/** DomainError `ticket-not-found` when it does not exist or belongs to another account (DD-02). */
export async function getMyTicket(pool: pg.Pool, passengerId: string, ticketId: string, now: Date = new Date()): Promise<Ticket> {
  const row = await findPassengerTicket(pool, passengerId, ticketId, now);
  if (!row) throw new DomainError('ticket-not-found', 'Ticket not found.');
  return toTicket(row);
}

/** Result of `consumeForValidation` (`backend/contracts/tickets.md` §3). */
export type ConsumeResult =
  | {
      outcome: 'accepted';
      ticket: { id: string; status: 'active' | 'exhausted'; journeysUsed: number; activatedAt: string; expiresAt: string | null };
    }
  | { outcome: 'rejected'; reason: 'ticket-not-found' | 'ticket-exhausted' | 'ticket-expired' };

/**
 * The only way to change a ticket's state (tickets.md §3, DV-01, FD-10). Runs inside the caller's
 * transaction with `at` = core-api time (DV-02); never commits or rolls back. Rules apply in order.
 */
export async function consumeForValidation(tx: Tx, ticketId: string, at: Date): Promise<ConsumeResult> {
  // A non-UUID cannot exist; casting it in SQL would abort the caller's transaction (22P02).
  if (!validateUuid(ticketId)) return { outcome: 'rejected', reason: 'ticket-not-found' }; // rule 1
  const row = await lockTicket(tx, ticketId);
  if (!row) return { outcome: 'rejected', reason: 'ticket-not-found' }; // rule 1
  if (row.status === 'exhausted') return { outcome: 'rejected', reason: 'ticket-exhausted' }; // rule 2

  const used = row.journeys_used + 1;
  let next: Parameters<typeof updateTicketLifecycle>[2];
  if (row.validity_kind === 'journeys') {
    // rules 4 and 5
    next = {
      status: used >= row.journeys! ? 'exhausted' : 'active',
      journeys_used: used,
      activated_at: row.activated_at ?? at,
      expires_at: null,
    };
  } else if (row.status === 'issued') {
    // rule 6
    next = { status: 'active', journeys_used: 1, activated_at: at, expires_at: new Date(at.getTime() + row.duration_minutes! * 60_000) };
  } else {
    if (at.getTime() >= row.expires_at!.getTime()) return { outcome: 'rejected', reason: 'ticket-expired' }; // rule 3
    next = { status: 'active', journeys_used: used, activated_at: row.activated_at, expires_at: row.expires_at }; // rule 7
  }

  const updated = await updateTicketLifecycle(tx, ticketId, next);
  return {
    outcome: 'accepted',
    ticket: {
      id: updated.id,
      status: updated.status as 'active' | 'exhausted',
      journeysUsed: updated.journeys_used,
      activatedAt: updated.activated_at!.toISOString(),
      expiresAt: updated.expires_at?.toISOString() ?? null,
    },
  };
}

/** What other modules (ticket-validation) call; they never touch the tickets repository. */
export const ticketsService = { consumeForValidation };
