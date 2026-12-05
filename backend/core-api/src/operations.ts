import type { Express, Request, Response } from 'express';
import { v7 as uuidv7 } from 'uuid';
import { z } from 'zod';
import { pool } from './network.js';
import { staff } from './ticketing.js';

const disruptionInput = z.strictObject({
  tripId: z.string().min(1),
  type: z.enum(['delay', 'cancellation', 'diversion']),
  minutes: z.number().int().nonnegative().optional().nullable(),
  description: z.string().min(5).max(500),
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
}).refine((value) => Date.parse(value.endsAt) > Date.parse(value.startsAt), 'Intervalo inválido')
  .refine((value) => value.type === 'delay' ? !!value.minutes : value.type === 'diversion' ? value.minutes != null : value.minutes == null, 'Minutos inválidos');
const patchInput = z.strictObject({ type: z.enum(['delay', 'cancellation', 'diversion']).optional(), minutes: z.number().int().nonnegative().nullable().optional(), description: z.string().min(5).max(500).optional(), startsAt: z.iso.datetime().optional(), endsAt: z.iso.datetime().optional() });

function render(row: Record<string, unknown>) {
  return { id: row.id, tripId: row.trip_id, type: row.type, minutes: row.minutes, description: row.description, startsAt: row.starts_at, endsAt: row.ends_at, active: row.active, version: row.version, createdAt: row.created_at, updatedAt: row.updated_at };
}
function error(response: Response, status: number, title: string) { response.status(status).type('application/problem+json').json({ type: `https://metroisjustabus.example/problems/${status}`, title, status }); }

type Change = { tripId: string; type: 'delay' | 'cancellation' | 'diversion'; minutes?: number | null; description: string; startsAt: string; endsAt: string };
async function saveChange(request: Request, response: Response, change: Change, existingId?: string) {
  const actor = await staff(request, response); if (!actor) return;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const target = await client.query('SELECT id FROM trips WHERE id=$1', [change.tripId]);
    if (!target.rowCount) { await client.query('ROLLBACK'); error(response, 422, 'Viagem inexistente'); return; }
    let row: Record<string, unknown>;
    let action: 'registered' | 'updated';
    if (existingId) {
      const current = await client.query('SELECT * FROM disruptions WHERE id=$1 FOR UPDATE', [existingId]);
      if (!current.rowCount || !current.rows[0].active) { await client.query('ROLLBACK'); error(response, 404, 'Ocorrência não encontrada'); return; }
      row = (await client.query(`UPDATE disruptions SET type=$2,minutes=$3,description=$4,starts_at=$5,ends_at=$6,version=version+1,updated_at=now() WHERE id=$1 RETURNING *`, [existingId, change.type, change.type === 'cancellation' ? null : change.minutes, change.description, change.startsAt, change.endsAt])).rows[0];
      action = 'updated';
    } else {
      row = (await client.query(`INSERT INTO disruptions(id,trip_id,type,minutes,description,starts_at,ends_at,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`, [uuidv7(), change.tripId, change.type, change.type === 'cancellation' ? null : change.minutes, change.description, change.startsAt, change.endsAt, actor.id])).rows[0];
      action = 'registered';
    }
    await auditAndEvent(client, actor.id, action, row, request.header('x-request-id') ?? uuidv7());
    await client.query('COMMIT');
    response.status(existingId ? 200 : 201).json(render(row));
  } catch { await client.query('ROLLBACK'); error(response, 503, 'Operação temporariamente indisponível'); }
  finally { client.release(); }
}

async function auditAndEvent(client: import('pg').PoolClient, actorId: string, action: 'registered' | 'updated' | 'closed', row: Record<string, unknown>, correlationId: string) {
  const eventId = uuidv7();
  const targets = await client.query('SELECT s.line_id, array_agg(p.stop_id ORDER BY p.position) AS stop_ids FROM trips t JOIN schedules s ON s.id=t.schedule_id JOIN trip_passages p ON p.trip_id=t.id WHERE t.id=$1 GROUP BY s.line_id', [row.trip_id]);
  const payload = { id: row.id, tripId: row.trip_id, lineId: targets.rows[0].line_id, stopIds: targets.rows[0].stop_ids, type: row.type, description: row.description, minutes: row.minutes, active: row.active, version: row.version, startsAt: row.starts_at, endsAt: row.ends_at };
  const envelope = { eventId, eventType: `disruption.${action}`, schemaVersion: row.type === 'diversion' ? 2 : 1, occurredAt: new Date().toISOString(), producer: 'core-api', correlationId, payload };
  await client.query('INSERT INTO operation_audit(id,actor_id,action,entity_id,entity_version,snapshot) VALUES($1,$2,$3,$4,$5,$6)', [uuidv7(), actorId, `disruption.${action}`, row.id, row.version, row]);
  await client.query('INSERT INTO outbox_events(id,event_type,payload) VALUES($1,$2,$3)', [eventId, envelope.eventType, envelope]);
}

export function operationRoutes(app: Express) {
  app.get('/v1/operations/disruptions', async (request, response) => {
    const actor = await staff(request, response); if (!actor) return;
    const date = request.query.date;
    if (date !== undefined && (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date))) { error(response, 400, 'Data inválida'); return; }
    try {
      const result = await pool.query(`SELECT * FROM disruptions WHERE ($1::date IS NULL OR (starts_at < ($1::date + interval '1 day') AND ends_at > $1::date)) ORDER BY updated_at DESC LIMIT 100`, [date ?? null]);
      response.json({ items: result.rows.map(render) });
    } catch { error(response, 503, 'Ocorrências temporariamente indisponíveis'); }
  });
  app.get('/v1/operations/audit', async (request, response) => {
    const actor = await staff(request, response); if (!actor) return;
    const entityId = request.query.entityId;
    if (typeof entityId !== 'string' || !z.uuid().safeParse(entityId).success) { error(response, 400, 'Identificador inválido'); return; }
    try {
      const result = await pool.query('SELECT id,actor_id AS "actorId",action,entity_version AS version,snapshot,occurred_at AS "occurredAt" FROM operation_audit WHERE entity_id=$1 ORDER BY entity_version', [entityId]);
      response.json({ items: result.rows });
    } catch { error(response, 503, 'Histórico temporariamente indisponível'); }
  });
  app.get('/v1/disruptions', async (request, response) => {
    const date = request.query.date;
    if (date !== undefined && (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date))) { error(response, 400, 'Data inválida'); return; }
    try {
      const result = await pool.query(`SELECT * FROM disruptions WHERE active AND ($1::date IS NULL OR (starts_at < ($1::date + interval '1 day') AND ends_at > $1::date)) ORDER BY updated_at DESC`, [date ?? null]);
      response.json({ items: result.rows.map(render) });
    } catch { error(response, 503, 'Ocorrências temporariamente indisponíveis'); }
  });
  app.post('/v1/disruptions', async (request, response) => {
    const actor = await staff(request, response); if (!actor) return;
    const parsed = disruptionInput.safeParse(request.body);
    if (!parsed.success) { error(response, 400, 'Ocorrência inválida'); return; }
    await saveChange(request, response, parsed.data);
  });
  app.patch('/v1/disruptions/:id', async (request, response) => {
    const actor = await staff(request, response); if (!actor) return;
    const patch = patchInput.safeParse(request.body);
    if (!patch.success) { error(response, 400, 'Alteração inválida'); return; }
    try {
      const current = (await pool.query('SELECT * FROM disruptions WHERE id=$1 AND active', [request.params.id])).rows[0];
      if (!current) { error(response, 404, 'Ocorrência não encontrada'); return; }
      const merged = disruptionInput.safeParse({ tripId: current.trip_id, type: patch.data.type ?? current.type, minutes: patch.data.minutes === undefined ? current.minutes : patch.data.minutes, description: patch.data.description ?? current.description, startsAt: patch.data.startsAt ?? new Date(current.starts_at).toISOString(), endsAt: patch.data.endsAt ?? new Date(current.ends_at).toISOString() });
      if (!merged.success) { error(response, 400, 'Alteração inválida'); return; }
      await saveChange(request, response, merged.data, request.params.id);
    } catch { error(response, 503, 'Operação temporariamente indisponível'); }
  });
  app.post('/v1/disruptions/:id/close', async (request, response) => {
    const actor = await staff(request, response); if (!actor) return;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const row = (await client.query('SELECT * FROM disruptions WHERE id=$1 FOR UPDATE', [request.params.id])).rows[0];
      if (!row) { await client.query('ROLLBACK'); error(response, 404, 'Ocorrência não encontrada'); return; }
      if (!row.active) { await client.query('ROLLBACK'); response.json(render(row)); return; }
      const closed = (await client.query('UPDATE disruptions SET active=false,version=version+1,updated_at=now() WHERE id=$1 RETURNING *', [row.id])).rows[0];
      await auditAndEvent(client, actor.id, 'closed', closed, request.header('x-request-id') ?? uuidv7());
      await client.query('COMMIT'); response.json(render(closed));
    } catch { await client.query('ROLLBACK'); error(response, 503, 'Operação temporariamente indisponível'); }
    finally { client.release(); }
  });
}
