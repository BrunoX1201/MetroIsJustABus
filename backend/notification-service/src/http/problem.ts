/**
 * Problem Details (RFC 9457) for the notification-service, with the types of
 * `backend/contracts/openapi/notification-service.yaml`.
 */
import type { ErrorRequestHandler, Request, Response } from 'express';
import { isConnectionError } from '../infra/db.js';

const PROBLEMS = 'https://metroisjustabus.example/problems';

/** Seconds the client should wait when the database is unavailable. */
export const RETRY_AFTER_SECONDS = 5;

export class HttpProblem extends Error {
  constructor(
    readonly status: number,
    readonly type: string,
    readonly title: string,
    readonly detail: string,
  ) {
    super(detail);
  }
}

export const badRequest = (detail: string) => new HttpProblem(400, 'about:blank', 'Bad Request', detail);
export const notFound = (detail: string) => new HttpProblem(404, 'about:blank', 'Not Found', detail);
export const idempotencyKeyReused = () =>
  new HttpProblem(
    409,
    `${PROBLEMS}/idempotency-key-reused`,
    'Idempotency key reused',
    'This Idempotency-Key was already used with a different request body.',
  );
export const alreadySubscribed = () =>
  new HttpProblem(
    409,
    `${PROBLEMS}/already-subscribed`,
    'Already subscribed',
    'There is already an active subscription to this target.',
  );

export function sendProblem(request: Request, response: Response, problem: HttpProblem): void {
  response
    .status(problem.status)
    .type('application/problem+json')
    .send(
      JSON.stringify({
        type: problem.type,
        title: problem.title,
        status: problem.status,
        detail: problem.detail,
        instance: request.originalUrl,
      }),
    );
}

/** Last middleware: known problems as they are, database outages as `503`, anything else `500`. */
export const problemHandler: ErrorRequestHandler = (error, request, response, next) => {
  if (response.headersSent) return next(error);

  if (error instanceof HttpProblem) return sendProblem(request, response, error);

  // Malformed JSON body (express.json).
  if ((error as { type?: unknown }).type === 'entity.parse.failed') {
    return sendProblem(request, response, badRequest('The request body is not valid JSON.'));
  }

  if (isConnectionError(error)) {
    response.setHeader('Retry-After', String(RETRY_AFTER_SECONDS));
    return sendProblem(
      request,
      response,
      new HttpProblem(503, 'about:blank', 'Service Unavailable', 'The service is temporarily unavailable. Try again later.'),
    );
  }

  console.error(
    JSON.stringify({
      level: 'error',
      time: new Date().toISOString(),
      message: 'unhandled request error',
      path: request.path,
      error: error instanceof Error ? error.message : String(error),
    }),
  );
  return sendProblem(
    request,
    response,
    new HttpProblem(500, 'about:blank', 'Internal Server Error', 'An unexpected error occurred.'),
  );
};
