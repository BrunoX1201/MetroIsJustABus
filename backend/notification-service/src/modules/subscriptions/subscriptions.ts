/**
 * Subscriptions (TASK-NOT-06): REQ-NOT-01, REQ-NOT-02, REQ-NOT-04; FD-02..FD-05; DD-02.
 * Routes → service → repository in one file: the module is small.
 */
import { createHash } from 'node:crypto';
import express, { type Router } from 'express';
import { createRouter, requireRole } from '@metro/shared/auth';
import type pg from 'pg';
import { v7 as uuidv7 } from 'uuid';
import { z } from 'zod';
import { withTransaction, type Tx } from '../../infra/db.js';
import { alreadySubscribed, badRequest, idempotencyKeyReused, notFound } from '../../http/problem.js';
import { parseOrBadRequest, UUID } from '../../http/validation.js';

// --- schemas -----------------------------------------------------------------------------------

export const TARGET_TYPES = ['line', 'stop', 'trip'] as const;

/** Strict: unknown fields such as `passengerId` are rejected (REQ-NOT-04, AC-05). */
const createSubscriptionBody = z.strictObject({
  targetType: z.enum(TARGET_TYPES),
  targetId: z.string().regex(UUID).transform((id) => id.toLowerCase()),
});
type CreateSubscription = z.output<typeof createSubscriptionBody>;

/** FD-04: 8 to 128 characters of [A-Za-z0-9_-]. */
const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{8,128}$/;

export interface Subscription {
  id: string;
  targetType: (typeof TARGET_TYPES)[number];
  targetId: string;
  createdAt: string;
}

// --- repository ---------------------------------------------------------------------------------

interface SubscriptionRow {
  id: string;
  target_type: Subscription['targetType'];
  target_id: string;
  request_hash: string;
  created_at: Date;
}

const toSubscription = (row: SubscriptionRow): Subscription => ({
  id: row.id,
  targetType: row.target_type,
  targetId: row.target_id,
  createdAt: row.created_at.toISOString(),
});

async function findByKey(tx: Tx, passengerId: string, key: string): Promise<SubscriptionRow | undefined> {
  const { rows } = await tx.query<SubscriptionRow>(
    `SELECT id, target_type, target_id, request_hash, created_at
     FROM subscriptions WHERE passenger_id = $1 AND idempotency_key = $2`,
    [passengerId, key],
  );
  return rows[0];
}

/** Inserts unless a unique constraint (key or active target) already holds a row. */
async function insertIfFree(
  tx: Tx,
  values: { passengerId: string; key: string; hash: string; body: CreateSubscription },
): Promise<SubscriptionRow | undefined> {
  const { rows } = await tx.query<SubscriptionRow>(
    `INSERT INTO subscriptions (id, passenger_id, target_type, target_id, idempotency_key, request_hash)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT DO NOTHING
     RETURNING id, target_type, target_id, request_hash, created_at`,
    [uuidv7(), values.passengerId, values.body.targetType, values.body.targetId, values.key, values.hash],
  );
  return rows[0];
}

// --- service ------------------------------------------------------------------------------------

/** SHA-256 of the canonical JSON (sorted keys) of the validated body (design §3). */
export function requestHash(body: Record<string, unknown>): string {
  const canonical = JSON.stringify(Object.fromEntries(Object.entries(body).sort(([a], [b]) => a.localeCompare(b))));
  return createHash('sha256').update(canonical).digest('hex');
}

export type CreateResult = { subscription: Subscription; replayed: boolean };

/** DD-02: replay by key, else insert; a conflict on the active target is `409 already-subscribed`. */
export async function createSubscription(
  pool: pg.Pool,
  passengerId: string,
  key: string,
  body: CreateSubscription,
): Promise<CreateResult> {
  const hash = requestHash(body);

  return withTransaction(pool, async (tx) => {
    const replay = (row: SubscriptionRow): CreateResult => {
      if (row.request_hash !== hash) throw idempotencyKeyReused();
      return { subscription: toSubscription(row), replayed: true };
    };

    const existing = await findByKey(tx, passengerId, key);
    if (existing) return replay(existing);

    const inserted = await insertIfFree(tx, { passengerId, key, hash, body });
    if (inserted) return { subscription: toSubscription(inserted), replayed: false };

    // Not inserted: a concurrent request with the same key committed first, or the target is active.
    const concurrent = await findByKey(tx, passengerId, key);
    if (concurrent) return replay(concurrent);
    throw alreadySubscribed();
  });
}

export async function listSubscriptions(pool: pg.Pool, passengerId: string): Promise<Subscription[]> {
  const { rows } = await pool.query<SubscriptionRow>(
    `SELECT id, target_type, target_id, request_hash, created_at
     FROM subscriptions WHERE passenger_id = $1 AND cancelled_at IS NULL
     ORDER BY created_at, id`,
    [passengerId],
  );
  return rows.map(toSubscription);
}

/** FD-05: marks the subscription as cancelled; unknown, already cancelled or another passenger's → 404. */
export async function cancelSubscription(pool: pg.Pool, passengerId: string, id: string): Promise<void> {
  const { rowCount } = await pool.query(
    `UPDATE subscriptions SET cancelled_at = now(), updated_at = now()
     WHERE id = $1 AND passenger_id = $2 AND cancelled_at IS NULL`,
    [id, passengerId],
  );
  if (rowCount !== 1) throw notFound('Subscription not found.');
}

// --- routes -------------------------------------------------------------------------------------

export function subscriptionsRouter(options: { pool: pg.Pool }): Router {
  const { pool } = options;
  const router = createRouter();

  router.post('/v1/subscriptions', requireRole('passenger'), express.json(), async (request, response) => {
    const key = request.header('Idempotency-Key');
    if (key === undefined || !IDEMPOTENCY_KEY.test(key)) {
      throw badRequest('Idempotency-Key is required: 8 to 128 characters of A-Z, a-z, 0-9, "_" and "-".');
    }
    const body = parseOrBadRequest(createSubscriptionBody, request.body);
    const { subscription, replayed } = await createSubscription(pool, request.auth!.accountId, key, body);
    if (replayed) response.setHeader('Idempotency-Replayed', 'true');
    response.status(201).json(subscription);
  });

  router.get('/v1/subscriptions', requireRole('passenger'), async (request, response) => {
    response.json({ items: await listSubscriptions(pool, request.auth!.accountId) });
  });

  router.delete('/v1/subscriptions/:subscriptionId', requireRole('passenger'), async (request, response) => {
    const id = String(request.params.subscriptionId);
    if (!UUID.test(id)) throw badRequest('subscriptionId must be a UUID.');
    await cancelSubscription(pool, request.auth!.accountId, id.toLowerCase());
    response.status(204).end();
  });

  return router;
}
