import express from 'express';
import { createRouter, publicRoute } from '@metro/shared/auth';
import type pg from 'pg';

export const app = express();

app.disable('x-powered-by');
const router = createRouter();
router.get('/health', publicRoute(), (_request, response) => {
  response.json({ status: 'ok', service: 'core-api' });
});
app.use(router);

export interface AppDependencies {
  /** PostgreSQL pool of metro_core (or of the test schema). */
  pool: pg.Pool;
}

/**
 * Builds the core-api with its dependencies (used by index.ts and by the acceptance tests).
 * STUB (TASK-TP-05, red phase): the ticket routes are mounted by TASK-TP-07 and TASK-TP-08.
 */
export function createApp(dependencies: AppDependencies): express.Express {
  void dependencies;
  return app;
}
