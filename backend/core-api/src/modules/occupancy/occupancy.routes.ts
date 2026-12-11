import { createRouter, optionalAuth, requireRole } from '@metro/shared/auth';
import { sendProblem } from '@metro/shared/problem';
import type { Request, Response } from 'express';
import type pg from 'pg';
import { createNetworkMaterialization } from '../network/network-materialization.js';
import { parseValidationsQuery, UUID_V7 } from './occupancy.schemas.js';
import { getTripOccupancy, listValidations } from './occupancy.service.js';

const PROBLEMS = 'https://metroisjustabus.example/problems';

/**
 * Read routes of `occupancy-usage` (OCC-04, OCC-05), mounted under `/v1`. Database errors go on to the
 * app's handler: 503 + Retry-After on connection errors, a generic 500 otherwise (AC-12).
 */
export function occupancyRouter(pool: pg.Pool, capacity: number, now: () => Date) {
  const router = createRouter();
  // A concrete trip exists when the network has its persisted plan (the network has no tripExists yet).
  const network = createNetworkMaterialization({ pool, now });

  // Unknown query parameters (`?role=staff`) are ignored (R-07): the profile comes from the token only.
  router.get('/v1/trips/:id/occupancy', optionalAuth(), async (request: Request<{ id: string }>, response: Response) => {
    const { id } = request.params;
    if (!UUID_V7.test(id)) {
      return sendProblem(request, response, {
        type: `${PROBLEMS}/invalid-id`,
        title: 'Invalid identifier',
        status: 400,
        detail: 'The identifier must be an RFC UUID version 7.',
      });
    }
    const occupancy = await getTripOccupancy(pool, network, id, capacity);
    if (!occupancy) {
      return sendProblem(request, response, {
        type: `${PROBLEMS}/trip-not-found`,
        title: 'Trip not found',
        status: 404,
        detail: `Trip ${id} was not found.`,
      });
    }
    response.json(request.auth?.role === 'staff' ? occupancy : { level: occupancy.level });
  });

  router.get('/v1/validations', requireRole('staff'), async (request, response) => {
    const query = parseValidationsQuery(request.query);
    if (!query) {
      return sendProblem(request, response, {
        type: `${PROBLEMS}/invalid-request`,
        title: 'Invalid request',
        status: 400,
        detail: 'The query parameters are not valid.',
      });
    }
    response.json(await listValidations(pool, query));
  });

  return router;
}
