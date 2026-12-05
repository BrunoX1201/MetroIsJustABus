import express from 'express';
import { listLines, listTrips, pool } from './network.js';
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
app.get('/v1/network-targets/:targetType/:targetId', async (request, response) => {
  const { targetType, targetId } = request.params;
  if (!['line', 'stop', 'trip'].includes(targetType) || !/^[A-Za-z0-9_-]{1,100}$/.test(targetId)) {
    response.status(400).json({ title: 'Alvo inválido' }); return;
  }
  const queries: Record<string, string> = {
    line: 'SELECT 1 FROM bus_lines WHERE id=$1',
    stop: 'SELECT 1 FROM stops st WHERE st.id=$1 AND EXISTS(SELECT 1 FROM line_stops ls WHERE ls.stop_id=st.id)',
    trip: 'SELECT 1 FROM trips t JOIN schedules s ON s.id=t.schedule_id WHERE t.id=$1 AND s.active'
  };
  try {
    const result = await pool.query(queries[targetType], [targetId]);
    if (!result.rowCount) { response.status(404).json({ title: 'Alvo não encontrado' }); return; }
    response.json({ targetType, targetId, exists: true });
  } catch { response.status(503).json({ title: 'Rede temporariamente indisponível' }); }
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

