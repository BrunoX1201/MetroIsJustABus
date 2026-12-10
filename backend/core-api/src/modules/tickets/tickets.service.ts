import type pg from 'pg';
import { listTicketTypesOnSale, type TicketTypeRow } from './tickets.repository.js';

/** TicketType of the OpenAPI contract (`backend/contracts/openapi/core-api.yaml`). */
export interface TicketType {
  id: string;
  code: string;
  name: string;
  description: string;
  priceCents: number;
  currency: string;
  validity: { kind: 'journeys'; journeys: number } | { kind: 'duration'; durationMinutes: number };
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
    // The CHECK of design §2 guarantees the column of the other kind is null.
    validity:
      row.validity_kind === 'journeys'
        ? { kind: 'journeys', journeys: row.journeys! }
        : { kind: 'duration', durationMinutes: row.duration_minutes! },
    version: row.version,
  };
}

export async function listTicketTypes(pool: pg.Pool): Promise<TicketType[]> {
  return (await listTicketTypesOnSale(pool)).map(toTicketType);
}
