import express from 'express';
import type pg from 'pg';
import { createRouter, publicRoute } from '@metro/shared/auth';
import { problemHandler } from './http/problem.js';
import { inboxRouter } from './modules/notifications/inbox.js';
import { preferencesRouter } from './modules/preferences/preferences.js';
import { subscriptionsRouter } from './modules/subscriptions/subscriptions.js';

function healthRouter(): express.Router {
  const router = createRouter();
  router.get('/health', publicRoute(), (_request, response) => {
    response.json({ status: 'ok', service: 'notification-service' });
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

/** Health only: used by the platform tests and kept for compatibility. */
export const app = express();

app.disable('x-powered-by');
app.use(healthRouter());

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

  const service = express();
  service.disable('x-powered-by');
  service.use(healthRouter());
  service.use(workerHealthRouter(dependencies.workers));
  service.use(subscriptionsRouter({ pool }));
  service.use(preferencesRouter({ pool }));
  service.use(inboxRouter({ pool }));
  service.use(problemHandler);
  return service;
}
