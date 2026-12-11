/**
 * `ticketsService.consumeForValidation` (TASK-TP-16, REQ-TP-13, `backend/contracts/tickets.md` §3)
 * against a real PostgreSQL: AC-17 (rules 1 to 7 with an injected clock) and AC-18 (two concurrent
 * transactions on the last right of a single ticket).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import { withTransaction } from '../../src/infra/db.js';
import { ticketsService } from '../../src/modules/tickets/tickets.service.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';

const connectionString = process.env.TEST_DATABASE_URL;
const skip = !connectionString && !process.env.CI ? 'Set TEST_DATABASE_URL to run PostgreSQL integration tests' : false;

// FD-03 seed (migrations/001_ticketing.sql).
const T_SINGLE = '01938a52-7c00-7000-8000-000000000001';
const T_DAY = '01938a52-7c00-7000-8000-000000000002';
const P1 = '01938a70-0000-7000-8000-0000000000a1';
const DAY_MINUTES = 1440;
const T = new Date('2026-12-10T08:00:00.000Z');

let db: TestDatabase;

before(async () => {
  if (skip) return;
  assert.ok(connectionString, 'TEST_DATABASE_URL is required in CI');
  db = await createTestDatabase(connectionString, 'tp16');
});

after(async () => {
  if (skip) return;
  await db?.drop();
});

beforeEach(async () => {
  if (skip) return;
  await db.reset();
});

interface Seed {
  kind: 'journeys' | 'duration';
  journeys?: number;
  status: 'issued' | 'active' | 'exhausted';
  journeysUsed?: number;
  activatedAt?: Date;
  expiresAt?: Date;
}

/** A ticket in a prepared state (AC-17: state prepared directly in the database). */
async function insertTicket(seed: Seed): Promise<string> {
  const purchaseId = randomUUID();
  const ticketId = randomUUID();
  const typeId = seed.kind === 'journeys' ? T_SINGLE : T_DAY;
  await db.pool.query(
    `INSERT INTO ticket_purchases
       (id, passenger_id, idempotency_key, request_hash, ticket_type_id, ticket_type_version,
        amount_cents, currency, payment_method, payment_status)
     VALUES ($1, $2, $3, $4, $5, 1, 200, 'EUR', 'simulated', 'approved')`,
    [purchaseId, P1, `seed-${ticketId}`, 'c'.repeat(64), typeId],
  );
  await db.pool.query(
    `INSERT INTO tickets
       (id, passenger_id, purchase_id, ticket_type_id, ticket_type_version, name, price_paid_cents, currency,
        validity_kind, journeys, duration_minutes, status, journeys_used, activated_at, expires_at, purchased_at)
     VALUES ($1, $2, $3, $4, 1, 'Seed', 200, 'EUR', $5, $6, $7, $8, $9, $10, $11, $12)`,
    [
      ticketId,
      P1,
      purchaseId,
      typeId,
      seed.kind,
      seed.kind === 'journeys' ? (seed.journeys ?? 1) : null,
      seed.kind === 'duration' ? DAY_MINUTES : null,
      seed.status,
      seed.journeysUsed ?? 0,
      seed.activatedAt ?? null,
      seed.expiresAt ?? null,
      new Date(T.getTime() - 86_400_000),
    ],
  );
  return ticketId;
}

async function stored(ticketId: string) {
  const result = await db.pool.query(
    'SELECT status, journeys_used, activated_at, expires_at, updated_at FROM tickets WHERE id = $1',
    [ticketId],
  );
  return result.rows[0];
}

/** Polls until some session of this database waits on a row lock on tickets (no fixed sleep). */
async function waitForLockWaiter(timeoutMs = 5_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const result = await db.pool.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock' AND query ILIKE '%tickets%'`,
    );
    if (result.rows[0]!.n > 0) return;
    await new Promise((resolve) => setImmediate(resolve));
  }
  throw new Error('The second transaction never waited on the ticket row');
}

function consume(ticketId: string, at: Date) {
  return withTransaction(db.pool, (tx) => ticketsService.consumeForValidation(tx, ticketId, at));
}

test('should apply rules 1 to 7 and leave rejected tickets unchanged when consumeForValidation runs with an injected clock (AC-17)', { skip }, async () => {
  const single = await insertTicket({ kind: 'journeys', status: 'issued' });
  const dayIssued = await insertTicket({ kind: 'duration', status: 'issued' });
  const dayActive = await insertTicket({
    kind: 'duration',
    status: 'active',
    journeysUsed: 1,
    activatedAt: new Date(T.getTime() - DAY_MINUTES * 60_000),
    expiresAt: T,
  });
  const exhausted = await insertTicket({ kind: 'journeys', status: 'exhausted', journeysUsed: 1, activatedAt: new Date(T.getTime() - 60_000) });
  const rejectedBefore = { dayActive: await stored(dayActive), exhausted: await stored(exhausted) };

  // Rule 4: single journey issued → exhausted.
  assert.deepEqual(await consume(single, T), {
    outcome: 'accepted',
    ticket: { id: single, status: 'exhausted', journeysUsed: 1, activatedAt: T.toISOString(), expiresAt: null },
  });
  const singleRow = await stored(single);
  assert.equal(singleRow.status, 'exhausted');
  assert.equal(singleRow.journeys_used, 1);
  assert.equal(singleRow.activated_at.getTime(), T.getTime());

  // Rule 6: pass issued → active, expires_at = at + 1440 min.
  const expiresAt = new Date(T.getTime() + DAY_MINUTES * 60_000);
  assert.deepEqual(await consume(dayIssued, T), {
    outcome: 'accepted',
    ticket: { id: dayIssued, status: 'active', journeysUsed: 1, activatedAt: T.toISOString(), expiresAt: expiresAt.toISOString() },
  });
  const dayRow = await stored(dayIssued);
  assert.equal(dayRow.status, 'active');
  assert.equal(dayRow.expires_at.getTime(), expiresAt.getTime());

  // Rule 3 (at = expires_at), rule 2 and rule 1: rejected, nothing written.
  assert.deepEqual(await consume(dayActive, T), { outcome: 'rejected', reason: 'ticket-expired' });
  assert.deepEqual(await consume(exhausted, T), { outcome: 'rejected', reason: 'ticket-exhausted' });
  assert.deepEqual(await consume(randomUUID(), T), { outcome: 'rejected', reason: 'ticket-not-found' });
  assert.deepEqual(await stored(dayActive), rejectedBefore.dayActive);
  assert.deepEqual(await stored(exhausted), rejectedBefore.exhausted);
});

test('should count journeys and keep an unexpired pass active when the ticket is already active (rules 5 and 7, tickets.md §5)', { skip }, async () => {
  const activatedAt = new Date(T.getTime() - 60_000);
  const twoJourneys = await insertTicket({ kind: 'journeys', journeys: 2, status: 'issued' });
  const pass = await insertTicket({
    kind: 'duration',
    status: 'active',
    journeysUsed: 1,
    activatedAt,
    expiresAt: new Date(T.getTime() + 1),
  });

  // Rule 4 with journeys = 2 → active; rule 5 → exhausted when journeys_used reaches journeys.
  const first = await consume(twoJourneys, activatedAt);
  assert.equal(first.outcome === 'accepted' && first.ticket.status, 'active');
  assert.deepEqual(await consume(twoJourneys, T), {
    outcome: 'accepted',
    ticket: { id: twoJourneys, status: 'exhausted', journeysUsed: 2, activatedAt: activatedAt.toISOString(), expiresAt: null },
  });

  // Rule 7: at < expires_at → accepted, journeys_used + 1, activation unchanged.
  assert.deepEqual(await consume(pass, T), {
    outcome: 'accepted',
    ticket: {
      id: pass,
      status: 'active',
      journeysUsed: 2,
      activatedAt: activatedAt.toISOString(),
      expiresAt: new Date(T.getTime() + 1).toISOString(),
    },
  });
});

test('should accept exactly one of two concurrent transactions on the last journey of a single ticket (AC-18)', { skip }, async () => {
  const single = await insertTicket({ kind: 'journeys', status: 'issued' });

  // Force the overlap: B starts while A holds the row uncommitted, and A commits only once B waits
  // on a lock. Left to timing, the two transactions often run one after the other.
  let consumedByA!: () => void;
  const aConsumed = new Promise<void>((resolve) => (consumedByA = resolve));
  const a = withTransaction(db.pool, async (tx) => {
    const result = await ticketsService.consumeForValidation(tx, single, T);
    consumedByA();
    await waitForLockWaiter();
    return result;
  });
  await aConsumed;
  const b = consume(single, T);
  const results = await Promise.all([a, b]);

  const outcomes = results.map((result) => (result.outcome === 'accepted' ? 'accepted' : result.reason)).sort();
  assert.deepEqual(outcomes, ['accepted', 'ticket-exhausted']);
  assert.equal((await stored(single)).journeys_used, 1);
});
