/**
 * PostgreSQL access for the core-api (TASK-TP-03; design DD-04/DD-06 and §6).
 * Only repositories use the pool or a transaction client (principle 2).
 */
import pg from 'pg';

/** Client of an open transaction, passed to repositories and to `consumeForValidation`. */
export type Tx = pg.PoolClient;

/** Design §6: a failed connection must end the request quickly (TASK-TP-11: < 5 s). */
export const CONNECTION_TIMEOUT_MS = 2_000;
/** No statement runs without a timeout (principle 10). Server side and client side. */
export const STATEMENT_TIMEOUT_MS = 5_000;

export function createPool(options: { connectionString: string }): pg.Pool {
  return new pg.Pool({
    connectionString: options.connectionString,
    connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
    statement_timeout: STATEMENT_TIMEOUT_MS,
    query_timeout: STATEMENT_TIMEOUT_MS,
  });
}

/**
 * Runs `work` inside BEGIN/COMMIT on one client. Any error rolls the transaction back and is
 * rethrown unchanged. `work` must not COMMIT or ROLLBACK itself.
 */
export async function withTransaction<T>(pool: pg.Pool, work: (tx: Tx) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let broken: Error | undefined;

  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      // The connection is unusable: destroy it instead of returning it to the pool.
      broken = rollbackError instanceof Error ? rollbackError : new Error(String(rollbackError));
    }
    throw error;
  } finally {
    client.release(broken);
  }
}

const NETWORK_ERROR_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'EAI_AGAIN',
  'EPIPE',
]);

/** SQLSTATE 57P01 admin_shutdown, 57P02 crash_shutdown, 57P03 cannot_connect_now. */
const SHUTDOWN_SQLSTATES = new Set(['57P01', '57P02', '57P03']);

/** Messages pg uses for connection timeouts and dropped connections (they carry no code). */
const CONNECTION_MESSAGES = [
  /timeout exceeded when trying to connect/i,
  /connection terminated/i,
];

/**
 * True when the database could not be reached or the connection was lost, which maps to
 * `503` + `Retry-After` (design §6, REQ-TP-09). Constraint violations and other SQL errors
 * are not connection errors.
 */
export function isConnectionError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;

  const code = (error as { code?: unknown }).code;
  if (typeof code === 'string') {
    if (NETWORK_ERROR_CODES.has(code) || SHUTDOWN_SQLSTATES.has(code)) return true;
    if (/^08[0-9A-Z]{3}$/.test(code)) return true; // SQLSTATE class 08: connection exception
  }

  return CONNECTION_MESSAGES.some((pattern) => pattern.test(error.message));
}
