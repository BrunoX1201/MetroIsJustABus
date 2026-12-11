import { createRouter, publicRoute } from '@metro/shared/auth';
import { sendProblem, type Problem } from '@metro/shared/problem';
import type { ErrorRequestHandler, Request, Response } from 'express';
import type pg from 'pg';
import { createCatalogueService } from './network-catalog.service.js';

const PROBLEMS = 'https://metroisjustabus.example/problems';
const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function catalogueDetail(
  lookup: (id: string) => Promise<object | undefined>,
  notFound: Problem,
) {
  return async (request: Request<{ id: string }>, response: Response): Promise<void> => {
    const { id } = request.params;
    if (!UUID_V7.test(id)) {
      return sendProblem(request, response, {
        type: `${PROBLEMS}/invalid-id`,
        title: 'Invalid identifier',
        status: 400,
        detail: 'The identifier must be an RFC UUID version 7.',
      });
    }

    const resource = await lookup(id);
    if (!resource) return sendProblem(request, response, notFound);
    response.json(resource);
  };
}

export function networkCatalogueRouter(pool: pg.Pool, handleError: ErrorRequestHandler) {
  const router = createRouter();
  const catalogue = createCatalogueService(pool);

  router.get('/v1/lines', publicRoute(), async (_request: Request, response: Response) => {
    response.json(await catalogue.listLines());
  }, handleError);
  router.get('/v1/lines/:id', publicRoute(), catalogueDetail(catalogue.getLine, {
    type: `${PROBLEMS}/line-not-found`,
    title: 'Line not found',
    status: 404,
    detail: 'The requested line does not exist.',
  }), handleError);

  router.get('/v1/stops', publicRoute(), async (_request: Request, response: Response) => {
    response.json(await catalogue.listStops());
  }, handleError);
  router.get('/v1/stops/:id', publicRoute(), catalogueDetail(catalogue.getStop, {
    type: `${PROBLEMS}/stop-not-found`,
    title: 'Stop not found',
    status: 404,
    detail: 'The requested stop does not exist.',
  }), handleError);

  return router;
}
