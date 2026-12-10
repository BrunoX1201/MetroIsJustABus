import { createRouter, publicRoute, requireRole } from '@metro/shared/auth';
import { sendProblem } from '@metro/shared/problem';
import type { Request, Response } from 'express';
import type pg from 'pg';
import { isConnectionError } from '../../infra/db.js';
import { listTicketTypes } from './tickets.service.js';

/** Design §6: database unreachable → 503 + Retry-After: 5 (REQ-TP-09). Other errors go on to Express. */
function unavailableOrThrow(request: Request, response: Response, error: unknown): void {
  if (!isConnectionError(error)) throw error;
  response.set('Retry-After', '5');
  sendProblem(request, response, {
    type: 'about:blank',
    title: 'Service Unavailable',
    status: 503,
    detail: 'The service is temporarily unavailable. Try again later.',
  });
}

/** Routes of `ticket-purchase` (design §3), mounted under `/v1`; the proxy adds `/api`. */
export function ticketsRouter(pool: pg.Pool) {
  const router = createRouter();

  router.get('/v1/ticket-types', publicRoute(), async (request, response) => {
    try {
      response.json({ items: await listTicketTypes(pool) });
    } catch (error) {
      unavailableOrThrow(request, response, error);
    }
  });

  // shortcut: TASK-TP-06 only guards the route (AC-08, AC-15); TASK-TP-08 replaces the 501 with the purchase.
  router.post('/v1/ticket-purchases', requireRole('passenger'), (request, response) => {
    sendProblem(request, response, {
      type: 'about:blank',
      title: 'Not Implemented',
      status: 501,
      detail: 'Ticket purchase is not available yet.',
    });
  });

  return router;
}
