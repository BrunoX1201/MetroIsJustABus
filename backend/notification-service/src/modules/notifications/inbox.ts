/**
 * Inbox (TASK-NOT-10): REQ-NOT-08; FD-08, FD-09. Newest first, cursor on (created_at, id).
 */
import type { Router } from 'express';
import { createRouter, requireRole } from '@metro/shared/auth';
import type pg from 'pg';
import { badRequest } from '../../http/problem.js';
import { UUID } from '../../http/validation.js';

export const DEFAULT_LIMIT = 20;
export const MAX_LIMIT = 100;

export interface InboxItem {
  id: string;
  title: string;
  body: string;
  disruptionId: string;
  disruptionType: string;
  eventType: string;
  version: number;
  createdAt: string;
}

export interface InboxPage {
  items: InboxItem[];
  nextCursor: string | null;
}

/** Microsecond UTC timestamp as PostgreSQL prints it with the format below. */
const CURSOR_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}$/;

interface Cursor {
  /** created_at in UTC with microseconds (JS dates only keep milliseconds). */
  t: string;
  id: string;
}

export function encodeCursor(cursor: Cursor): string {
  return Buffer.from(JSON.stringify(cursor), 'utf8').toString('base64url');
}

/** Opaque base64url cursor; anything else is `400` (AC-23). */
export function decodeCursor(value: string): Cursor {
  try {
    if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('not base64url');
    const parsed = JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as Partial<Cursor>;
    if (typeof parsed.t !== 'string' || !CURSOR_TIME.test(parsed.t)) throw new Error('bad time');
    if (typeof parsed.id !== 'string' || !UUID.test(parsed.id)) throw new Error('bad id');
    return { t: parsed.t, id: parsed.id };
  } catch {
    throw badRequest('cursor is not valid.');
  }
}

export function parseLimit(value: unknown): number {
  if (value === undefined) return DEFAULT_LIMIT;
  if (typeof value !== 'string' || !/^\d+$/.test(value)) throw badRequest(`limit must be an integer between 1 and ${MAX_LIMIT}.`);
  const limit = Number(value);
  if (limit < 1 || limit > MAX_LIMIT) throw badRequest(`limit must be an integer between 1 and ${MAX_LIMIT}.`);
  return limit;
}

interface InboxRow {
  id: string;
  title: string;
  body: string;
  disruption_id: string;
  disruption_type: string;
  event_type: string;
  version: number;
  created_at: Date;
  cursor_time: string;
}

export async function listInbox(
  pool: pg.Pool,
  passengerId: string,
  options: { limit: number; cursor?: Cursor },
): Promise<InboxPage> {
  const { rows } = await pool.query<InboxRow>(
    `SELECT id, title, body, disruption_id, disruption_type, event_type, version, created_at,
            to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US') AS cursor_time
     FROM notifications
     WHERE passenger_id = $1
       AND ($2::timestamp IS NULL OR (created_at, id) < ($2::timestamp AT TIME ZONE 'UTC', $3::uuid))
     ORDER BY created_at DESC, id DESC
     LIMIT $4`,
    [passengerId, options.cursor?.t ?? null, options.cursor?.id ?? null, options.limit + 1],
  );

  const page = rows.slice(0, options.limit);
  const last = page.at(-1);
  return {
    items: page.map((row) => ({
      id: row.id,
      title: row.title,
      body: row.body,
      disruptionId: row.disruption_id,
      disruptionType: row.disruption_type,
      eventType: row.event_type,
      version: row.version,
      createdAt: row.created_at.toISOString(),
    })),
    nextCursor: rows.length > options.limit && last ? encodeCursor({ t: last.cursor_time, id: last.id }) : null,
  };
}

export function inboxRouter(options: { pool: pg.Pool }): Router {
  const { pool } = options;
  const router = createRouter();

  router.get('/v1/notifications', requireRole('passenger'), async (request, response) => {
    const limit = parseLimit(request.query.limit);
    const rawCursor = request.query.cursor;
    if (rawCursor !== undefined && typeof rawCursor !== 'string') throw badRequest('cursor is not valid.');
    const cursor = rawCursor === undefined ? undefined : decodeCursor(rawCursor);
    response.json(await listInbox(pool, request.auth!.accountId, { limit, cursor }));
  });

  return router;
}
