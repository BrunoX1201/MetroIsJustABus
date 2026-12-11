// Routes of `disruptions` (design §4; core-api.yaml, TASK-DIS-02), mounted under `/v1`; the proxy adds `/api`.
import { createRouter, optionalAuth, requireRole, unauthenticated } from '@metro/shared/auth';
import { sendProblem } from '@metro/shared/problem';
import express, { type Request, type Response } from 'express';
import type { ZodError } from 'zod';
import { DomainError } from '../../domain-error.js';
import { isConnectionError } from '../../infra/db.js';
import {
  createDisruptionSchema,
  endDisruptionSchema,
  idempotencyKeySchema,
  listQuerySchema,
  updateDisruptionSchema,
  uuidSchema,
} from './disruptions.schemas.js';
import {
  endDisruption,
  getDisruption,
  listDisruptionsPage,
  registerDisruption,
  updateDisruption,
  type DisruptionsDeps,
  type WriteResult,
} from './disruptions.service.js';

const PROBLEMS = 'https://metroisjustabus.example/problems';

/** Status and title of each problem type of design §4.2. */
const PROBLEM_TYPES: Record<string, [number, string]> = {
  'validation-error': [400, 'Invalid request'],
  'disruption-not-found': [404, 'Disruption not found'],
  'idempotency-key-reused': [409, 'Idempotency key reused'],
  'disruption-version-conflict': [409, 'Disruption version conflict'],
  'disruption-ended': [409, 'Disruption ended'],
  'disruption-target-not-found': [422, 'Disruption target not found'],
  'disruption-invalid-target': [422, 'Invalid disruption target'],
  'disruption-invalid-interval': [422, 'Invalid disruption interval'],
};

function problem(request: Request, response: Response, code: string, detail: string): void {
  const [status, title] = PROBLEM_TYPES[code]!;
  sendProblem(request, response, { type: `${PROBLEMS}/${code}`, title, status, detail });
}

// The first issue's message names the rule, never the value sent.
const invalid = (request: Request, response: Response, error: ZodError) =>
  problem(request, response, 'validation-error', error.issues[0]?.message ?? 'The request is not valid.');

/** Maps domain errors; database down → 503 + Retry-After (design §7); anything else goes on to Express. */
function fail(request: Request, response: Response, error: unknown): void {
  if (error instanceof DomainError) {
    if (error.code === 'unauthenticated') return unauthenticated(request, response); // actor without account (FD-12 of accounts)
    if (PROBLEM_TYPES[error.code]) return problem(request, response, error.code, error.message);
  }
  if (!isConnectionError(error)) throw error;
  response.set('Retry-After', '5');
  sendProblem(request, response, {
    type: `${PROBLEMS}/service-unavailable`,
    title: 'Service unavailable',
    status: 503,
    detail: 'The service is temporarily unavailable. Try again later.',
  });
}

function send(response: Response, result: WriteResult): void {
  if (result.replayed) response.set('Idempotency-Replayed', 'true');
  response.status(result.status).json(result.body);
}

/** Validated key, or undefined after answering 400 (AC-04). */
function keyOf(request: Request, response: Response): string | undefined {
  const key = idempotencyKeySchema.safeParse(request.get('idempotency-key'));
  if (key.success) return key.data;
  problem(request, response, 'validation-error', 'The Idempotency-Key header is missing or invalid.');
  return undefined;
}

/** A path id that is not a UUID cannot exist: 404, like an unknown one (design §4.2). */
function idOf(request: Request, response: Response): string | undefined {
  const id = uuidSchema.safeParse(request.params.disruptionId);
  if (id.success) return id.data;
  problem(request, response, 'disruption-not-found', 'Disruption not found.');
  return undefined;
}

export function disruptionsRouter(deps: DisruptionsDeps) {
  const router = createRouter();

  router.post('/v1/disruptions', requireRole('staff'), express.json(), async (request, response) => {
    const key = keyOf(request, response);
    if (key === undefined) return;
    const input = createDisruptionSchema.safeParse(request.body);
    if (!input.success) return invalid(request, response, input.error);
    try {
      // The author comes from the token, never from the body (principle 15).
      send(response, await registerDisruption(deps, request.auth!.accountId, key, input.data));
    } catch (error) {
      fail(request, response, error);
    }
  });

  router.get('/v1/disruptions', optionalAuth(), async (request, response) => {
    const query = listQuerySchema.safeParse(request.query);
    if (!query.success) return invalid(request, response, query.error);
    try {
      response.json(await listDisruptionsPage(deps, query.data, request.auth?.role === 'staff'));
    } catch (error) {
      fail(request, response, error);
    }
  });

  router.get('/v1/disruptions/:disruptionId', optionalAuth(), async (request, response) => {
    const id = idOf(request, response);
    if (id === undefined) return;
    try {
      response.json(await getDisruption(deps, id));
    } catch (error) {
      fail(request, response, error);
    }
  });

  router.patch('/v1/disruptions/:disruptionId', requireRole('staff'), express.json(), async (request, response) => {
    const id = idOf(request, response);
    if (id === undefined) return;
    const key = keyOf(request, response);
    if (key === undefined) return;
    const input = updateDisruptionSchema.safeParse(request.body);
    if (!input.success) return invalid(request, response, input.error);
    try {
      send(response, await updateDisruption(deps, request.auth!.accountId, key, id, input.data));
    } catch (error) {
      fail(request, response, error);
    }
  });

  router.post('/v1/disruptions/:disruptionId/end', requireRole('staff'), express.json(), async (request, response) => {
    const id = idOf(request, response);
    if (id === undefined) return;
    const key = keyOf(request, response);
    if (key === undefined) return;
    const input = endDisruptionSchema.safeParse(request.body);
    if (!input.success) return invalid(request, response, input.error);
    try {
      send(response, await endDisruption(deps, request.auth!.accountId, key, id, input.data));
    } catch (error) {
      fail(request, response, error);
    }
  });

  return router;
}
