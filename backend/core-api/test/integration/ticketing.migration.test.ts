import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { after, before, test } from 'node:test';
import { runner } from 'node-pg-migrate';
import pg from 'pg';

// TASK-TP-04: the migration runs on an empty schema created for this file and dropped at the end,
// so the test does not depend on what the shared test database already has.
const connectionString = process.env.TEST_DATABASE_URL;
const skip = !connectionString && !process.env.CI ? 'Set TEST_DATABASE_URL to run PostgreSQL integration tests' : false;
const schema = `tp04_${randomUUID().replaceAll('-', '')}`;
const migrationsDir = fileURLToPath(new URL('../../migrations', import.meta.url));

// FD-03 seed, with the fixed ids that tests and the OpenAPI examples use.
const SINGLE = '01938a52-7c00-7000-8000-000000000001';
const DAY = '01938a52-7c00-7000-8000-000000000002';
const MONTHLY = '01938a52-7c00-7000-8000-000000000003';
const P1 = '01938a70-0000-7000-8000-0000000000a1';
const P2 = '01938a70-0000-7000-8000-0000000000a2';

let client: pg.Client;

before(async () => {
  if (skip) return;
  assert.ok(connectionString, 'TEST_DATABASE_URL is required in CI');

  await runner({
    databaseUrl: connectionString,
    dir: migrationsDir,
    direction: 'up',
    migrationsTable: 'pgmigrations',
    schema,
    createSchema: true,
    // Test files migrate their own schemas in parallel processes; node-pg-migrate takes one advisory
    // lock per database, so wait for it instead of failing (CI failure of PR #44).
    advisoryLockMode: 'wait',
    log: () => undefined,
  });

  client = new pg.Client({ connectionString, options: `-c search_path=${schema}` });
  await client.connect();
});

after(async () => {
  if (skip) return;
  // Drop the schema even when the migration failed in before() and `client` was never opened.
  const cleanup = client ?? new pg.Client({ connectionString });
  if (!client) await cleanup.connect();
  try {
    await cleanup.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
  } finally {
    await cleanup.end();
  }
});

interface PurchaseValues {
  passengerId?: string;
  idempotencyKey?: string;
}

async function insertPurchase(values: PurchaseValues = {}): Promise<string> {
  const id = randomUUID();
  await client.query(
    `INSERT INTO ticket_purchases
       (id, passenger_id, idempotency_key, request_hash, ticket_type_id, ticket_type_version,
        amount_cents, currency, payment_method, payment_status)
     VALUES ($1, $2, $3, $4, $5, 1, 200, 'EUR', 'simulated', 'approved')`,
    [id, values.passengerId ?? P1, values.idempotencyKey ?? `key-${randomUUID()}`, 'a'.repeat(64), SINGLE],
  );
  return id;
}

interface TicketValues {
  validityKind?: 'journeys' | 'duration';
  journeys?: number | null;
  durationMinutes?: number | null;
  status?: string;
  journeysUsed?: number;
  activatedAt?: string | null;
  expiresAt?: string | null;
}

async function insertTicket(values: TicketValues = {}): Promise<void> {
  const purchaseId = await insertPurchase();
  const validityKind = values.validityKind ?? 'journeys';
  await client.query(
    `INSERT INTO tickets
       (id, passenger_id, purchase_id, ticket_type_id, ticket_type_version, name, price_paid_cents, currency,
        validity_kind, journeys, duration_minutes, status, journeys_used, activated_at, expires_at, purchased_at)
     VALUES ($1, $2, $3, $4, 1, 'Viagem simples', 200, 'EUR', $5, $6, $7, $8, $9, $10, $11, now())`,
    [
      randomUUID(),
      P1,
      purchaseId,
      validityKind === 'journeys' ? SINGLE : DAY,
      validityKind,
      values.journeys !== undefined ? values.journeys : validityKind === 'journeys' ? 1 : null,
      values.durationMinutes !== undefined ? values.durationMinutes : validityKind === 'duration' ? 1440 : null,
      values.status ?? 'issued',
      values.journeysUsed ?? 0,
      values.activatedAt ?? null,
      values.expiresAt ?? null,
    ],
  );
}

function sqlState(code: string) {
  return (error: unknown) => {
    assert.equal((error as { code?: string }).code, code, `expected SQLSTATE ${code}, got ${String(error)}`);
    return true;
  };
}

test('should create the three ticketing tables when the migration runs on an empty schema', { skip }, async () => {
  const result = await client.query<{ table_name: string }>(
    `SELECT table_name FROM information_schema.tables WHERE table_schema = $1 ORDER BY table_name`,
    [schema],
  );

  assert.deepEqual(
    // Later migrations add other tables (TASK-ACC-06, TASK-VAL-03 creates ticket_validations): only the ticketing ones are checked here.
    result.rows.map((row) => row.table_name).filter((name) => name.startsWith('ticket') && name !== 'ticket_validations'),
    ['ticket_purchases', 'ticket_types', 'tickets'],
  );
});

test('should seed exactly the three FD-03 ticket types, on sale at version 1', { skip }, async () => {
  const result = await client.query(
    `SELECT id, code, name, price_cents, currency, validity_kind, journeys, duration_minutes, on_sale, version
       FROM ticket_types ORDER BY price_cents`,
  );

  assert.deepEqual(result.rows, [
    { id: SINGLE, code: 'single', name: 'Viagem simples', price_cents: 200, currency: 'EUR', validity_kind: 'journeys', journeys: 1, duration_minutes: null, on_sale: true, version: 1 },
    { id: DAY, code: 'day', name: 'Passe diário', price_cents: 550, currency: 'EUR', validity_kind: 'duration', journeys: null, duration_minutes: 1440, on_sale: true, version: 1 },
    { id: MONTHLY, code: 'monthly', name: 'Passe mensal', price_cents: 3000, currency: 'EUR', validity_kind: 'duration', journeys: null, duration_minutes: 43200, on_sale: true, version: 1 },
  ]);
});

test('should reject a second purchase with the same passenger and idempotency key (unique_violation)', { skip }, async () => {
  await insertPurchase({ passengerId: P1, idempotencyKey: 'purchase-k1' });

  await assert.rejects(insertPurchase({ passengerId: P1, idempotencyKey: 'purchase-k1' }), sqlState('23505'));
});

test('should accept the same idempotency key for different passengers (FD-05)', { skip }, async () => {
  await insertPurchase({ passengerId: P1, idempotencyKey: 'purchase-k5' });

  await insertPurchase({ passengerId: P2, idempotencyKey: 'purchase-k5' });
});

test('should accept an issued ticket and an activated pass that respect the lifecycle', { skip }, async () => {
  await insertTicket();
  await insertTicket({
    validityKind: 'duration',
    status: 'active',
    journeysUsed: 1,
    activatedAt: '2026-12-09T08:00:00Z',
    expiresAt: '2026-12-10T08:00:00Z',
  });
});

test('should reject storing the status expired (check_violation, FD-09)', { skip }, async () => {
  await assert.rejects(
    insertTicket({ validityKind: 'duration', status: 'expired', journeysUsed: 1, activatedAt: '2026-12-09T08:00:00Z', expiresAt: '2026-12-10T08:00:00Z' }),
    sqlState('23514'),
  );
});

test('should reject tickets that break the DV-01 lifecycle constraints (check_violation)', { skip }, async () => {
  const cases: Array<[string, TicketValues]> = [
    ['issued with activated_at', { activatedAt: '2026-12-09T08:00:00Z' }],
    ['active without activated_at', { status: 'active', journeysUsed: 1 }],
    ['more journeys used than allowed', { status: 'exhausted', journeysUsed: 2, activatedAt: '2026-12-09T08:00:00Z' }],
    ['negative journeys used', { journeysUsed: -1 }],
    ['activated pass without expires_at', { validityKind: 'duration', status: 'active', journeysUsed: 1, activatedAt: '2026-12-09T08:00:00Z' }],
    ['journeys ticket with expires_at', { status: 'active', journeysUsed: 0, activatedAt: '2026-12-09T08:00:00Z', expiresAt: '2026-12-10T08:00:00Z', journeys: 2 }],
  ];

  for (const [label, values] of cases) {
    await assert.rejects(insertTicket(values), sqlState('23514'), label);
  }
});

test('should reject a ticket type whose validity rule is inconsistent (check_violation)', { skip }, async () => {
  await assert.rejects(
    client.query(
      `INSERT INTO ticket_types (id, code, name, description, price_cents, currency, validity_kind, journeys, duration_minutes, on_sale, version)
       VALUES ($1, 'broken', 'Inválido', '-', 100, 'EUR', 'journeys', NULL, 60, true, 1)`,
      [randomUUID()],
    ),
    sqlState('23514'),
  );
});
