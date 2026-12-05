import type { Express, Response } from 'express';
import { v7 as uuidv7 } from 'uuid';
import { z } from 'zod';
import { pool } from './network.js';
import { staff } from './ticketing.js';

const validity = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('journeys'), journeys: z.number().int().positive().max(1000), durationMinutes: z.literal(90) }),
  z.strictObject({ kind: z.literal('duration'), durationMinutes: z.literal(90) })
]);
const write = z.strictObject({ code: z.string().regex(/^[a-z0-9-]{2,40}$/), name: z.string().trim().min(2).max(100), description: z.string().trim().min(5).max(500), priceCents: z.number().int().min(0).max(1_000_000), validity, onSale: z.boolean() });
const update = write.extend({ expectedVersion: z.number().int().positive() });
type Write = z.infer<typeof write>;

function sendError(response: Response, status: number, title: string) { response.status(status).type('application/problem+json').json({ status, title }); }
function format(row: Record<string, unknown>) {
  return { id: row.id, code: row.code, name: row.name, description: row.description, priceCents: row.price_cents, currency: row.currency, validity: row.validity_kind === 'journeys' ? { kind: 'journeys', journeys: row.journeys, durationMinutes: row.duration_minutes } : { kind: 'duration', durationMinutes: row.duration_minutes }, onSale: row.on_sale, version: row.version, updatedAt: row.updated_at };
}
function values(data: Write) {
  return [data.code, data.name, data.description, data.priceCents, data.validity.kind, data.validity.kind === 'journeys' ? data.validity.journeys : null, data.validity.durationMinutes, data.onSale];
}

export function catalogRoutes(app: Express) {
  app.get('/v1/operations/ticket-types', async (request, response) => {
    if (!await staff(request, response)) return;
    try { const result = await pool.query('SELECT * FROM ticket_types ORDER BY code'); response.json({ items: result.rows.map(format) }); }
    catch { sendError(response, 503, 'Catálogo indisponível'); }
  });
  app.post('/v1/operations/ticket-types', async (request, response) => {
    const actor = await staff(request, response); if (!actor) return;
    const parsed = write.safeParse(request.body);
    if (!parsed.success) { sendError(response, 400, 'Tipo de bilhete inválido'); return; }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const id = uuidv7();
      const row = (await client.query('INSERT INTO ticket_types(id,code,name,description,price_cents,validity_kind,journeys,duration_minutes,on_sale) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *', [id, ...values(parsed.data)])).rows[0];
      const body = format(row);
      await client.query('INSERT INTO operation_audit(id,actor_id,action,entity_id,entity_version,snapshot) VALUES($1,$2,$3,$4,$5,$6)', [uuidv7(), actor.id, 'ticket-type.created', id, 1, body]);
      await client.query('COMMIT'); response.status(201).json(body);
    } catch (error) {
      await client.query('ROLLBACK');
      sendError(response, (error as { code?: string }).code === '23505' ? 409 : 503, (error as { code?: string }).code === '23505' ? 'Código já existe' : 'Catálogo indisponível');
    } finally { client.release(); }
  });
  app.put('/v1/operations/ticket-types/:ticketTypeId', async (request, response) => {
    const actor = await staff(request, response); if (!actor) return;
    const parsed = update.safeParse(request.body);
    if (!parsed.success || !z.uuid().safeParse(request.params.ticketTypeId).success) { sendError(response, 400, 'Alteração inválida'); return; }
    const { expectedVersion, ...data } = parsed.data;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const old = (await client.query('SELECT version FROM ticket_types WHERE id=$1 FOR UPDATE', [request.params.ticketTypeId])).rows[0];
      if (!old) { await client.query('ROLLBACK'); sendError(response, 404, 'Tipo não encontrado'); return; }
      if (old.version !== expectedVersion) { await client.query('ROLLBACK'); sendError(response, 409, 'Versão obsoleta'); return; }
      const row = (await client.query('UPDATE ticket_types SET code=$2,name=$3,description=$4,price_cents=$5,validity_kind=$6,journeys=$7,duration_minutes=$8,on_sale=$9,version=version+1,updated_at=now() WHERE id=$1 RETURNING *', [request.params.ticketTypeId, ...values(data)])).rows[0];
      const body = format(row);
      await client.query('INSERT INTO operation_audit(id,actor_id,action,entity_id,entity_version,snapshot) VALUES($1,$2,$3,$4,$5,$6)', [uuidv7(), actor.id, 'ticket-type.updated', row.id, row.version, body]);
      await client.query('COMMIT'); response.json(body);
    } catch (error) {
      await client.query('ROLLBACK');
      sendError(response, (error as { code?: string }).code === '23505' ? 409 : 503, (error as { code?: string }).code === '23505' ? 'Código já existe' : 'Catálogo indisponível');
    } finally { client.release(); }
  });
}
