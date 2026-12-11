import express from 'express';
import type pg from 'pg';
import { createRouter, publicRoute } from '@metro/shared/auth';
import { requestTrace } from '@metro/shared/observability';
import { createHttpMetrics } from '@metro/shared/metrics';
import { problemHandler } from './http/problem.js';
import { inboxRouter } from './modules/notifications/inbox.js';
import { preferencesRouter } from './modules/preferences/preferences.js';
import { subscriptionsRouter } from './modules/subscriptions/subscriptions.js';

function monitoringRouter(pool: pg.Pool | undefined, metrics: ReturnType<typeof createHttpMetrics>): express.Router {
  const router = createRouter();
  router.get('/health', publicRoute(), (_request, response) => {
    response.json({ status: 'ok', service: 'notification-service' });
  });
  router.get('/metrics', publicRoute(), metrics.handler);
  router.get('/ready', publicRoute(), async (_request, response) => {
    if (pool) {
      try {
        await pool.query('SELECT 1');
      } catch {
        response.status(503).json({ status: 'not_ready', service: 'notification-service', dependencies: ['postgres'] });
        return;
      }
    }
    response.json({ status: 'ready', service: 'notification-service' });
  });
  return router;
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

function baseApp(pool?: pg.Pool): express.Express {
  const service = express();
  service.disable('x-powered-by');
  service.use(requestTrace('notification-service'));
  const metrics = createHttpMetrics('notification-service');
  service.use(metrics.middleware);
  service.use(monitoringRouter(pool, metrics));
  return service;
}

/** Database-free application for observability tests. */
export const app = baseApp();

export interface AppDependencies {
  /** PostgreSQL pool of metro_notifications (or of the test schema). */
  pool: pg.Pool;
  /** The event consumer where WORKERS=on (DD-08); undefined with WORKERS=off. */
  workers?: { isReady(): boolean };
}

/**
 * Builds the notification-service with its dependencies (index.ts and the acceptance tests).
 * `configureAuth` and `configureProblem` must run first (index.ts). Every route except `/health`
 * requires a `passenger` token (FD-01, REQ-NOT-04); routes without a marker are refused.
 */
export function createApp(dependencies: AppDependencies): express.Express {
  const { pool } = dependencies;

  const service = baseApp(pool);
  service.use(workerHealthRouter(dependencies.workers));
  service.use(subscriptionsRouter({ pool }));
  service.use(preferencesRouter({ pool }));
  service.use(inboxRouter({ pool }));
  service.use(problemHandler);
  return service;
}
