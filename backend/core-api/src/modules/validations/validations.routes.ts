// Internal authoritative validation route on `core-api` (TASK-VAL-05).
// Contract: `POST /v1/internal/validations` in `backend/contracts/openapi/core-api.yaml`.
import { createRouter, requireServiceToken, unauthenticated } from '@metro/shared/auth';
import { createLogger } from '@metro/shared/observability';
import { sendProblem } from '@metro/shared/problem';
import express, { type Request, type Response } from 'express';
import { DomainError } from '../../domain-error.js';
import { isConnectionError } from '../../infra/db.js';
import { idempotencyKeySchema, internalValidationRequestSchema } from './validations.schemas.js';
import { createValidationsService, type ValidationsServiceDeps } from './validations.service.js';

const PROBLEMS = 'https://metroisjustabus.example/problems';
const logger = createLogger('core-api');

function sendInvalidRequest(request: Request, response: Response, detail: string): void {
  sendProblem(request, response, {
    type: `${PROBLEMS}/invalid-request`,
    title: 'Invalid request',
    status: 400,
    detail,
  });
}

function handleValidationError(request: Request, response: Response, error: unknown): void {
  if (error instanceof DomainError) {
    if (error.code === 'unauthenticated') {
      unauthenticated(request, response);
      return;
    }
    if (error.code === 'trip-not-found') {
      sendProblem(request, response, {
        type: `${PROBLEMS}/trip-not-found`,
        title: 'Trip not found',
        status: 404,
        detail: error.message,
      });
      return;
    }
    if (error.code === 'idempotency-key-reused') {
      sendProblem(request, response, {
        type: `${PROBLEMS}/idempotency-key-reused`,
        title: 'Idempotency key reused',
        status: 409,
        detail: error.message,
      });
      return;
    }
  }

  if (isConnectionError(error)) {
    response.set('Retry-After', '5');
    sendProblem(request, response, {
      type: `${PROBLEMS}/service-unavailable`,
      title: 'Service unavailable',
      status: 503,
      detail: 'The service is temporarily unavailable. Try again later.',
    });
    return;
  }

  const code = (error as { code?: unknown } | null)?.code;
  logger.error('Unexpected validation error', {
    code: typeof code === 'string' ? code : error instanceof Error ? error.name : 'unknown',
  });
  sendProblem(request, response, {
    type: `${PROBLEMS}/internal-error`,
    title: 'Internal error',
    status: 500,
    detail: 'The request could not be processed.',
  });
}

export function validationsRouter(deps: ValidationsServiceDeps) {
  const router = createRouter();
  const service = createValidationsService(deps);

  router.post('/v1/internal/validations', requireServiceToken(), express.json(), async (request, response) => {
    const key = idempotencyKeySchema.safeParse(request.get('idempotency-key'));
    if (!key.success) {
      return sendInvalidRequest(request, response, 'The Idempotency-Key header is missing or invalid.');
    }
    const input = internalValidationRequestSchema.safeParse(request.body);
    if (!input.success) {
      return sendInvalidRequest(request, response, 'The request body is invalid.');
    }

    try {
      const result = await service.validateTicket(key.data, input.data);
      if (result.replayed) response.set('Idempotency-Replayed', 'true');
      response.status(200).json(result.body);
    } catch (error) {
      handleValidationError(request, response, error);
    }
  });

  return router;
}
