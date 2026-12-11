/**
 * PostgreSQL access for the validation-service (TASK-VAL-03; design §2, §7).
 * Only repositories use the pool or a transaction client (principle 2).
 */
import pg from 'pg';

export type Tx = pg.PoolClient;

/** Failed connections end quickly so callers receive 503 within the NFR-2 budget (AC-21). */
export const CONNECTION_TIMEOUT_MS = 1_000;
/** No statement runs without a timeout (principle 10). The client timeout is slightly longer. */
export const STATEMENT_TIMEOUT_MS = 2_000;

export function createPool(options: { connectionString: string }): pg.Pool {
  const pool = new pg.Pool({
    connectionString: options.connectionString,
    connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
    statement_timeout: STATEMENT_TIMEOUT_MS,
    query_timeout: STATEMENT_TIMEOUT_MS + 1_000,
  });
  // An idle client that loses its connection must not crash the process.
  pool.on('error', () => undefined);
  return pool;
}

/**
 * Runs `work` inside BEGIN/COMMIT on one client. Any error rolls back and is rethrown unchanged.
 * `work` must not COMMIT or ROLLBACK itself.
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

/** SQLSTATE 57P01 admin_shutdown, 57P02 crash_shutdown, 57P03 cannot_connect_now, 53300 too_many_connections. */
const UNAVAILABLE_SQLSTATES = new Set(['57P01', '57P02', '57P03', '53300']);

const CONNECTION_MESSAGES = [
  /timeout exceeded when trying to connect/i,
  /connection terminated/i,
];

/**
 * True when metro_validation could not be reached or the connection was lost, which maps to
 * `503` + `Retry-After` (REQ-VAL-01, REQ-VAL-05, AC-21). Constraint violations and other SQL
 * errors are not connection errors.
 */
export function isConnectionError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;

  const code = (error as { code?: unknown }).code;
  if (typeof code === 'string') {
    if (NETWORK_ERROR_CODES.has(code) || UNAVAILABLE_SQLSTATES.has(code)) return true;
    if (/^08[0-9A-Z]{3}$/.test(code)) return true; // SQLSTATE class 08: connection exception
  }

  const cause = (error as { cause?: unknown }).cause;
  if (cause !== undefined && cause !== error && isConnectionError(cause)) return true;

  return CONNECTION_MESSAGES.some((pattern) => pattern.test(error.message));
}
