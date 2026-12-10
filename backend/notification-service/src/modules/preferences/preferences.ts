/**
 * Preferences (TASK-NOT-07): REQ-NOT-03; DV-08 (4 global preferences, all on by default).
 */
import express, { type Router } from 'express';
import { createRouter, requireRole } from '@metro/shared/auth';
import type pg from 'pg';
import { v7 as uuidv7 } from 'uuid';
import { z } from 'zod';
import { parseOrBadRequest } from '../../http/validation.js';

/** Strict and complete: the 4 fields are required and nothing else is accepted (AC-23). */
const preferencesBody = z.strictObject({
  delay: z.boolean(),
  cancellation: z.boolean(),
  diversion: z.boolean(),
  closure: z.boolean(),
});
export type Preferences = z.output<typeof preferencesBody>;

export const DEFAULT_PREFERENCES: Preferences = { delay: true, cancellation: true, diversion: true, closure: true };

export async function getPreferences(pool: pg.Pool, passengerId: string): Promise<Preferences> {
  const { rows } = await pool.query<Preferences>(
    'SELECT delay, cancellation, diversion, closure FROM notification_preferences WHERE passenger_id = $1',
    [passengerId],
  );
  return rows[0] ?? DEFAULT_PREFERENCES;
}

export async function savePreferences(pool: pg.Pool, passengerId: string, preferences: Preferences): Promise<Preferences> {
  const { rows } = await pool.query<Preferences>(
    `INSERT INTO notification_preferences (id, passenger_id, delay, cancellation, diversion, closure)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (passenger_id) DO UPDATE SET
       delay = EXCLUDED.delay, cancellation = EXCLUDED.cancellation,
       diversion = EXCLUDED.diversion, closure = EXCLUDED.closure, updated_at = now()
     RETURNING delay, cancellation, diversion, closure`,
    [uuidv7(), passengerId, preferences.delay, preferences.cancellation, preferences.diversion, preferences.closure],
  );
  return rows[0];
}

export function preferencesRouter(options: { pool: pg.Pool }): Router {
  const { pool } = options;
  const router = createRouter();

  router.get('/v1/preferences', requireRole('passenger'), async (request, response) => {
    response.json(await getPreferences(pool, request.auth!.accountId));
  });

  router.put('/v1/preferences', requireRole('passenger'), express.json(), async (request, response) => {
    const preferences = parseOrBadRequest(preferencesBody, request.body);
    response.json(await savePreferences(pool, request.auth!.accountId, preferences));
  });

  return router;
}
