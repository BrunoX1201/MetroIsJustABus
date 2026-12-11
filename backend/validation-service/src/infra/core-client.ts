import type { PublicValidationInput } from '../modules/validations/validations.schemas.js';

export interface CoreReply {
  status: number;
  body: unknown;
  replayed: boolean;
}

/** A single bounded HTTP attempt; the caller owns retries with the same idempotency key. */
export async function callCore(
  url: string, token: string, timeoutMs: number, key: string, traceId: string,
  input: PublicValidationInput & { staffAccountId: string },
): Promise<CoreReply> {
  const response = await fetch(`${url}/v1/internal/validations`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
      'idempotency-key': key,
      'x-trace-id': traceId,
    },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(timeoutMs),
  });
  let body: unknown;
  try { body = await response.json(); } catch { body = null; }
  return { status: response.status, body, replayed: response.headers.get('idempotency-replayed') === 'true' };
}
