import express, { type NextFunction, type Request, type Response } from 'express';
import type pg from 'pg';
import { createRouter, publicRoute } from '@metro/shared/auth';
import { createHttpMetrics } from '@metro/shared/metrics';
import { createLogger, requestTrace } from '@metro/shared/observability';
import { sendProblem } from '@metro/shared/problem';
import { isConnectionError } from './infra/db.js';
import { validationsRouter } from './modules/validations/validations.routes.js';

const PROBLEMS = 'https://metroisjustabus.example/problems';
const logger = createLogger('validation-service');

function baseApp(pool?: pg.Pool): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(requestTrace('validation-service'));
  const metrics = createHttpMetrics('validation-service');
  app.use(metrics.middleware);
  const router = createRouter();
  router.get('/health', publicRoute(), (_request, response) => {
    response.json({ status: 'ok', service: 'validation-service' });
  });
  router.get('/metrics', publicRoute(), metrics.handler);
  router.get('/ready', publicRoute(), async (_request, response) => {
    if (pool) {
      try {
        await pool.query('SELECT 1');
      } catch {
        response.status(503).json({ status: 'not_ready', service: 'validation-service', dependencies: ['postgres'] });
        return;
      }
    }
    response.json({ status: 'ready', service: 'validation-service' });
  });
  app.use(router);
  return app;
}

/** Database-free application used by platform and observability tests. */
export const app = baseApp();

export interface AppDependencies {
  /** PostgreSQL pool of metro_validation (or of the test schema). */
  pool: pg.Pool;
  coreApiUrl?: string;
  coreTimeoutMs?: number;
  serviceToken?: string;
}

/**
 * Central Problem Details error handler via @metro/shared/problem (ADR-0012).
 * Never exposes stack traces, SQL queries, table names or request payloads.
 */
function handleError(error: unknown, request: Request, response: Response, next: NextFunction): void {
  if (response.headersSent) return next(error);
  const { type, code } = error as { type?: unknown; code?: unknown };
  if (typeof type === 'string' && type.startsWith('entity.')) {
    logger.warn('Invalid request body', { code: type });
    sendProblem(request, response, {
      type: `${PROBLEMS}/invalid-request`,
      title: 'Invalid request',
      status: 400,
      detail: 'The request body must be valid JSON.',
    });
    return;
  }
  if (isConnectionError(error)) {
    response.set('Retry-After', '5');
    sendProblem(request, response, {
      type: `${PROBLEMS}/service-unavailable`,
      title: 'Service Unavailable',
      status: 503,
      detail: 'The validation service is temporarily unavailable. Try again later.',
    });
    return;
  }
  logger.error('Unexpected request error', {
    code: typeof code === 'string' ? code : error instanceof Error ? error.name : 'unknown',
  });
  sendProblem(request, response, {
    type: `${PROBLEMS}/internal-error`,
    title: 'Internal Server Error',
    status: 500,
    detail: 'The request could not be processed.',
  });
}

/**
 * Builds the validation-service with its dependencies (index.ts and integration tests).
 * `configureAuth` and `configureProblem({ publicPathPrefix: '/api/validation' })` must run first.
 * The validations router is mounted in TASK-VAL-07.
 */
export function createApp(dependencies: AppDependencies): express.Express {
  const app = baseApp(dependencies.pool);
  app.use(express.json());
  app.use(validationsRouter({
    pool: dependencies.pool,
    coreApiUrl: dependencies.coreApiUrl ?? process.env.CORE_API_URL ?? '',
    coreTimeoutMs: dependencies.coreTimeoutMs ?? Number(process.env.CORE_TIMEOUT_MS ?? 3000),
    serviceToken: dependencies.serviceToken ?? process.env.SERVICE_TOKEN ?? '',
  }));
  app.use(handleError);
  return app;
}
