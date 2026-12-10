import express from 'express';
import { createRouter, publicRoute } from '@metro/shared/auth';
import type pg from 'pg';
import { ticketsRouter } from './modules/tickets/tickets.routes.js';

function baseApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');
  const router = createRouter();
  router.get('/health', publicRoute(), (_request, response) => {
    response.json({ status: 'ok', service: 'core-api' });
  });
  app.use(router);
  return app;
}

/** Only `/health`: for tests that need no database. */
export const app = baseApp();

export interface AppDependencies {
  /** PostgreSQL pool of metro_core (or of the test schema). */
  pool: pg.Pool;
}

/** Builds the core-api with its dependencies (used by index.ts and by the acceptance tests). */
export function createApp(dependencies: AppDependencies): express.Express {
  const app = baseApp();
  app.use(ticketsRouter(dependencies.pool));
  return app;
}
