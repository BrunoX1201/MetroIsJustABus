import type pg from 'pg';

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
