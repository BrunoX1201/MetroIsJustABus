import express from 'express';
import { listLines, listTrips } from './network.js';
import { ticketingRoutes } from './ticketing.js';
import { operationRoutes } from './operations.js';
import { networkManagementRoutes } from './network-management.js';
import { validationRoutes } from './validation.js';
import { catalogRoutes } from './catalog.js';

export const app = express();

app.disable('x-powered-by');
app.use(express.json({ limit: '16kb' }));
ticketingRoutes(app);
operationRoutes(app);
networkManagementRoutes(app);
validationRoutes(app);
catalogRoutes(app);
app.get('/health', (_request, response) => {
  response.json({ status: 'ok', service: 'core-api' });
});
app.get('/version', (_request, response) => {
  response.json({ service: 'core-api', imageTag: process.env.IMAGE_TAG ?? 'local', commit: process.env.GITHUB_SHA ?? null });
});

app.get('/v1/bus-lines', async (_request, response) => {
  try { response.json({ lines: await listLines() }); }
  catch { response.status(503).json({ title: 'Rede temporariamente indisponível' }); }
});

app.get('/v1/trips', async (request, response) => {
  const date = request.query.date;
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`)) || new Date(`${date}T00:00:00Z`).toISOString().slice(0,10) !== date) {
    response.status(400).json({ title: 'Data inválida', detail: 'Usa AAAA-MM-DD.' });
    return;
  }
  if (request.query.lineId !== undefined && typeof request.query.lineId !== 'string') {
    response.status(400).json({ title: 'Linha inválida' });
    return;
  }
  try { response.json({ trips: await listTrips(date, request.query.lineId as string | undefined) }); }
  catch { response.status(503).json({ title: 'Horários temporariamente indisponíveis' }); }
});

