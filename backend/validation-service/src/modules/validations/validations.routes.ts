import { createRouter, requireRole, unauthenticated } from '@metro/shared/auth';
import { sendProblem } from '@metro/shared/problem';
import type { Request, Response } from 'express';
import { isConnectionError } from '../../infra/db.js';
import { validateViaCore, type ValidationDependencies } from './validations.service.js';
import { idempotencyKeySchema, publicValidationRequestSchema } from './validations.schemas.js';

const PROBLEMS = 'https://metroisjustabus.example/problems';

function problem(request: Request, response: Response, status: number, code: string, title: string, detail: string) {
  sendProblem(request, response, { type: `${PROBLEMS}/${code}`, status, title, detail });
}

function unavailable(request: Request, response: Response) {
  response.set('Retry-After', '5');
  problem(request, response, 503, 'service-unavailable', 'Service unavailable',
    'The validation service is temporarily unavailable. Try again later.');
}

export function validationsRouter(deps: ValidationDependencies) {
  const router = createRouter();
  router.post('/v1/validations', requireRole('staff'), async (request, response) => {
    const key = idempotencyKeySchema.safeParse(request.get('idempotency-key'));
    const body = publicValidationRequestSchema.safeParse(request.body);
    if (!key.success || !body.success) {
      return problem(request, response, 400, 'invalid-request', 'Invalid request',
        'The Idempotency-Key header or request body is invalid.');
    }
    const staffAccountId = request.auth?.accountId;
    if (!staffAccountId) return unauthenticated(request, response);

    try {
      const traceId = String(response.locals.traceId);
      const decision = await validateViaCore(deps, key.data, traceId, body.data, staffAccountId);
      if (decision.status === 200) {
        if (decision.replayed) response.set('Idempotency-Replayed', 'true');
        return response.status(200).json(decision.body);
      }
      if (decision.status === 401) return unauthenticated(request, response);
      if (decision.status === 404) {
        return problem(request, response, 404, 'trip-not-found', 'Trip not found',
          'The requested concrete trip does not exist.');
      }
      if (decision.status === 409) {
        return problem(request, response, 409, 'idempotency-key-reused', 'Idempotency key reused',
          'This Idempotency-Key was already used with a different request.');
      }
      if (decision.status === 503) return unavailable(request, response);
      return problem(request, response, 500, 'internal-error', 'Internal error',
        'The request could not be processed.');
    } catch (error) {
      if (isConnectionError(error)) return unavailable(request, response);
      return problem(request, response, 500, 'internal-error', 'Internal error',
        'The request could not be processed.');
    }
  });
  return router;
}
