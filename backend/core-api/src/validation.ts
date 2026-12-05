import { createHash } from 'node:crypto';
import type { Express, Response } from 'express';
import { v7 as uuidv7 } from 'uuid';
import { z } from 'zod';
import { pool } from './network.js';
import { staff } from './ticketing.js';

const attempt = z.strictObject({
  ticketId: z.uuid(),
  tripId: z.string().min(1).max(100),
  serviceDate: z.iso.date(),
  validatorAt: z.iso.datetime({ offset: true })
});
const keyPattern = /^[A-Za-z0-9_-]{8,128}$/;
type Input = z.infer<typeof attempt>;

function error(response: Response, status: number, title: string) {
  response.status(status).type('application/problem+json').json({ title, status });
}

export function validationRoutes(app: Express) {
  app.post('/v1/validation-attempts', async (request, response) => {
    const actor = await staff(request, response); if (!actor) return;
    const key = request.header('Idempotency-Key');
    if (!key || !keyPattern.test(key)) { error(response, 400, 'Chave de validação inválida'); return; }
    const parsed = attempt.safeParse(request.body);
    if (!parsed.success) { error(response, 400, 'Tentativa de validação inválida'); return; }
    const hash = createHash('sha256').update(JSON.stringify(parsed.data)).digest('hex');
    try {
      const result = await decide(key, hash, parsed.data, actor.id, request.header('x-request-id') ?? key);
      if (result.conflict) { error(response, 409, 'Chave já usada com outros dados'); return; }
      if (result.replayed) response.set('Idempotency-Replayed', 'true');
      response.json(result.body);
    } catch { response.set('Retry-After', '5'); error(response, 503, 'Validação temporariamente indisponível'); }
  });
  app.get('/v1/trips/:tripId/occupancy', async (request, response) => {
    const date = request.query.date;
    if (typeof date !== 'string' || !z.iso.date().safeParse(date).success) { error(response, 400, 'Data inválida'); return; }
    try {
      const result = await pool.query("SELECT count(*)::int AS accepted FROM validations WHERE trip_id=$1 AND service_date=$2 AND decision='accepted'", [request.params.tripId, date]);
      response.json({ tripId: request.params.tripId, date, accepted: result.rows[0].accepted, measure: 'accepted-validations' });
    } catch { error(response, 503, 'Ocupação indisponível'); }
  });
  app.get('/v1/operations/validations', async (request, response) => {
    if (!await staff(request, response)) return;
    try {
      const result = await pool.query('SELECT response_body FROM validations ORDER BY received_at DESC LIMIT 100');
      response.json({ items: result.rows.map((row) => row.response_body) });
    } catch { error(response, 503, 'Validações indisponíveis'); }
  });
  app.get('/v1/operations/ticket-usage/:ticketId', async (request, response) => {
    if (!await staff(request, response)) return;
    try {
      const ticket = await pool.query('SELECT id,passenger_id,activated_at,expires_at,remaining_journeys FROM tickets WHERE id=$1', [request.params.ticketId]);
      if (!ticket.rows[0]) { error(response, 404, 'Bilhete não encontrado'); return; }
      const validations = await pool.query('SELECT response_body FROM validations WHERE ticket_id=$1 ORDER BY received_at DESC', [request.params.ticketId]);
      response.json({ ticket: ticket.rows[0], validations: validations.rows.map((row) => row.response_body) });
    } catch { error(response, 503, 'Utilização indisponível'); }
  });
}

async function decide(key: string, hash: string, input: Input, actorId: string, correlationId: string): Promise<{ conflict: boolean; replayed?: boolean; body?: unknown }> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [key]);
    const previous = (await client.query('SELECT request_hash,response_body FROM validations WHERE idempotency_key=$1', [key])).rows[0];
    if (previous) { await client.query('COMMIT'); return previous.request_hash === hash ? { conflict: false, replayed: true, body: previous.response_body } : { conflict: true }; }
    const receivedAt = new Date();
    const validatorAt = new Date(input.validatorAt);
    const ticket = (await client.query('SELECT * FROM tickets WHERE id=$1 FOR UPDATE', [input.ticketId])).rows[0];
    const day = new Date(`${input.serviceDate}T00:00:00Z`).getUTCDay();
    const trip = (await client.query('SELECT 1 FROM trips t JOIN schedules s ON s.id=t.schedule_id WHERE t.id=$1 AND s.active AND s.service_day=$2', [input.tripId, day])).rows[0];
    let reason = 'valid';
    if (Math.abs(receivedAt.getTime() - validatorAt.getTime()) > 300_000) reason = 'clock_outside_tolerance';
    else if (!trip || new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit' }).format(validatorAt) !== input.serviceDate) reason = 'trip_not_found';
    else if (!ticket) reason = 'ticket_not_found';
    else if (ticket.expires_at && (validatorAt >= ticket.expires_at || validatorAt < ticket.activated_at)) reason = 'expired';
    else if (ticket.validity_kind === 'journeys' && (ticket.remaining_journeys ?? ticket.journeys) <= 0) reason = 'exhausted';
    const id = uuidv7();
    let expiresAt: Date | null = ticket?.expires_at ?? null;
    if (reason === 'valid') {
      expiresAt = ticket.activated_at ? ticket.expires_at : new Date(validatorAt.getTime() + (ticket.duration_minutes ?? 90) * 60_000);
      await client.query('UPDATE tickets SET activated_at=COALESCE(activated_at,$2),expires_at=COALESCE(expires_at,$3),remaining_journeys=CASE WHEN validity_kind=$4 THEN COALESCE(remaining_journeys,journeys)-1 ELSE NULL END WHERE id=$1', [input.ticketId, validatorAt, expiresAt, 'journeys']);
      const eventId = uuidv7();
      const envelope = { eventId, eventType: 'validation.accepted', schemaVersion: 1, occurredAt: receivedAt.toISOString(), producer: 'core-api', correlationId, payload: { validationId: id, ticketId: input.ticketId, tripId: input.tripId, serviceDate: input.serviceDate, passengerId: ticket.passenger_id } };
      await client.query('INSERT INTO outbox_events(id,event_type,payload) VALUES($1,$2,$3)', [eventId, envelope.eventType, envelope]);
    }
    const body = { id, decision: reason === 'valid' ? 'accepted' : 'rejected', reason, ticketId: input.ticketId, tripId: input.tripId, serviceDate: input.serviceDate, validatorAt: validatorAt.toISOString(), receivedAt: receivedAt.toISOString(), expiresAt: expiresAt?.toISOString() ?? null };
    await client.query('INSERT INTO validations(id,idempotency_key,request_hash,ticket_id,trip_id,service_date,validator_at,received_at,actor_id,decision,reason,passenger_id,expires_at,response_body) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)', [id, key, hash, input.ticketId, input.tripId, input.serviceDate, validatorAt, receivedAt, actorId, body.decision, reason, ticket?.passenger_id ?? null, expiresAt, body]);
    await client.query('COMMIT');
    return { conflict: false, body };
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}
