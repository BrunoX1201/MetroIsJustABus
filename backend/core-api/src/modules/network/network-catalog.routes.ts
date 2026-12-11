import { createRouter, publicRoute } from '@metro/shared/auth';
import { sendProblem, type Problem } from '@metro/shared/problem';
import type { ErrorRequestHandler, Request, Response } from 'express';
import type pg from 'pg';
import { createCatalogueService } from './network-catalog.service.js';
import { createNetworkPlansService } from './network-plans.service.js';

const PROBLEMS = 'https://metroisjustabus.example/problems';
const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type NetworkRequest = Request<{ id: string; serviceDate?: string }>;

function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-')) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function networkLookup(
  lookup: (id: string, date: string) => Promise<object | null | undefined>,
  notFound: Problem,
  dateFrom?: (request: NetworkRequest) => unknown,
) {
  return async (request: NetworkRequest, response: Response): Promise<void> => {
    const { id } = request.params;
    if (!UUID_V7.test(id)) {
      return sendProblem(request, response, {
        type: `${PROBLEMS}/invalid-id`,
        title: 'Invalid identifier',
        status: 400,
        detail: 'The identifier must be an RFC UUID version 7.',
      });
    }

    const date = dateFrom ? dateFrom(request) : '';
    if (dateFrom && !isCalendarDate(date)) {
      return sendProblem(request, response, {
        type: `${PROBLEMS}/invalid-date`,
        title: 'Invalid date',
        status: 400,
        detail: 'A valid calendar date in YYYY-MM-DD format is required.',
      });
    }

    const resource = await lookup(id, typeof date === 'string' ? date : '');
    if (!resource) return sendProblem(request, response, notFound);
    response.json(resource);
  };
}

export function networkRouter(pool: pg.Pool, now: () => Date, handleError: ErrorRequestHandler) {
  const router = createRouter();
  const catalogue = createCatalogueService(pool);
  const plans = createNetworkPlansService(pool, now);
  const lineNotFound = {
    type: `${PROBLEMS}/line-not-found`,
    title: 'Line not found',
    status: 404,
    detail: 'The requested line does not exist.',
  };
  const stopNotFound = {
    type: `${PROBLEMS}/stop-not-found`,
    title: 'Stop not found',
    status: 404,
    detail: 'The requested stop does not exist.',
  };
  const queryDate = (request: NetworkRequest) => request.query.date;

  router.get('/v1/lines', publicRoute(), async (_request: Request, response: Response) => {
    response.json(await catalogue.listLines());
  }, handleError);
  router.get('/v1/lines/:id', publicRoute(), networkLookup(catalogue.getLine, lineNotFound), handleError);
  router.get('/v1/lines/:id/trips', publicRoute(), networkLookup(plans.listLineTrips, lineNotFound, queryDate), handleError);

  router.get('/v1/stops', publicRoute(), async (_request: Request, response: Response) => {
    response.json(await catalogue.listStops());
  }, handleError);
  router.get('/v1/stops/:id', publicRoute(), networkLookup(catalogue.getStop, stopNotFound), handleError);
  router.get('/v1/stops/:id/passages', publicRoute(), networkLookup(plans.listStopPassages, stopNotFound, queryDate), handleError);

  router.get('/v1/trips/:id', publicRoute(), networkLookup(plans.getTrip, {
    type: `${PROBLEMS}/trip-not-found`,
    title: 'Trip not found',
    status: 404,
    detail: 'The requested concrete trip does not exist.',
  }), handleError);
  router.get('/v1/schedules/:id/trips/:serviceDate', publicRoute(), networkLookup(plans.getScheduleOccurrence, {
    type: `${PROBLEMS}/schedule-occurrence-not-found`,
    title: 'Schedule occurrence not found',
    status: 404,
    detail: 'No plan applies to the requested schedule and service date.',
  }, (request) => request.params.serviceDate), handleError);

  return router;
}
