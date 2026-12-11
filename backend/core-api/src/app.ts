import express, { type NextFunction, type Request, type Response } from 'express';
import { createRouter, publicRoute } from '@metro/shared/auth';
import { sendProblem } from '@metro/shared/problem';
import { createLogger, requestTrace } from '@metro/shared/observability';
import { createHttpMetrics } from '@metro/shared/metrics';
import type pg from 'pg';
import { isConnectionError } from './infra/db.js';
import { accountsRouter, sendInvalidBody } from './modules/accounts/accounts.routes.js';
import { disruptionsRouter } from './modules/disruptions/disruptions.routes.js';
import { networkNotAvailable, type NetworkReader } from './modules/disruptions/network.js';
import { networkRouter } from './modules/network/network-catalog.routes.js';
import { occupancyRouter } from './modules/occupancy/occupancy.routes.js';
import { ticketsRouter } from './modules/tickets/tickets.routes.js';
import { validationsRouter } from './modules/validations/validations.routes.js';
import type { ConsumeForValidationFn } from './modules/validations/validations.service.js';

function baseApp(pool?: pg.Pool): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(requestTrace('core-api'));
  const metrics = createHttpMetrics('core-api');
  app.use(metrics.middleware);
  const router = createRouter();
  router.get('/health', publicRoute(), (_request, response) => {
    response.json({ status: 'ok', service: 'core-api' });
  });
  router.get('/metrics', publicRoute(), metrics.handler);
  router.get('/ready', publicRoute(), async (_request, response) => {
    if (pool) {
      try {
        await pool.query('SELECT 1');
      } catch {
        response.status(503).json({ status: 'not_ready', service: 'core-api', dependencies: ['postgres'] });
        return;
      }
    }
    response.json({ status: 'ready', service: 'core-api' });
  });
  app.use(router);
  return app;
}

/** `/worker-health` (ADR-0014): 200 only when the background workers are ready; undefined = WORKERS=off. */
function workerHealthRouter(workers: { isReady(): boolean } | undefined): express.Router {
  const router = createRouter();
  router.get('/worker-health', publicRoute(), (_request, response) => {
    if (!workers) response.status(503).json({ status: 'workers_off' });
    else if (!workers.isReady()) response.status(503).json({ status: 'not_ready' });
    else response.json({ status: 'ok' });
  });
  return router;
}

const logger = createLogger('core-api');

/** The database-free application is used by observability tests. */
export const app = baseApp();

export interface AppDependencies {
  /** PostgreSQL pool of metro_core (or of the test schema). */
  pool: pg.Pool;
  /** Network model read by `disruptions` (design §4.3). Default: none yet (R-21). */
  network?: NetworkReader;
  /** Clock of the service (disruptions DD-04). Default: the system clock. */
  now?: () => Date;
  /** The outbox relay where WORKERS=on (disruptions DD-15); undefined with WORKERS=off. */
  workers?: { isReady(): boolean };
  /** Standard trip capacity for the occupancy level (occupancy-usage FD-01). Default: 50. */
  defaultTripCapacity?: number;
  /** Optional override of ticket consumption for validation tests (ticket-validation DD-09). */
  consumeForValidation?: ConsumeForValidationFn;
}

/**
 * Replaces Express's handler, which logs the stack outside NODE_ENV=test, and body-parser's messages,
 * which quote the body (design §7, R-02). Logs only the error type or code, never the message.
 */
function writeRequestError(
  error: unknown,
  request: Request,
  response: Response,
  next: NextFunction,
  networkProblems?: string,
): void {
  if (response.headersSent) return next(error);
  const { type, code } = error as { type?: unknown; code?: unknown };
  if (typeof type === 'string' && type.startsWith('entity.')) {
    logger.warn('Invalid request body', { code: type });
    return sendInvalidBody(request, response); // AC-03, AC-20
  }
  const networkDatabaseTimeout = networkProblems && error instanceof Error && (
    (code === '57014' && error.message === 'canceling statement due to statement timeout')
    || error.message === 'Query read timeout'
  );
  if (isConnectionError(error) || networkDatabaseTimeout) {
    response.set('Retry-After', '5'); // REQ-ACC-11
    return sendProblem(request, response, {
      type: networkProblems ? `${networkProblems}/service-unavailable` : 'about:blank',
      title: 'Service Unavailable',
      status: 503,
      detail: 'The service is temporarily unavailable. Try again later.',
    });
  }
  logger.error('Unexpected request error', { code: typeof code === 'string' ? code : error instanceof Error ? error.name : 'unknown' });
  sendProblem(request, response, {
    type: networkProblems ? `${networkProblems}/internal-error` : 'about:blank',
    title: 'Internal Server Error',
    status: 500,
    detail: 'The request could not be processed.',
  });
}

function handleError(error: unknown, request: Request, response: Response, next: NextFunction): void {
  writeRequestError(error, request, response, next);
}

function handleNetworkError(error: unknown, request: Request, response: Response, next: NextFunction): void {
  writeRequestError(error, request, response, next, 'https://metroisjustabus.example/problems');
}

/** Builds the core-api with its dependencies (used by index.ts and by the acceptance tests). */
export function createApp(dependencies: AppDependencies): express.Express {
  const app = baseApp(dependencies.pool);
  const now = dependencies.now ?? (() => new Date());
  app.use(workerHealthRouter(dependencies.workers));
  app.use(accountsRouter(dependencies.pool));
  app.use(ticketsRouter(dependencies.pool));
  app.use(networkRouter(dependencies.pool, now, handleNetworkError));
  app.use(occupancyRouter(dependencies.pool, dependencies.defaultTripCapacity ?? 50, now));
  app.use(
    disruptionsRouter({
      pool: dependencies.pool,
      network: dependencies.network ?? networkNotAvailable,
      now,
    }),
  );
  app.use(
    validationsRouter({
      pool: dependencies.pool,
      now,
      consumeForValidation: dependencies.consumeForValidation,
    }),
  );
  app.use(handleError);
  return app;
}
