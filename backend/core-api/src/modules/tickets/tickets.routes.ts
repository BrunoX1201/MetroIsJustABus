import { createRouter, publicRoute, requireRole } from '@metro/shared/auth';
import { sendProblem } from '@metro/shared/problem';
import { createLogger } from '@metro/shared/observability';
import express, { type Request, type Response } from 'express';
import type pg from 'pg';
import { DomainError } from '../../domain-error.js';
import { isConnectionError } from '../../infra/db.js';
import { idempotencyKeySchema, purchaseRequestSchema, ticketIdSchema, walletQuerySchema } from './tickets.schemas.js';
import { getMyTicket, listMyTickets, listTicketTypes, purchaseTicket } from './tickets.service.js';

const PROBLEMS = 'https://metroisjustabus.example/problems';
const logger = createLogger('core-api');

function badRequest(request: Request, response: Response, detail: string): void {
  sendProblem(request, response, { type: 'about:blank', title: 'Bad Request', status: 400, detail });
}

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

  router.post('/v1/ticket-purchases', requireRole('passenger'), express.json(), async (request, response) => {
    const key = idempotencyKeySchema.safeParse(request.get('idempotency-key'));
    if (!key.success) return badRequest(request, response, 'The Idempotency-Key header is missing or invalid.');
    const input = purchaseRequestSchema.safeParse(request.body);
    if (!input.success) return badRequest(request, response, 'The request body is not valid.');

    try {
      // accountId comes from the token, never from the body (principle 15).
      const result = await purchaseTicket(pool, request.auth!.accountId, key.data, input.data);
      if (result.replayed) response.set('Idempotency-Replayed', 'true');
      // NFR-6 / AC-10: trace the business outcome, not the token, passenger or ticket data.
      logger.info('Ticket purchase completed', { code: result.replayed ? 'replayed' : 'issued' });
      response.status(201).json(result.body);
    } catch (error) {
      if (error instanceof DomainError && error.code === 'idempotency-key-reused') {
        return sendProblem(request, response, {
          type: `${PROBLEMS}/idempotency-key-reused`,
          title: 'Idempotency key reused',
          status: 409,
          detail: error.message,
        });
      }
      if (error instanceof DomainError && error.code === 'ticket-type-not-available') {
        return sendProblem(request, response, {
          type: `${PROBLEMS}/ticket-type-not-available`,
          title: 'Ticket type not available',
          status: 422,
          detail: error.message,
        });
      }
      unavailableOrThrow(request, response, error);
    }
  });

  router.get('/v1/me/tickets', requireRole('passenger'), async (request, response) => {
    const query = walletQuerySchema.safeParse(request.query);
    if (!query.success) return badRequest(request, response, 'The limit or the cursor is not valid.');
    try {
      response.json(await listMyTickets(pool, request.auth!.accountId, { limit: query.data.limit, after: query.data.cursor }));
    } catch (error) {
      unavailableOrThrow(request, response, error);
    }
  });

  router.get('/v1/me/tickets/:ticketId', requireRole('passenger'), async (request, response) => {
    const ticketId = ticketIdSchema.safeParse(request.params.ticketId);
    if (!ticketId.success) return badRequest(request, response, 'The ticket id is not valid.');
    try {
      response.json(await getMyTicket(pool, request.auth!.accountId, ticketId.data));
    } catch (error) {
      if (error instanceof DomainError && error.code === 'ticket-not-found') {
        return sendProblem(request, response, { type: 'about:blank', title: 'Not Found', status: 404, detail: error.message });
      }
      unavailableOrThrow(request, response, error);
    }
  });

  return router;
}
