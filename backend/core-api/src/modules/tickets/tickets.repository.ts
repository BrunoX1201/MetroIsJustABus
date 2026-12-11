import type pg from 'pg';
import type { Tx } from '../../infra/db.js';

export interface TicketTypeRow {
  id: string;
  code: string;
  name: string;
  description: string;
  price_cents: number;
  currency: string;
  validity_kind: 'journeys' | 'duration';
  journeys: number | null;
  duration_minutes: number | null;
  version: number;
}

/** Types on sale (REQ-TP-01); the order is only for a stable response. */
export async function listTicketTypesOnSale(pool: pg.Pool): Promise<TicketTypeRow[]> {
  const result = await pool.query<TicketTypeRow>(
    `SELECT id, code, name, description, price_cents, currency, validity_kind, journeys, duration_minutes, version
       FROM ticket_types
      WHERE on_sale
      ORDER BY price_cents, code`,
  );
  return result.rows;
}

/** Lifecycle columns of a ticket, as consumeForValidation reads and writes them. */
export interface TicketLifecycleRow {
  id: string;
  validity_kind: 'journeys' | 'duration';
  journeys: number | null;
  duration_minutes: number | null;
  status: 'issued' | 'active' | 'exhausted';
  journeys_used: number;
  activated_at: Date | null;
  expires_at: Date | null;
}

const LIFECYCLE_COLUMNS = 'id, validity_kind, journeys, duration_minutes, status, journeys_used, activated_at, expires_at';

/** Locks the ticket row until the caller's transaction ends (tickets.md §3). */
export async function lockTicket(tx: Tx, ticketId: string): Promise<TicketLifecycleRow | undefined> {
  const result = await tx.query<TicketLifecycleRow>(`SELECT ${LIFECYCLE_COLUMNS} FROM tickets WHERE id = $1 FOR UPDATE`, [ticketId]);
  return result.rows[0];
}

export async function updateTicketLifecycle(
  tx: Tx,
  ticketId: string,
  next: Pick<TicketLifecycleRow, 'status' | 'journeys_used' | 'activated_at' | 'expires_at'>,
): Promise<TicketLifecycleRow> {
  const result = await tx.query<TicketLifecycleRow>(
    `UPDATE tickets
        SET status = $2, journeys_used = $3, activated_at = $4, expires_at = $5, updated_at = now()
      WHERE id = $1
      RETURNING ${LIFECYCLE_COLUMNS}`,
    [ticketId, next.status, next.journeys_used, next.activated_at, next.expires_at],
  );
  return result.rows[0]!;
}

/** API columns of a ticket; `status` is the effective one when read for the wallet (FD-09). */
export interface TicketRow {
  id: string;
  ticket_type_id: string;
  ticket_type_version: number;
  name: string;
  price_paid_cents: number;
  currency: string;
  validity_kind: 'journeys' | 'duration';
  journeys: number | null;
  duration_minutes: number | null;
  status: 'issued' | 'active' | 'exhausted' | 'expired';
  journeys_used: number;
  activated_at: Date | null;
  expires_at: Date | null;
  purchased_at: Date;
}

const TICKET_COLUMNS = `id, ticket_type_id, ticket_type_version, name, price_paid_cents, currency, validity_kind,
  journeys, duration_minutes, status, journeys_used, activated_at, expires_at, purchased_at`;

export interface PurchaseKeyRow {
  request_hash: string;
  response_body: unknown;
}

/** Step (1) of design §4: the key is looked up before any business rule (ADR-0009, AC-14). */
export async function findPurchaseByKey(pool: pg.Pool, passengerId: string, key: string): Promise<PurchaseKeyRow | undefined> {
  const result = await pool.query<PurchaseKeyRow>(
    'SELECT request_hash, response_body FROM ticket_purchases WHERE passenger_id = $1 AND idempotency_key = $2',
    [passengerId, key],
  );
  return result.rows[0];
}

/** Step (2): the type on sale, share-locked so its conditions cannot change before the commit. */
export async function lockTicketTypeOnSale(tx: Tx, ticketTypeId: string): Promise<TicketTypeRow | undefined> {
  const result = await tx.query<TicketTypeRow>(
    `SELECT id, code, name, description, price_cents, currency, validity_kind, journeys, duration_minutes, version
       FROM ticket_types
      WHERE id = $1 AND on_sale
        FOR SHARE`,
    [ticketTypeId],
  );
  return result.rows[0];
}

/**
 * Records the purchase (REQ-TP-10, FD-06). False when the (passenger, key) pair already exists: a
 * concurrent request committed first, and this one waited for it (REQ-TP-06).
 */
export async function insertPurchase(
  tx: Tx,
  purchase: { id: string; passengerId: string; key: string; requestHash: string; type: TicketTypeRow },
): Promise<boolean> {
  const result = await tx.query(
    `INSERT INTO ticket_purchases
       (id, passenger_id, idempotency_key, request_hash, ticket_type_id, ticket_type_version,
        amount_cents, currency, payment_method, payment_status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'simulated', 'approved')
     ON CONFLICT (passenger_id, idempotency_key) DO NOTHING`,
    [purchase.id, purchase.passengerId, purchase.key, purchase.requestHash, purchase.type.id, purchase.type.version,
      purchase.type.price_cents, purchase.type.currency],
  );
  return result.rowCount === 1;
}

/** Issues the ticket with a copy of the type's conditions (REQ-TP-03); it starts `issued` (FD-02). */
export async function insertTicket(
  tx: Tx,
  ticket: { id: string; passengerId: string; purchaseId: string; type: TicketTypeRow; purchasedAt: Date },
): Promise<TicketRow> {
  const { type } = ticket;
  const result = await tx.query<TicketRow>(
    `INSERT INTO tickets
       (id, passenger_id, purchase_id, ticket_type_id, ticket_type_version, name, price_paid_cents, currency,
        validity_kind, journeys, duration_minutes, purchased_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
     RETURNING ${TICKET_COLUMNS}`,
    [ticket.id, ticket.passengerId, ticket.purchaseId, type.id, type.version, type.name, type.price_cents, type.currency,
      type.validity_kind, type.journeys, type.duration_minutes, ticket.purchasedAt],
  );
  return result.rows[0]!;
}

/** The original response, for replays (FD-07, DD-03); written in the purchase's transaction. */
export async function setPurchaseResponse(tx: Tx, purchaseId: string, body: unknown): Promise<void> {
  await tx.query('UPDATE ticket_purchases SET response_body = $2, updated_at = now() WHERE id = $1', [purchaseId, JSON.stringify(body)]);
}

// FD-09: `expired` is computed with the core-api clock ($2) and never written.
const WALLET_COLUMNS = TICKET_COLUMNS.replace(
  'status,',
  `CASE WHEN status = 'active' AND expires_at <= $2 THEN 'expired' ELSE status END AS status,`,
);

/** One wallet page, newest first, after the (purchased_at, id) cursor when given (design §3). */
export async function listPassengerTickets(
  pool: pg.Pool,
  passengerId: string,
  now: Date,
  page: { limit: number; after?: { purchasedAt: Date; id: string } },
): Promise<TicketRow[]> {
  const result = await pool.query<TicketRow>(
    `SELECT ${WALLET_COLUMNS}
       FROM tickets
      WHERE passenger_id = $1
        AND ($3::timestamptz IS NULL OR (purchased_at, id) < ($3::timestamptz, $4::uuid))
      ORDER BY purchased_at DESC, id DESC
      LIMIT $5`,
    [passengerId, now, page.after?.purchasedAt ?? null, page.after?.id ?? null, page.limit],
  );
  return result.rows;
}

/** The passenger's own ticket only: another account's ticket reads as missing (DD-02). */
export async function findPassengerTicket(pool: pg.Pool, passengerId: string, ticketId: string, now: Date): Promise<TicketRow | undefined> {
  const result = await pool.query<TicketRow>(
    `SELECT ${WALLET_COLUMNS} FROM tickets WHERE passenger_id = $1 AND id = $3`,
    [passengerId, now, ticketId],
  );
  return result.rows[0];
}
