import type { Express, Request, Response } from 'express';
import type { PoolClient } from 'pg';
import { v7 as uuidv7 } from 'uuid';
import { z } from 'zod';
import { pool } from './network.js';
import { staff } from './ticketing.js';

const lineInput = z.strictObject({ number: z.string().regex(/^[A-Za-z0-9-]{1,10}$/), name: z.string().trim().min(3).max(100), color: z.string().regex(/^#[0-9a-fA-F]{6}$/), stops: z.array(z.string().trim().min(2).max(100)).min(2).max(40) }).refine((value) => new Set(value.stops).size === value.stops.length, 'Paragens repetidas');
const scheduleInput = z.strictObject({ trips: z.array(z.strictObject({ times: z.array(z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/)).min(2) })).min(1).max(30) });
function problem(response: Response, status: number, title: string) { response.status(status).type('application/problem+json').json({ type: `https://metroisjustabus.example/problems/${status}`, title, status }); }

async function saveStops(client: PoolClient, lineId: string, names: string[]) {
  const stopIds: string[] = [];
  for (const [index, name] of names.entries()) {
    const stop = await client.query('INSERT INTO stops(id,name) VALUES($1,$2) ON CONFLICT(name) DO UPDATE SET name=EXCLUDED.name RETURNING id', [uuidv7(), name]);
    stopIds.push(stop.rows[0].id);
    await client.query('INSERT INTO line_stops(line_id,stop_id,position) VALUES($1,$2,$3)', [lineId, stop.rows[0].id, index + 1]);
  }
  return stopIds;
}
async function record(client: PoolClient, request: Request, actorId: string, lineId: string, kind: 'line' | 'schedule', version: number, snapshot: unknown, stopIds: string[], tripIds: string[], description: string) {
  const eventId = uuidv7();
  const envelope = { eventId, eventType: 'network.changed', schemaVersion: 1, occurredAt: new Date().toISOString(), producer: 'core-api', correlationId: request.header('x-request-id') ?? uuidv7(), payload: { lineId, stopIds, tripIds, description, version } };
  await client.query('INSERT INTO network_history(id,line_id,kind,version,actor_id,snapshot) VALUES($1,$2,$3,$4,$5,$6)', [uuidv7(), lineId, kind, version, actorId, snapshot]);
  await client.query('INSERT INTO outbox_events(id,event_type,payload) VALUES($1,$2,$3)', [eventId, envelope.eventType, envelope]);
}

export function networkManagementRoutes(app: Express) {
  app.post('/v1/operations/bus-lines', async (request, response) => {
    const actor = await staff(request, response); if (!actor) return;
    const parsed = lineInput.safeParse(request.body); if (!parsed.success) { problem(response, 400, 'Linha inválida'); return; }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const id = uuidv7();
      await client.query('INSERT INTO bus_lines(id,number,name,color) VALUES($1,$2,$3,$4)', [id, parsed.data.number, parsed.data.name, parsed.data.color]);
      const stopIds = await saveStops(client, id, parsed.data.stops);
      const result = { id, ...parsed.data, stopIds, version: 1 };
      await record(client, request, actor.id, id, 'line', 1, result, stopIds, [], `A linha ${parsed.data.number} foi criada.`);
      await client.query('COMMIT'); response.status(201).json(result);
    } catch (error) { await client.query('ROLLBACK'); problem(response, (error as { code?: string }).code === '23505' ? 409 : 503, 'Não foi possível criar a linha'); }
    finally { client.release(); }
  });
  app.put('/v1/operations/bus-lines/:lineId', async (request, response) => {
    const actor = await staff(request, response); if (!actor) return;
    const parsed = lineInput.safeParse(request.body); if (!parsed.success) { problem(response, 400, 'Linha inválida'); return; }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const current = (await client.query('SELECT * FROM bus_lines WHERE id=$1 FOR UPDATE', [request.params.lineId])).rows[0];
      if (!current) { await client.query('ROLLBACK'); problem(response, 404, 'Linha não encontrada'); return; }
      const oldStops = (await client.query('SELECT stop_id FROM line_stops WHERE line_id=$1 ORDER BY position', [current.id])).rows.map((row) => row.stop_id);
      const updated = (await client.query('UPDATE bus_lines SET number=$2,name=$3,color=$4,version=version+1 WHERE id=$1 RETURNING *', [current.id, parsed.data.number, parsed.data.name, parsed.data.color])).rows[0];
      await client.query('DELETE FROM line_stops WHERE line_id=$1', [current.id]);
      const stopIds = await saveStops(client, current.id, parsed.data.stops);
      if (JSON.stringify(oldStops) !== JSON.stringify(stopIds)) await client.query('UPDATE schedules SET active=false WHERE line_id=$1', [current.id]);
      const result = { id: current.id, ...parsed.data, stopIds, version: updated.version };
      await record(client, request, actor.id, current.id, 'line', updated.version, result, [...new Set([...oldStops, ...stopIds])], [], `A linha ${updated.number} foi alterada.`);
      await client.query('COMMIT'); response.json(result);
    } catch (error) { await client.query('ROLLBACK'); problem(response, (error as { code?: string }).code === '23505' ? 409 : 503, 'Não foi possível alterar a linha'); }
    finally { client.release(); }
  });
  app.put('/v1/operations/schedules/:lineId/:serviceDay', async (request, response) => {
    const actor = await staff(request, response); if (!actor) return;
    const day = Number(request.params.serviceDay);
    const parsed = scheduleInput.safeParse(request.body);
    if (!Number.isInteger(day) || day < 0 || day > 6 || !parsed.success) { problem(response, 400, 'Horário inválido'); return; }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const line = (await client.query('SELECT * FROM bus_lines WHERE id=$1 FOR UPDATE', [request.params.lineId])).rows[0];
      if (!line) { await client.query('ROLLBACK'); problem(response, 404, 'Linha não encontrada'); return; }
      const stopIds: string[] = (await client.query('SELECT stop_id FROM line_stops WHERE line_id=$1 ORDER BY position', [line.id])).rows.map((row) => row.stop_id);
      if (parsed.data.trips.some((trip) => trip.times.length !== stopIds.length || trip.times.some((time, index) => index > 0 && time <= trip.times[index - 1]))) { await client.query('ROLLBACK'); problem(response, 400, 'Horas e paragens não coincidem'); return; }
      const version = Number((await client.query('SELECT COALESCE(MAX(version),0)+1 AS version FROM schedules WHERE line_id=$1 AND service_day=$2', [line.id, day])).rows[0].version);
      await client.query('UPDATE schedules SET active=false WHERE line_id=$1 AND service_day=$2', [line.id, day]);
      const scheduleId = uuidv7();
      await client.query('INSERT INTO schedules(id,line_id,service_day,version) VALUES($1,$2,$3,$4)', [scheduleId, line.id, day, version]);
      const tripIds: string[] = [];
      for (const trip of parsed.data.trips) {
        const tripId = uuidv7(); tripIds.push(tripId);
        await client.query('INSERT INTO trips(id,schedule_id,departure) VALUES($1,$2,$3)', [tripId, scheduleId, trip.times[0]]);
        for (const [index, time] of trip.times.entries()) await client.query('INSERT INTO trip_passages(trip_id,stop_id,position,planned_time) VALUES($1,$2,$3,$4)', [tripId, stopIds[index], index + 1, time]);
      }
      const result = { lineId: line.id, serviceDay: day, version, tripIds, stops: stopIds, trips: parsed.data.trips };
      await record(client, request, actor.id, line.id, 'schedule', version, result, stopIds, tripIds, `O horário da linha ${line.number} foi atualizado.`);
      await client.query('COMMIT'); response.json(result);
    } catch { await client.query('ROLLBACK'); problem(response, 503, 'Não foi possível guardar o horário'); }
    finally { client.release(); }
  });
  app.get('/v1/operations/network-history/:lineId', async (request, response) => {
    const actor = await staff(request, response); if (!actor) return;
    try { const result = await pool.query('SELECT kind,version,actor_id AS "actorId",snapshot,changed_at AS "changedAt" FROM network_history WHERE line_id=$1 ORDER BY changed_at DESC,id DESC LIMIT 100', [request.params.lineId]); response.json({ items: result.rows }); }
    catch { problem(response, 503, 'Histórico temporariamente indisponível'); }
  });
}
