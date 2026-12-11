import type pg from 'pg';
import { callCore } from '../../infra/core-client.js';
import { beginAttempt, finishAttempt } from './validations.repository.js';
import { requestHash, type PublicValidationInput } from './validations.schemas.js';

export interface ValidationDecision {
  status: number;
  body: unknown;
  replayed: boolean;
}

export interface ValidationDependencies {
  pool: pg.Pool;
  coreApiUrl: string;
  coreTimeoutMs: number;
  serviceToken: string;
}

export async function validateViaCore(deps: ValidationDependencies, key: string, traceId: string,
  input: PublicValidationInput, staffAccountId: string): Promise<ValidationDecision> {
  const hash = requestHash(input, staffAccountId);
  const attempt = await beginAttempt(deps.pool, key, hash, traceId, input, staffAccountId);
  if (attempt.request_hash !== hash) {
    return { status: 409, body: null, replayed: false };
  }

  let status: number;
  let body: unknown;
  let replayed = false;
  let state: string;
  try {
    const reply = await callCore(deps.coreApiUrl, deps.serviceToken, deps.coreTimeoutMs, key, traceId,
      { ...input, staffAccountId });
    status = reply.status;
    body = reply.body;
    replayed = reply.replayed;
    state = status === 200 ? 'completed' : status === 500 ? 'core_error'
      : status === 503 ? 'core_unavailable' : 'rejected_request';
  } catch (error) {
    status = 503;
    body = null;
    state = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')
      ? 'core_timeout' : 'core_unavailable';
  }

  await finishAttempt(deps.pool, key, state, status, body);
  if (status === 200) {
    const result = body as { validationId?: unknown; outcome?: unknown; reason?: unknown } | null;
    console.log(JSON.stringify({
      timestamp: new Date().toISOString(), level: 'info', service: 'validation-service',
      traceId, msg: replayed ? 'Ticket validation replayed' : 'Ticket validation completed',
      operationId: key, validationId: result?.validationId ?? null,
      ticketId: input.ticketId, outcome: result?.outcome ?? null, reason: result?.reason ?? null,
      replayed,
    }));
  }
  return { status, body, replayed };
}
