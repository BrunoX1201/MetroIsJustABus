import type { Request, Response } from 'express';

/** Problem Details fields a service chooses (RFC 9457); `instance` and `traceId` are filled in here. */
export interface Problem {
  type: string;
  title: string;
  status: number;
  detail: string;
}

let publicPathPrefix = '';

/** Called once at startup with the prefix the proxy strips for this service (ADR-0012), e.g. '/api'. */
export function configureProblem(options: { publicPathPrefix: string }): void {
  publicPathPrefix = options.publicPathPrefix;
}

/** The only way a backend writes an error response (ADR-0012, DD-06). */
export function sendProblem(request: Request, response: Response, problem: Problem): void {
  const path = request.originalUrl.split('?')[0];
  // Internal routes never pass through the proxy, so they have no public prefix (auth-token.md §5).
  // Case-insensitive, as Express routes them.
  const instance = /^\/v1\/internal\//i.test(path) ? path : `${publicPathPrefix}${path}`;
  const traceId: unknown = response.locals.traceId; // set by observability (ADR-0011) when present
  response
    .status(problem.status)
    .type('application/problem+json')
    .json({ ...problem, instance, ...(typeof traceId === 'string' ? { traceId } : {}) });
}
