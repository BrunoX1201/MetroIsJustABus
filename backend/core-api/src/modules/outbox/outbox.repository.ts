// Transactional outbox of the core-api (TASK-DIS-07, ADR-0005). Stub for the red tests of TASK-DIS-06.
import type { EventEnvelope } from '@metro/shared/events';
import type { Tx } from '../../infra/db.js';

export const outbox = {
  /** Writes the event in the caller's transaction; it is published only if that transaction commits. */
  async add(_tx: Tx, _event: EventEnvelope): Promise<void> {},
};
