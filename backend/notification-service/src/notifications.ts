import type { Express, Request, Response } from 'express';
import { jwtVerify } from 'jose';
import { v7 as uuidv7 } from 'uuid';
import { z } from 'zod';
import { pool } from './db.js';

const subscriptionInput = z.strictObject({ targetType: z.enum(['line', 'stop', 'trip']), targetId: z.string().regex(/^[A-Za-z0-9_-]{1,100}$/) });
const preferenceInput = z.strictObject({ enabled: z.boolean() });
const disruptionEventSchema = z.strictObject({
  eventId: z.uuid(), eventType: z.enum(['disruption.registered', 'disruption.updated', 'disruption.closed']), schemaVersion: z.literal(1),
  occurredAt: z.iso.datetime({ offset: true }), producer: z.literal('core-api'), correlationId: z.string(),
  payload: z.strictObject({ id: z.uuid(), tripId: z.string(), lineId: z.string(), stopIds: z.array(z.string()), type: z.enum(['delay', 'cancellation']), description: z.string(), minutes: z.number().int().positive().nullable(), active: z.boolean(), version: z.number().int().positive(), startsAt: z.iso.datetime({ offset: true }), endsAt: z.iso.datetime({ offset: true }) }),
});
const diversionEventSchema = z.strictObject({
  eventId: z.uuid(), eventType: z.enum(['disruption.registered', 'disruption.updated', 'disruption.closed']), schemaVersion: z.literal(2),
  occurredAt: z.iso.datetime({ offset: true }), producer: z.literal('core-api'), correlationId: z.string(),
  payload: z.strictObject({ id: z.uuid(), tripId: z.string(), lineId: z.string(), stopIds: z.array(z.string()), type: z.literal('diversion'), description: z.string(), minutes: z.number().int().nonnegative(), active: z.boolean(), version: z.number().int().positive(), startsAt: z.iso.datetime({ offset: true }), endsAt: z.iso.datetime({ offset: true }) }),
});
const networkEventSchema = z.strictObject({
  eventId: z.uuid(), eventType: z.literal('network.changed'), schemaVersion: z.literal(1), occurredAt: z.iso.datetime({ offset: true }), producer: z.literal('core-api'), correlationId: z.string(),
  payload: z.strictObject({ lineId: z.string(), stopIds: z.array(z.string()), tripIds: z.array(z.string()), description: z.string(), version: z.number().int().positive() }),
});
export const eventSchema = z.union([disruptionEventSchema, diversionEventSchema, networkEventSchema]);
export type DisruptionEvent = z.infer<typeof eventSchema>;

function problem(response: Response, status: number, title: string) { response.status(status).type('application/problem+json').json({ type: `https://metroisjustabus.example/problems/${status}`, title, status }); }
function secret() {
  const value = process.env.AUTH_JWT_SECRET;
  if (!value || value.length < 32) throw new Error('AUTH_JWT_SECRET must contain at least 32 characters');
  return new TextEncoder().encode(value);
}
export function requireAuthConfiguration() { secret(); }
async function passenger(request: Request, response: Response): Promise<string | null> {
  const bearer = request.header('authorization');
  if (!bearer?.startsWith('Bearer ')) { problem(response, 401, 'Autenticação necessária'); return null; }
  try {
    const { payload } = await jwtVerify(bearer.slice(7), secret(), { algorithms: ['HS256'] });
    if (payload.role !== 'passenger') { problem(response, 403, 'Acesso reservado a passageiros'); return null; }
    if (typeof payload.sub !== 'string') throw new Error('Missing subject');
    return payload.sub;
  } catch { problem(response, 401, 'Autenticação inválida'); return null; }
}

export function notificationRoutes(app: Express) {
  app.get('/v1/me/subscriptions', async (request, response) => {
    const id = await passenger(request, response); if (!id) return;
    try { const result = await pool.query('SELECT id,target_type AS "targetType",target_id AS "targetId",created_at AS "createdAt" FROM subscriptions WHERE passenger_id=$1 ORDER BY created_at DESC LIMIT 100', [id]); response.json({ items: result.rows }); }
    catch { problem(response, 503, 'Subscrições temporariamente indisponíveis'); }
  });
  app.post('/v1/me/subscriptions', async (request, response) => {
    const id = await passenger(request, response); if (!id) return;
    const parsed = subscriptionInput.safeParse(request.body);
    if (!parsed.success) { problem(response, 400, 'Subscrição inválida'); return; }
    const origin = process.env.CORE_API_URL;
    if (!origin) { problem(response, 503, 'Core não configurado'); return; }
    try {
      const target = await fetch(`${origin}/v1/network-targets/${parsed.data.targetType}/${parsed.data.targetId}`, {
        headers: { 'X-Request-Id': request.header('X-Request-Id') ?? uuidv7() },
        signal: AbortSignal.timeout(Number(process.env.CORE_REQUEST_TIMEOUT_MS ?? 3000))
      });
      if (target.status === 404) { problem(response, 422, 'Alvo inexistente ou inativo'); return; }
      if (!target.ok) { problem(response, 503, 'Não foi possível confirmar o alvo no Core'); return; }
    } catch { problem(response, 503, 'Core temporariamente indisponível'); return; }
    try {
      const result = await pool.query(`INSERT INTO subscriptions(id,passenger_id,target_type,target_id) VALUES($1,$2,$3,$4) ON CONFLICT(passenger_id,target_type,target_id) DO UPDATE SET target_id=EXCLUDED.target_id RETURNING id,target_type AS "targetType",target_id AS "targetId",created_at AS "createdAt"`, [uuidv7(), id, parsed.data.targetType, parsed.data.targetId]);
      response.status(201).json(result.rows[0]);
    } catch { problem(response, 503, 'Subscrição temporariamente indisponível'); }
  });
  app.delete('/v1/me/subscriptions/:subscriptionId', async (request, response) => {
    const id = await passenger(request, response); if (!id) return;
    try { await pool.query('DELETE FROM subscriptions WHERE id=$1 AND passenger_id=$2', [request.params.subscriptionId, id]); response.status(204).end(); }
    catch { problem(response, 503, 'Subscrição temporariamente indisponível'); }
  });
  app.get('/v1/me/preferences', async (request, response) => {
    const id = await passenger(request, response); if (!id) return;
    try { const result = await pool.query('SELECT enabled FROM notification_preferences WHERE passenger_id=$1', [id]); response.json({ enabled: result.rows[0]?.enabled ?? true }); }
    catch { problem(response, 503, 'Preferências temporariamente indisponíveis'); }
  });
  app.patch('/v1/me/preferences', async (request, response) => {
    const id = await passenger(request, response); if (!id) return;
    const parsed = preferenceInput.safeParse(request.body); if (!parsed.success) { problem(response, 400, 'Preferência inválida'); return; }
    try { await pool.query('INSERT INTO notification_preferences(passenger_id,enabled) VALUES($1,$2) ON CONFLICT(passenger_id) DO UPDATE SET enabled=EXCLUDED.enabled,updated_at=now()', [id, parsed.data.enabled]); response.json(parsed.data); }
    catch { problem(response, 503, 'Preferência temporariamente indisponível'); }
  });
  app.get('/v1/me/notifications', async (request, response) => {
    const id = await passenger(request, response); if (!id) return;
    try { const result = await pool.query('SELECT id,event_id AS "eventId",title,message,created_at AS "createdAt" FROM notifications WHERE passenger_id=$1 ORDER BY created_at DESC,id DESC LIMIT 100', [id]); response.json({ items: result.rows }); }
    catch { problem(response, 503, 'Notificações temporariamente indisponíveis'); }
  });
}

export async function processEvent(event: DisruptionEvent): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const processed = await client.query('INSERT INTO processed_events(event_id) VALUES($1) ON CONFLICT DO NOTHING RETURNING event_id', [event.eventId]);
    if (!processed.rowCount) { await client.query('ROLLBACK'); return false; }
    const tripIds = event.eventType === 'network.changed' ? event.payload.tripIds : [event.payload.tripId];
    const subscribers = await client.query(`SELECT DISTINCT s.passenger_id FROM subscriptions s LEFT JOIN notification_preferences p ON p.passenger_id=s.passenger_id WHERE COALESCE(p.enabled,true) AND ((s.target_type='trip' AND s.target_id=ANY($1::text[])) OR (s.target_type='line' AND s.target_id=$2) OR (s.target_type='stop' AND s.target_id=ANY($3::text[])))`, [tripIds, event.payload.lineId, event.payload.stopIds]);
    const title = event.eventType === 'network.changed' ? 'Rede atualizada' : event.eventType === 'disruption.closed' ? 'Alteração terminada' : event.payload.type === 'delay' ? 'Atraso na viagem' : event.payload.type === 'diversion' ? 'Desvio na viagem' : 'Viagem cancelada';
    const message = event.eventType === 'network.changed' ? event.payload.description : event.eventType === 'disruption.closed' ? `A viagem ${event.payload.tripId} voltou ao plano.` : event.payload.description;
    for (const subscriber of subscribers.rows) {
      await client.query('INSERT INTO notifications(id,event_id,passenger_id,title,message) VALUES($1,$2,$3,$4,$5) ON CONFLICT(event_id,passenger_id) DO NOTHING', [uuidv7(), event.eventId, subscriber.passenger_id, title, message]);
    }
    await client.query('COMMIT');
    return true;
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}
