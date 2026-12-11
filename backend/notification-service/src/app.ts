import express from 'express';
import type pg from 'pg';
import { createRouter, publicRoute } from '@metro/shared/auth';
import { requestTrace } from '@metro/shared/observability';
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

/** Health only: used by the platform tests and kept for compatibility. */
export const app = express();

app.disable('x-powered-by');
app.use(requestTrace('notification-service'));
app.use(healthRouter());

export interface AppDependencies {
  /** PostgreSQL pool of metro_notifications (or of the test schema). */
  pool: pg.Pool;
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
  service.use(requestTrace('notification-service'));
  service.use(healthRouter());
  service.use(subscriptionsRouter({ pool }));
  service.use(preferencesRouter({ pool }));
  service.use(inboxRouter({ pool }));
  service.use(problemHandler);
  return service;
}
