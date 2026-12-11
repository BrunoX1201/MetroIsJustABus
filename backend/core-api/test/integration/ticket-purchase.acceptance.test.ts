/**
 * Acceptance tests of `ticket-purchase` (TASK-TP-05): one test per AC of
 * `.ai/sdd/specs/ticket-purchase/requirements.md` §7 (AC-01 to AC-16), through the HTTP API with a
 * real PostgreSQL. AC-11 is from TASK-TP-12 and AC-12 from TASK-TP-11.
 *
 * Paths are the ones the core-api mounts (`/v1/...`); the browser reaches them under `/api`.
 */
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { after, before, beforeEach, test } from 'node:test';
import { configureAuth } from '@metro/shared/auth';
import { createPool } from '../../src/infra/db.js';
import { signTestToken } from '../support/auth.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';

// The secret must exist before the app reads it (auth-token.md §3: read once at startup).
process.env.AUTH_JWT_SECRET ??= randomBytes(32).toString('hex');
// index.ts does this at startup (TASK-ACC-05); tests that build the app with createApp do it here.
configureAuth({ jwtSecret: process.env.AUTH_JWT_SECRET });

const connectionString = process.env.TEST_DATABASE_URL;
const skip = !connectionString && !process.env.CI ? 'Set TEST_DATABASE_URL to run PostgreSQL integration tests' : false;

// FD-03 seed (migrations/001_ticketing.sql).
const T_SINGLE = '01938a52-7c00-7000-8000-000000000001';
const T_DAY = '01938a52-7c00-7000-8000-000000000002';
// Fictitious passengers (FD-04).
const P1 = '01938a70-0000-7000-8000-0000000000a1';
const P2 = '01938a70-0000-7000-8000-0000000000a2';
// Valid and distinct keys (FD-08).
const K1 = 'purchase-k1';
const K2 = 'purchase-k2';
const K3 = 'purchase-k3';
const K4 = 'purchase-k4';
const K5 = 'purchase-k5';

let db: TestDatabase;
let server: Server;
let baseUrl: string;

before(async () => {
  if (skip) return;
  assert.ok(connectionString, 'TEST_DATABASE_URL is required in CI');
  db = await createTestDatabase(connectionString, 'tp05');

  const { createApp } = await import('../../src/app.js');
  server = createApp({ pool: db.pool }).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Invalid test address');
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  if (skip) return;
  if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  await db?.drop();
});

beforeEach(async () => {
  if (skip) return;
  await db.reset();
});

// ---------------------------------------------------------------------------------------------
// Helpers

const tokens = new Map<string, string>();

async function tokenFor(sub: string, role = 'passenger'): Promise<string> {
  const cacheKey = `${sub}:${role}`;
  if (!tokens.has(cacheKey)) tokens.set(cacheKey, await signTestToken({ sub, role }));
  return tokens.get(cacheKey)!;
}

interface ApiResponse {
  status: number;
  headers: Headers;
  // Untyped JSON on purpose: the assertions are what check its shape against the AC.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any;
}

async function call(
  method: string,
  path: string,
  options: { token?: string; key?: string; body?: unknown; url?: string } = {},
): Promise<ApiResponse> {
  const headers: Record<string, string> = {};
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  if (options.key !== undefined) headers['idempotency-key'] = options.key;
  if (options.body !== undefined) headers['content-type'] = 'application/json';

  const response = await fetch(`${options.url ?? baseUrl}${path}`, {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const text = await response.text();
  let body: unknown = text;
  try {
    body = text ? JSON.parse(text) : undefined;
  } catch {
    // keep the raw text: a non-JSON body fails the assertions that read it
  }
  return { status: response.status, headers: response.headers, body };
}

async function purchase(passenger: string, key: string, ticketTypeId = T_SINGLE): Promise<ApiResponse> {
  return call('POST', '/v1/ticket-purchases', { token: await tokenFor(passenger), key, body: { ticketTypeId } });
}

async function wallet(passenger: string): Promise<ApiResponse> {
  return call('GET', '/v1/me/tickets', { token: await tokenFor(passenger) });
}

async function countTickets(passenger?: string): Promise<number> {
  const result = passenger
    ? await db.pool.query<{ n: number }>('SELECT count(*)::int AS n FROM tickets WHERE passenger_id = $1', [passenger])
    : await db.pool.query<{ n: number }>('SELECT count(*)::int AS n FROM tickets');
  return result.rows[0]!.n;
}

async function countPurchases(passenger: string): Promise<number> {
  const result = await db.pool.query<{ n: number }>(
    'SELECT count(*)::int AS n FROM ticket_purchases WHERE passenger_id = $1',
    [passenger],
  );
  return result.rows[0]!.n;
}

function assertProblem(response: ApiResponse, status: number, message: string): void {
  assert.equal(response.status, status, `${message}: expected ${status}, got ${response.status}`);
  assert.match(response.headers.get('content-type') ?? '', /^application\/problem\+json/, `${message}: Problem Details`);
}

// ---------------------------------------------------------------------------------------------
// Acceptance criteria

/**
 * Red phase kept visible without breaking the pipeline: a test marked `todo` still runs and shows
 * its failure, but does not fail `npm test`. Each task removes the mark of the AC it makes pass
 * (tasks.md, "Concluída quando…"); assertions are never changed. Recorded in validation.md.
 */
const pendingUntil: Record<string, string | undefined> = {
  'AC-01': undefined, // green in TASK-TP-07
  'AC-02': undefined, // green in TASK-TP-09
  'AC-03': undefined, // green in TASK-TP-08
  'AC-04': undefined, // green in TASK-TP-08
  'AC-05': undefined, // green in TASK-TP-08
  'AC-06': undefined, // green in TASK-TP-08
  'AC-07': undefined, // green in TASK-TP-08
  'AC-08': undefined, // green in TASK-TP-06
  'AC-09': undefined, // green in TASK-TP-08
  'AC-10': undefined, // green in TASK-TP-09
  'AC-11': undefined, // TASK-TP-12: passed on its first run (snapshot already in TASK-TP-08)
  'AC-12': undefined, // TASK-TP-11: passed on its first run (503 mapping already in TASK-TP-08/ACC-07)
  'AC-13': undefined, // green in TASK-TP-08
  'AC-14': undefined, // green in TASK-TP-08
  'AC-15': undefined, // green in TASK-TP-06
  'AC-16': undefined, // green in TASK-TP-09
};

function options(ac: string) {
  return { skip, todo: pendingUntil[ac] ? `pending ${pendingUntil[ac]}` : false };
}

test('should list the three ticket types on sale to a client without a token (AC-01)', options('AC-01'), async () => {
  const response = await call('GET', '/v1/ticket-types');

  assert.equal(response.status, 200);
  assert.equal(response.body?.items?.length, 3);
  for (const type of response.body.items) {
    assert.equal(Number.isInteger(type.priceCents), true, 'priceCents is integer cents');
    assert.equal(type.currency, 'EUR');
    assert.ok(type.validity && ['journeys', 'duration'].includes(type.validity.kind), 'validity');
    assert.equal(Number.isInteger(type.version), true, 'version');
  }
});

test('should issue one ticket, show it in the wallet and record one simulated purchase when P1 buys with K1 (AC-02)', options('AC-02'), async () => {
  const response = await purchase(P1, K1);

  assert.equal(response.status, 201);
  const ticket = response.body?.ticket;
  assert.ok(ticket, 'response has a ticket');
  assert.equal(ticket.status, 'issued');
  assert.equal(ticket.ticketTypeVersion, 1);
  assert.equal(ticket.pricePaidCents, 200);
  assert.equal(ticket.currency, 'EUR');
  assert.deepEqual(ticket.validity, { kind: 'journeys', journeys: 1 });
  assert.match(ticket.purchasedAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/, 'purchasedAt in UTC');

  const list = await wallet(P1);
  assert.equal(list.status, 200);
  assert.deepEqual(list.body.items.map((item: { id: string }) => item.id), [ticket.id]);

  const purchases = await db.pool.query('SELECT payment_method FROM ticket_purchases WHERE passenger_id = $1', [P1]);
  assert.deepEqual(purchases.rows, [{ payment_method: 'simulated' }]);
});

test('should return the original body with Idempotency-Replayed when P1 repeats the purchase with K1 (AC-03)', options('AC-03'), async () => {
  const original = await purchase(P1, K1);
  assert.equal(original.status, 201);

  const replay = await purchase(P1, K1);

  assert.equal(replay.status, 201);
  assert.deepEqual(replay.body, original.body);
  assert.equal(replay.headers.get('idempotency-replayed'), 'true');
  assert.equal(await countTickets(P1), 1);
  assert.equal(await countPurchases(P1), 1);
});

test('should reject K1 reused with another ticket type with 409 when P1 already bought with K1 (AC-04)', options('AC-04'), async () => {
  assert.equal((await purchase(P1, K1)).status, 201);

  const response = await purchase(P1, K1, T_DAY);

  assertProblem(response, 409, 'key reused');
  assert.match(String(response.body?.type), /idempotency-key-reused$/);
  assert.equal(await countTickets(P1), 1);
});

test('should issue a second ticket when P1 buys again with a new key K2 (AC-05)', options('AC-05'), async () => {
  const first = await purchase(P1, K1);
  assert.equal(first.status, 201);

  const second = await purchase(P1, K2);

  assert.equal(second.status, 201);
  assert.notEqual(second.body?.ticket?.id, first.body?.ticket?.id);
  assert.equal(await countTickets(P1), 2);
});

test('should issue exactly one ticket when two identical requests with K3 arrive at the same time (AC-06)', options('AC-06'), async () => {
  const [a, b] = await Promise.all([purchase(P1, K3), purchase(P1, K3)]);

  assert.equal(a.status, 201);
  assert.equal(b.status, 201);
  assert.ok(a.body?.ticket?.id, 'first response has a ticket');
  assert.equal(b.body?.ticket?.id, a.body.ticket.id);
  assert.equal(await countTickets(P1), 1);
});

test('should reject with 400 and create nothing when the Idempotency-Key is missing or too short (AC-07)', options('AC-07'), async () => {
  const token = await tokenFor(P1);
  const missing = await call('POST', '/v1/ticket-purchases', { token, body: { ticketTypeId: T_SINGLE } });
  const short = await call('POST', '/v1/ticket-purchases', { token, key: 'abc', body: { ticketTypeId: T_SINGLE } });

  assertProblem(missing, 400, 'missing key');
  assertProblem(short, 400, 'three-character key');
  assert.equal(await countTickets(), 0);
});

test('should reject with 401 and create nothing when the token is missing, wrongly signed or expired (AC-08)', options('AC-08'), async () => {
  const body = { ticketTypeId: T_SINGLE };
  const wrongSignature = await signTestToken({ sub: P1, role: 'passenger', secret: randomBytes(32).toString('hex') });
  const expired = await signTestToken({ sub: P1, role: 'passenger', expiresInSeconds: -60 });

  const responses = {
    'no token': await call('POST', '/v1/ticket-purchases', { key: K1, body }),
    'wrong signature': await call('POST', '/v1/ticket-purchases', { token: wrongSignature, key: K1, body }),
    expired: await call('POST', '/v1/ticket-purchases', { token: expired, key: K1, body }),
  };

  for (const [label, response] of Object.entries(responses)) assertProblem(response, 401, label);
  assert.equal(await countTickets(), 0);
});

test('should reject with 422 and create nothing when the ticket type does not exist or is not on sale (AC-09)', options('AC-09'), async () => {
  await db.pool.query('UPDATE ticket_types SET on_sale = false WHERE id = $1', [T_DAY]);

  const unknown = await purchase(P1, K1, randomUUID());
  const notOnSale = await purchase(P1, K2, T_DAY);

  assertProblem(unknown, 422, 'unknown type');
  assertProblem(notOnSale, 422, 'type not on sale');
  assert.equal(await countTickets(), 0);
});

test("should hide P1's tickets from P2 when P2 lists the wallet or asks for P1's ticket (AC-10)", options('AC-10'), async () => {
  const bought = await purchase(P1, K1);
  assert.equal(bought.status, 201);

  const list = await wallet(P2);
  const detail = await call('GET', `/v1/me/tickets/${bought.body.ticket.id}`, { token: await tokenFor(P2) });

  assert.equal(list.status, 200);
  assert.deepEqual(list.body.items, []);
  assertProblem(detail, 404, "P2 asking for P1's ticket");
});

test('should keep version 1 and 200 cents on the bought ticket and charge 250 with version 2 after T_single changes (AC-11)', options('AC-11'), async () => {
  const bought = await purchase(P1, K1);
  assert.equal(bought.status, 201);
  try {
    // Catalogue management is out of scope: the AC changes the type directly in the database.
    await db.pool.query('UPDATE ticket_types SET version = 2, price_cents = 250 WHERE id = $1', [T_SINGLE]);

    const detail = await call('GET', `/v1/me/tickets/${bought.body.ticket.id}`, { token: await tokenFor(P1) });
    assert.equal(detail.status, 200);
    assert.equal(detail.body.ticketTypeVersion, 1);
    assert.equal(detail.body.pricePaidCents, 200);

    const second = await purchase(P1, K2);
    assert.equal(second.status, 201);
    assert.equal(second.body?.ticket?.ticketTypeVersion, 2);
    assert.equal(second.body?.ticket?.pricePaidCents, 250);
  } finally {
    // reset() does not restore the seed's price and version; the other tests expect them.
    await db.pool.query('UPDATE ticket_types SET version = 1, price_cents = 200 WHERE id = $1', [T_SINGLE]);
  }
});

test('should answer 503 with Retry-After while the database is unreachable and then complete the purchase with K4 once (AC-12)', options('AC-12'), async () => {
  // The database "down": the same app over a pool that points to a closed port (tasks.md, TASK-TP-11).
  const { createApp } = await import('../../src/app.js');
  const deadPool = createPool({ connectionString: 'postgres://metro_core:metro_core_dev@127.0.0.1:1/metro_core' });
  const down = createApp({ pool: deadPool }).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => down.once('listening', resolve));
  const address = down.address();
  if (!address || typeof address === 'string') throw new Error('Invalid test address');
  const body = { ticketTypeId: T_SINGLE };
  try {
    const started = performance.now();
    const failed = await call('POST', '/v1/ticket-purchases', { token: await tokenFor(P1), key: K4, body, url: `http://127.0.0.1:${address.port}` });
    const elapsedMs = performance.now() - started;

    assertProblem(failed, 503, 'database unreachable');
    assert.ok(Number(failed.headers.get('retry-after')) >= 1, 'Retry-After');
    assert.ok(elapsedMs < 5_000, `the failed request took ${Math.round(elapsedMs)} ms (limit 5000 ms)`);
  } finally {
    await new Promise<void>((resolve) => down.close(() => resolve()));
    await deadPool.end();
  }

  // The database is back: the app on the live pool.
  const retried = await purchase(P1, K4);

  assert.equal(retried.status, 201);
  assert.equal(retried.headers.get('idempotency-replayed'), null);
  assert.equal(await countTickets(P1), 1);
});

test('should issue one ticket to each passenger when P1 and P2 use the same key K5 (AC-13)', options('AC-13'), async () => {
  const p1 = await purchase(P1, K5);
  const p2 = await purchase(P2, K5);

  assert.equal(p1.status, 201);
  assert.equal(p2.status, 201);
  assert.notEqual(p2.body?.ticket?.id, p1.body?.ticket?.id);
  assert.equal(await countTickets(), 2);
});

test('should replay the original purchase instead of 422 when the type left sale after the purchase with K1 (AC-14)', options('AC-14'), async () => {
  const original = await purchase(P1, K1);
  assert.equal(original.status, 201);
  await db.pool.query('UPDATE ticket_types SET on_sale = false WHERE id = $1', [T_SINGLE]);

  const replay = await purchase(P1, K1);

  assert.equal(replay.status, 201);
  assert.deepEqual(replay.body, original.body);
  assert.equal(replay.headers.get('idempotency-replayed'), 'true');
});

test('should reject with 403 and create nothing when a valid token has a role other than passenger (AC-15)', options('AC-15'), async () => {
  const response = await call('POST', '/v1/ticket-purchases', {
    token: await tokenFor(P1, 'staff'),
    key: K1,
    body: { ticketTypeId: T_SINGLE },
  });

  assertProblem(response, 403, 'staff token');
  assert.equal(await countTickets(), 0);
});

test('should show an expired pass as expired and keep it active in the database when P1 reads the wallet (AC-16)', options('AC-16'), async () => {
  const now = Date.now();
  const expiredPass = await insertActiveDayPass(P1, new Date(now - 60_000));
  const validPass = await insertActiveDayPass(P1, new Date(now + 3_600_000));

  const list = await wallet(P1);
  assert.equal(list.status, 200);
  const byId = new Map(list.body.items.map((item: { id: string }) => [item.id, item]));

  for (const [pass, status] of [[expiredPass, 'expired'], [validPass, 'active']] as const) {
    const listed = byId.get(pass.id) as { status: string; expiresAt: string } | undefined;
    assert.equal(listed?.status, status, `wallet status of the ${status} pass`);
    assert.equal(new Date(listed.expiresAt).getTime(), pass.expiresAt.getTime(), 'wallet expiresAt is the stored one');

    const detail = await call('GET', `/v1/me/tickets/${pass.id}`, { token: await tokenFor(P1) });
    assert.equal(detail.status, 200);
    assert.equal(detail.body.status, status, `detail status of the ${status} pass`);
    assert.equal(new Date(detail.body.expiresAt).getTime(), pass.expiresAt.getTime(), 'detail expiresAt is the stored one');
  }

  const stored = await db.pool.query('SELECT status FROM tickets WHERE passenger_id = $1 ORDER BY status', [P1]);
  assert.deepEqual(stored.rows, [{ status: 'active' }, { status: 'active' }]);
});

// Not an AC: the completion condition of TASK-TP-09 (tasks.md) and the 400 of the OpenAPI.
test('should page 25 tickets as 20 with a cursor and then 5 with a null cursor when P1 reads the wallet (TASK-TP-09)', { skip }, async () => {
  for (let i = 0; i < 25; i++) assert.equal((await purchase(P1, `wallet-key-${i}`)).status, 201);
  const token = await tokenFor(P1);

  const first = await call('GET', '/v1/me/tickets', { token });
  assert.equal(first.status, 200);
  assert.equal(first.body.items.length, 20);
  assert.equal(typeof first.body.nextCursor, 'string');

  const second = await call('GET', `/v1/me/tickets?cursor=${encodeURIComponent(first.body.nextCursor)}`, { token });
  assert.equal(second.status, 200);
  assert.equal(second.body.items.length, 5);
  assert.equal(second.body.nextCursor, null);

  const ids = [...first.body.items, ...second.body.items].map((item: { id: string }) => item.id);
  assert.equal(new Set(ids).size, 25, 'no ticket repeated or lost across pages');
  const stored = await db.pool.query('SELECT id FROM tickets WHERE passenger_id = $1 ORDER BY purchased_at DESC, id DESC', [P1]);
  assert.deepEqual(ids, stored.rows.map((row: { id: string }) => row.id), 'newest purchase first');

  for (const query of ['limit=0', 'limit=101', 'limit=abc', 'cursor=not-a-cursor']) {
    assertProblem(await call('GET', `/v1/me/tickets?${query}`, { token }), 400, query);
  }
});

/** A day pass already activated by a validation (state prepared in the database, as AC-16 says). */
async function insertActiveDayPass(passenger: string, expiresAt: Date): Promise<{ id: string; expiresAt: Date }> {
  const purchaseId = randomUUID();
  const ticketId = randomUUID();
  const activatedAt = new Date(expiresAt.getTime() - 1440 * 60_000);

  await db.pool.query(
    `INSERT INTO ticket_purchases
       (id, passenger_id, idempotency_key, request_hash, ticket_type_id, ticket_type_version,
        amount_cents, currency, payment_method, payment_status)
     VALUES ($1, $2, $3, $4, $5, 1, 550, 'EUR', 'simulated', 'approved')`,
    [purchaseId, passenger, `seed-${ticketId}`, 'b'.repeat(64), T_DAY],
  );
  await db.pool.query(
    `INSERT INTO tickets
       (id, passenger_id, purchase_id, ticket_type_id, ticket_type_version, name, price_paid_cents, currency,
        validity_kind, journeys, duration_minutes, status, journeys_used, activated_at, expires_at, purchased_at)
     VALUES ($1, $2, $3, $4, 1, 'Passe diário', 550, 'EUR', 'duration', NULL, 1440, 'active', 1, $5, $6, $7)`,
    [ticketId, passenger, purchaseId, T_DAY, activatedAt, expiresAt, new Date(activatedAt.getTime() - 3_600_000)],
  );
  return { id: ticketId, expiresAt };
}

// Review of PR #66 (Gonçalo): the key committed by a concurrent request must win over the
// on-sale rule (AC-14, ADR-0009), even when it commits between B's key lookup and B's type lock.
// The test transaction plays request A: it holds the type, waits until B is blocked on it after
// its lookup, then commits A's purchase under K1 and takes the type off sale.
async function raceKeyAgainstTypeLeavingSale(committedBody: { ticketTypeId: string }): Promise<{ b: ApiResponse; stored: unknown }> {
  const stored = { purchaseId: randomUUID(), marker: 'committed by request A' };
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT id FROM ticket_types WHERE id = $1 FOR UPDATE', [T_SINGLE]);
    const pending = purchase(P1, K1, T_SINGLE);
    // Condition wait, not a fixed sleep: B's FOR SHARE is queued behind this transaction.
    for (;;) {
      const waiting = await db.pool.query(
        "SELECT 1 FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND query LIKE '%FOR SHARE%'",
      );
      if (waiting.rowCount) break;
      await new Promise((resolve) => setImmediate(resolve));
    }
    const hash = createHash('sha256').update(JSON.stringify(committedBody)).digest('hex');
    await client.query(
      `INSERT INTO ticket_purchases
         (id, passenger_id, idempotency_key, request_hash, ticket_type_id, ticket_type_version,
          amount_cents, currency, payment_method, payment_status, response_body)
       VALUES ($1, $2, $3, $4, $5, 1, 550, 'EUR', 'simulated', 'approved', $6)`,
      [stored.purchaseId, P1, K1, hash, committedBody.ticketTypeId, stored],
    );
    await client.query('UPDATE ticket_types SET on_sale = false WHERE id = $1', [T_SINGLE]);
    await client.query('COMMIT');
    return { b: await pending, stored };
  } finally {
    client.release();
  }
}

test('should replay instead of 422 when the same request with K1 commits while B waits for the type that then leaves sale (PR #66 review)', { skip }, async () => {
  const { b, stored } = await raceKeyAgainstTypeLeavingSale({ ticketTypeId: T_SINGLE });

  assert.equal(b.status, 201);
  assert.equal(b.headers.get('idempotency-replayed'), 'true');
  assert.deepEqual(b.body, stored);
});

test('should answer 409 instead of 422 when another body with K1 commits while B waits for the type that then leaves sale (PR #66 review)', { skip }, async () => {
  const { b } = await raceKeyAgainstTypeLeavingSale({ ticketTypeId: T_DAY });

  assertProblem(b, 409, 'key committed by another body');
  assert.match(String(b.body?.type), /idempotency-key-reused$/);
});

test('should replay when the same body is sent again with K1 and the ticket type id in upper case (PR #66 review)', { skip }, async () => {
  const original = await purchase(P1, K1, T_SINGLE);
  assert.equal(original.status, 201);

  const replay = await purchase(P1, K1, T_SINGLE.toUpperCase());

  assert.equal(replay.status, 201);
  assert.equal(replay.headers.get('idempotency-replayed'), 'true');
  assert.deepEqual(replay.body, original.body);
});
