import express from 'express';
import type pg from 'pg';
import { createAuth } from '@metro/shared/auth';
import { problemHandler } from './http/problem.js';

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
 * STUB (TASK-NOT-05, red phase): the routes are mounted by TASK-NOT-06, NOT-07 and NOT-10.
 */
export function createApp(dependencies: AppDependencies): express.Express {
  const auth = createAuth({ secret: dependencies.authJwtSecret });
  void auth;
  const service = express();
  service.disable('x-powered-by');
  service.get('/health', (_request, response) => {
    response.json({ status: 'ok', service: 'notification-service' });
  });
  service.use(problemHandler);
  return service;
}
