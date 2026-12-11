import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createCatalogueRepository } from '../../src/modules/network/network-catalog.repository.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';

const connectionString = process.env.TEST_DATABASE_URL;
const skip = !connectionString && !process.env.CI ? 'Set TEST_DATABASE_URL to run PostgreSQL integration tests' : false;
const fixedUuid = (suffix: number) => `01900000-0000-7000-8000-${String(suffix).padStart(12, '0')}`;
const lineWithPatterns = fixedUuid(101);
const firstStop = fixedUuid(201);
const secondStop = fixedUuid(202);

let db: TestDatabase | undefined;
let catalogue: ReturnType<typeof createCatalogueRepository>;

before(async () => {
  if (skip) return;
  assert.ok(connectionString, 'TEST_DATABASE_URL is required in CI');
  db = await createTestDatabase(connectionString, 'catalogue_ordering');
  const { pool } = db;
  catalogue = createCatalogueRepository(pool);

  await pool.query(`
    INSERT INTO lines (id, source_code, name, line_type)
    VALUES ($1, 'U3', 'A', 'urban'), ($2, 'U1', 'Z', 'urban'), ($3, 'U2', 'M', 'urban')
  `, [lineWithPatterns, fixedUuid(102), fixedUuid(103)]);
  await pool.query(`
    INSERT INTO stops (id, source_stop_id, source_code, name)
    VALUES ($1, '3', 'stop03', 'A'), ($2, '1', 'stop01', 'Z'), ($3, '2', 'stop02', 'M')
  `, [firstStop, secondStop, fixedUuid(203)]);
  await pool.query(`
    INSERT INTO line_stops (id, line_id, stop_id, direction, pattern_no, position)
    VALUES ($1, $5, $6, 'S-P', 1, 1),
           ($2, $5, $6, 'P-S', 2, 1),
           ($3, $5, $6, 'P-S', 1, 2),
           ($4, $5, $7, 'P-S', 1, 1)
  `, [fixedUuid(301), fixedUuid(302), fixedUuid(303), fixedUuid(304), lineWithPatterns, firstStop, secondStop]);
});

after(async () => {
  await db?.drop();
});

test('should list lines in ascending source code order', { skip }, async () => {
  assert.deepEqual((await catalogue.listLines()).map(({ code }) => code), ['U1', 'U2', 'U3']);
});

test('should list stops in ascending source code order', { skip }, async () => {
  assert.deepEqual((await catalogue.listStops()).map(({ code }) => code), ['stop01', 'stop02', 'stop03']);
});

test('should order patterns by direction and number and their stops by position', { skip }, async () => {
  const line = await catalogue.findLine(lineWithPatterns);
  assert.ok(line);
  assert.deepEqual(line.patterns, [
    { direction: 'P-S', patternNo: 1, stopIds: [secondStop, firstStop] },
    { direction: 'P-S', patternNo: 2, stopIds: [firstStop] },
    { direction: 'S-P', patternNo: 1, stopIds: [firstStop] },
  ]);
});
