import { v7 as uuidv7 } from 'uuid';
import { DomainError } from '../../domain-error.js';
import type { Tx } from '../../infra/db.js';
import { insertAuditRow } from './audit.repository.js';

export interface AuditEntry {
  actorId: string;
  action: string;
  entity: string;
  entityId: string;
  after: unknown;
}

const FOREIGN_KEY_VIOLATION = '23503';

/**
 * Audit of staff operations (REQ-ACC-08, FD-10). Writes in the caller's transaction, so the entry
 * stays only if the operation commits. An actor without an account fails with `unauthenticated`
 * (FD-12); the caller's HTTP layer maps it to 401. Any other error propagates unchanged.
 */
export const audit = {
  async record(tx: Tx, entry: AuditEntry): Promise<{ id: string; at: Date }> {
    try {
      return await insertAuditRow(tx, { id: uuidv7(), ...entry });
    } catch (error) {
      const { code, constraint } = error as { code?: string; constraint?: string };
      if (code === FOREIGN_KEY_VIOLATION && constraint === 'audit_log_actor_id_fkey') {
        throw new DomainError('unauthenticated', 'The actor has no account.');
      }
      throw error;
    }
  },
};
