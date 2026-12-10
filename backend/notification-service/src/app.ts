import express from 'express';
import type pg from 'pg';
import { createAuth } from '@metro/shared/auth';
import { problemHandler } from './http/problem.js';
import { inboxRouter } from './modules/notifications/inbox.js';
import { preferencesRouter } from './modules/preferences/preferences.js';
import { subscriptionsRouter } from './modules/subscriptions/subscriptions.js';

/** Health only: used by the platform tests and kept for compatibility. */
export const app = express();

app.disable('x-powered-by');
app.get('/health', (_request, response) => {
  response.json({ status: 'ok', service: 'notification-service' });
});

export interface AppDependencies {
  /** PostgreSQL pool of metro_notifications (or of the test schema). */
  pool: pg.Pool;
  /** AUTH_JWT_SECRET (backend/contracts/auth-token.md). */
  authJwtSecret: string;
}

/**
 * Builds the notification-service with its dependencies (index.ts and the acceptance tests).
 * Every route except `/health` requires a `passenger` token (FD-01, REQ-NOT-04).
 */
export function createApp(dependencies: AppDependencies): express.Express {
  const auth = createAuth({ secret: dependencies.authJwtSecret });
  const requirePassenger = auth.requireRole('passenger');
  const { pool } = dependencies;

  const service = express();
  service.disable('x-powered-by');
  service.get('/health', auth.publicRoute(), (_request, response) => {
    response.json({ status: 'ok', service: 'notification-service' });
  });
  service.use(subscriptionsRouter({ pool, requirePassenger }));
  service.use(preferencesRouter({ pool, requirePassenger }));
  service.use(inboxRouter({ pool, requirePassenger }));
  service.use(problemHandler);
  return service;
}
