import { createHash, randomBytes, scrypt as callbackScrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { Request, Response } from 'express';
import { SignJWT, jwtVerify } from 'jose';
import { v7 as uuidv7 } from 'uuid';
import { z } from 'zod';
import { pool } from './network.js';

const scrypt = promisify(callbackScrypt);
const credentials = z.strictObject({ email: z.email().max(254), password: z.string().min(12).max(200) });
const purchaseInput = z.strictObject({ ticketTypeId: z.uuid() });
const keyPattern = /^[A-Za-z0-9_-]{8,128}$/;
type Identity = { id: string; role: string };

function secret() {
  const value = process.env.AUTH_JWT_SECRET;
  if (!value || value.length < 32) throw new Error('AUTH_JWT_SECRET must contain at least 32 characters');
  return new TextEncoder().encode(value);
}
export function requireAuthConfiguration() { secret(); }

function problem(response: Response, status: number, code: string, title: string) {
  return response.status(status).type('application/problem+json').json({ type: `https://metroisjustabus.example/problems/${code}`, title, status });
}

async function passwordHash(password: string) {
  const salt = randomBytes(16).toString('hex');
  const hash = (await scrypt(password, salt, 64)) as Buffer;
  return `${salt}:${hash.toString('hex')}`;
}
async function matchesPassword(password: string, stored: string) {
  const [salt, expected] = stored.split(':');
  const actual = (await scrypt(password, salt, 64)) as Buffer;
  const expectedBuffer = Buffer.from(expected, 'hex');
  return actual.length === expectedBuffer.length && timingSafeEqual(actual, expectedBuffer);
}
async function identity(request: Request): Promise<Identity | null> {
  const header = request.header('authorization');
  if (!header?.startsWith('Bearer ')) return null;
  try {
    const { payload } = await jwtVerify(header.slice(7), secret(), { algorithms: ['HS256'] });
    return typeof payload.sub === 'string' && typeof payload.role === 'string' ? { id: payload.sub, role: payload.role } : null;
  } catch { return null; }
}
async function passenger(request: Request, response: Response): Promise<Identity | null> {
  const user = await identity(request);
  if (!user) { problem(response, 401, 'unauthenticated', 'Autenticação necessária'); return null; }
  if (user.role !== 'passenger') { problem(response, 403, 'forbidden', 'Acesso reservado a passageiros'); return null; }
  return user;
}
export async function staff(request: Request, response: Response): Promise<Identity | null> {
  const user = await identity(request);
  if (!user) { problem(response, 401, 'unauthenticated', 'Autenticação necessária'); return null; }
  if (user.role !== 'staff') { problem(response, 403, 'forbidden', 'Acesso reservado ao pessoal'); return null; }
  return user;
}
export function ticketingRoutes(app: import('express').Express) {
  app.post('/v1/accounts', async (request, response) => {
    const parsed = credentials.safeParse(request.body);
    if (!parsed.success) { problem(response, 400, 'invalid-input', 'Dados de conta inválidos'); return; }
    try {
      const email = parsed.data.email.toLowerCase();
      const hash = await passwordHash(parsed.data.password);
      const id = uuidv7();
      await pool.query('INSERT INTO accounts(id,email,password_hash,role) VALUES($1,$2,$3,$4)', [id, email, hash, 'passenger']);
      response.status(201).json({ id, email, role: 'passenger' });
    } catch (error) {
      if ((error as { code?: string }).code === '23505') problem(response, 409, 'account-exists', 'Conta já existente');
      else problem(response, 503, 'database-unavailable', 'Serviço temporariamente indisponível');
    }
  });
  app.post('/v1/sessions', async (request, response) => {
    const parsed = credentials.safeParse(request.body);
    if (!parsed.success) { problem(response, 400, 'invalid-input', 'Credenciais inválidas'); return; }
    try {
      const result = await pool.query('SELECT id,email,role,password_hash FROM accounts WHERE email=$1', [parsed.data.email.toLowerCase()]);
      const account = result.rows[0];
      if (!account || !(await matchesPassword(parsed.data.password, account.password_hash))) { problem(response, 401, 'invalid-credentials', 'Credenciais inválidas'); return; }
      const token = await new SignJWT({ role: account.role }).setProtectedHeader({ alg: 'HS256' }).setSubject(account.id).setIssuedAt().setExpirationTime('15m').sign(secret());
      response.json({ token, account: { id: account.id, email: account.email, role: account.role } });
    } catch { problem(response, 503, 'database-unavailable', 'Serviço temporariamente indisponível'); }
  });
  app.get('/v1/ticket-types', async (_request, response) => {
    try {
      const result = await pool.query('SELECT * FROM ticket_types WHERE on_sale ORDER BY price_cents');
      response.json({ items: result.rows.map(formatType) });
    } catch { problem(response, 503, 'database-unavailable', 'Serviço temporariamente indisponível'); }
  });
  app.post('/v1/ticket-purchases', async (request, response) => {
    const user = await passenger(request, response); if (!user) return;
    const key = request.header('Idempotency-Key');
    if (!key || !keyPattern.test(key)) { problem(response, 400, 'invalid-key', 'Chave de compra inválida'); return; }
    const parsed = purchaseInput.safeParse(request.body);
    if (!parsed.success) { problem(response, 400, 'invalid-input', 'Pedido de compra inválido'); return; }
    const hash = createHash('sha256').update(JSON.stringify(parsed.data)).digest('hex');
    try {
      const result = await purchase(user.id, key, parsed.data.ticketTypeId, hash);
      if (result.kind === 'conflict') { problem(response, 409, 'idempotency-key-reused', 'Chave já usada com outros dados'); return; }
      if (result.kind === 'unavailable') { problem(response, 422, 'ticket-type-not-available', 'Tipo de bilhete indisponível'); return; }
      if (result.replayed) response.set('Idempotency-Replayed', 'true');
      response.status(201).json(result.body);
    } catch { response.set('Retry-After', '5'); problem(response, 503, 'database-unavailable', 'Serviço temporariamente indisponível'); }
  });
  app.get('/v1/me/tickets', async (request, response) => {
    const user = await passenger(request, response); if (!user) return;
    try {
      const result = await pool.query('SELECT * FROM tickets WHERE passenger_id=$1 ORDER BY purchased_at DESC,id DESC LIMIT 100', [user.id]);
      response.json({ items: result.rows.map(formatTicket), nextCursor: null });
    } catch { problem(response, 503, 'database-unavailable', 'Serviço temporariamente indisponível'); }
  });
  app.get('/v1/me/tickets/:ticketId', async (request, response) => {
    const user = await passenger(request, response); if (!user) return;
    try {
      const result = await pool.query('SELECT * FROM tickets WHERE passenger_id=$1 AND id=$2', [user.id, request.params.ticketId]);
      if (!result.rows[0]) { problem(response, 404, 'not-found', 'Bilhete não encontrado'); return; }
      response.json(formatTicket(result.rows[0]));
    } catch { problem(response, 404, 'not-found', 'Bilhete não encontrado'); }
  });
}

type TicketRow = Record<string, unknown>;
function validity(row: TicketRow) { return row.validity_kind === 'journeys' ? { kind: 'journeys', journeys: row.journeys, durationMinutes: row.duration_minutes ?? 90 } : { kind: 'duration', durationMinutes: row.duration_minutes }; }
function formatType(row: TicketRow) { return { id: row.id, code: row.code, name: row.name, description: row.description, priceCents: row.price_cents, currency: row.currency, validity: validity(row), version: row.version }; }
function formatTicket(row: TicketRow) { return { id: row.id, ticketTypeId: row.ticket_type_id, ticketTypeVersion: row.ticket_type_version, name: row.name, description: row.description, pricePaidCents: row.price_paid_cents, currency: row.currency, validity: validity(row), status: row.status, purchasedAt: row.purchased_at, activatedAt: row.activated_at, expiresAt: row.expires_at, remainingJourneys: row.remaining_journeys ?? row.journeys }; }

async function purchase(passengerId: string, key: string, typeId: string, hash: string): Promise<{ kind: 'ok'; body: unknown; replayed: boolean } | { kind: 'conflict' } | { kind: 'unavailable' }> {
  const previous = await pool.query('SELECT request_hash,response_body FROM ticket_purchases WHERE passenger_id=$1 AND idempotency_key=$2', [passengerId, key]);
  if (previous.rows[0]) return previous.rows[0].request_hash === hash ? { kind: 'ok', body: previous.rows[0].response_body, replayed: true } : { kind: 'conflict' };
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const type = (await client.query('SELECT * FROM ticket_types WHERE id=$1 AND on_sale FOR SHARE', [typeId])).rows[0];
    if (!type) { await client.query('ROLLBACK'); return { kind: 'unavailable' }; }
    const purchaseId = uuidv7();
    const inserted = await client.query(`INSERT INTO ticket_purchases(id,passenger_id,idempotency_key,request_hash,ticket_type_id,ticket_type_version,amount_cents,currency,payment_method,payment_status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'simulated','approved') ON CONFLICT(passenger_id,idempotency_key) DO NOTHING RETURNING id`, [purchaseId, passengerId, key, hash, typeId, type.version, type.price_cents, type.currency]);
    if (!inserted.rowCount) {
      await client.query('ROLLBACK');
      const winner = await pool.query('SELECT request_hash,response_body FROM ticket_purchases WHERE passenger_id=$1 AND idempotency_key=$2', [passengerId, key]);
      return winner.rows[0]?.request_hash === hash ? { kind: 'ok', body: winner.rows[0].response_body, replayed: true } : { kind: 'conflict' };
    }
    const ticketId = uuidv7();
    const ticket = (await client.query(`INSERT INTO tickets(id,passenger_id,purchase_id,ticket_type_id,ticket_type_version,name,price_paid_cents,currency,validity_kind,journeys,duration_minutes,description,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'issued') RETURNING *`, [ticketId, passengerId, purchaseId, typeId, type.version, type.name, type.price_cents, type.currency, type.validity_kind, type.journeys, type.duration_minutes, type.description])).rows[0];
    const body = { purchaseId, ticket: formatTicket(ticket) };
    await client.query('UPDATE ticket_purchases SET response_body=$1 WHERE id=$2', [body, purchaseId]);
    await client.query('COMMIT');
    return { kind: 'ok', body, replayed: false };
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}
