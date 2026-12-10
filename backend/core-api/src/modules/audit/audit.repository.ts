import type { Tx } from '../../infra/db.js';

export interface AuditRow {
  id: string;
  actorId: string;
  action: string;
  entity: string;
  entityId: string;
  after: unknown;
}

/** Insert only: the table has no update or delete path (FD-10). `at` comes from the database (DD-07). */
export async function insertAuditRow(tx: Tx, row: AuditRow): Promise<{ id: string; at: Date }> {
  const result = await tx.query<{ id: string; at: Date }>(
    `INSERT INTO audit_log (id, actor_id, action, entity, entity_id, after)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id, at`,
    // Serialised here because pg would send a JS array as a PostgreSQL array, not as JSON.
    [row.id, row.actorId, row.action, row.entity, row.entityId, JSON.stringify(row.after)],
  );
  return result.rows[0]!;
}
