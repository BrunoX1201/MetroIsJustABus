import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import type { Server } from 'node:http';
import { after, before, test } from 'node:test';
import { configureAuth } from '@metro/shared/auth';
import { configureProblem } from '@metro/shared/problem';
import { createTestDatabase, type TestDatabase } from '../support/database.js';

const enabled = process.env.NET_CATALOG_RED === '1';
const options = { skip: enabled ? false : 'NET catalogue Red requires NET_CATALOG_RED=1 and NET-07' };
const fixedUuid = (suffix: number) => `01900000-0000-7000-8000-${String(suffix).padStart(12, '0')}`;
const uuidV7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const problemBase = 'https://metroisjustabus.example/problems/';
const lineNotFoundId = '01900000-0000-7000-8000-000000009901';
const stopNotFoundId = '01900000-0000-7000-8000-000000009902';

const lines = ['U1', 'U2', 'U3'].map((code, index) => ({
  id: fixedUuid(101 + index), code, name: code, lineType: 'urban',
}));
const stops = [
  [229, 'cbr_mm048', 'República (desc)'],
  [230, 'cbr_mm047', 'Mercado (desc)'],
  [231, 'cbr_mm045', 'Câmara (desc)'],
  [232, 'cbr_mm032', 'Loja de Cidadão'],
  [233, 'cbr_mm026', 'Portagem'],
  [234, 'cbr_mm025', 'Parque'],
  [235, 'cbr_mm024', 'Colégios'],
  [236, 'cbr_mm023', 'Arregaça'],
  [237, 'cbr_mm022', 'Norton de Matos'],
  [238, 'cbr_mm021', 'São José'],
  [239, 'cbr_mm020', 'Solum'],
  [240, 'cbr_mm019', 'Fernando Namora'],
  [241, 'cbr_mm018', 'Casa Branca'],
  [242, 'cbr_mm017', 'Vale das Flores'],
  [269, 'cbr_mm027', 'Aeminium'],
  [270, 'cbr_mm028', 'Arnado'],
  [271, 'cbr_mm029', 'Açude'],
  [272, 'cbr_mm030', 'Casa do Sal'],
  [273, 'cbr_mm031', 'Coimbra B'],
  [274, 'cbr_mm033', 'Câmara (asc)'],
  [275, 'cbr_mm034', 'Mercado (asc)'],
  [276, 'cbr_mm035', 'República (asc)'],
] as const;
const paths = [
  [101, 'P-S', [273, 272, 271, 270, 269, 233, 234, 235, 236, 237, 238, 239, 240, 241, 242]],
  [101, 'S-P', [242, 241, 240, 239, 238, 237, 236, 235, 234, 233, 269, 270, 271, 272, 273]],
  [102, 'P-S', [229, 230, 231, 232, 233, 234, 235, 236, 237, 238, 239, 240, 241, 242]],
  [102, 'S-P', [242, 241, 240, 239, 238, 237, 236, 235, 234, 233, 232, 274, 275, 276]],
  [103, 'P-S', [273, 272, 271, 270, 232, 274, 275, 276]],
  [103, 'S-P', [229, 230, 231, 232, 270, 271, 272, 273]],
] as const;
const stopByNumber = new Map<number, { id: string; code: string; name: string }>(
  stops.map(([number, code, name]) => [number, { id: fixedUuid(number + 200), code, name }]),
);
const u2 = lines[1];
const loja = { id: fixedUuid(432), code: 'cbr_mm032', name: 'Loja de Cidadão' };

let db: TestDatabase | undefined;
let server: Server | undefined;
let baseUrl: string;

async function prepareCatalogue(database: TestDatabase) {
  const { pool, schema } = database;
  const { rows: existing } = await pool.query<{ table_name: string }>(`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = $1 AND table_type = 'BASE TABLE'
      AND table_name IN ('lines', 'stops', 'line_stops')
    ORDER BY table_name`, [schema]);
  if (existing.length !== 3) throw new Error('NET-07 catalogue migrations are required before running NET catalogue Red');

  await pool.query(`
    INSERT INTO lines (id, source_code, name, line_type)
    SELECT id, code, name, "lineType"
    FROM jsonb_to_recordset($1::jsonb) AS fixture(id uuid, code text, name text, "lineType" text)
  `, [JSON.stringify(lines)]);

  await pool.query(`
    INSERT INTO stops (id, source_stop_id, source_code, name)
    SELECT id, source_stop_id, code, name
    FROM jsonb_to_recordset($1::jsonb) AS fixture(id uuid, source_stop_id text, code text, name text)
  `, [JSON.stringify(stops.map(([number, code, name]) => ({
    id: fixedUuid(200 + number), source_stop_id: String(number), code, name,
  })))]);

  const positions = paths.flatMap(([line, direction, numbers], pathIndex) =>
    numbers.map((number, stopIndex) => ({
      id: fixedUuid(6000 + 100 * (pathIndex + 1) + stopIndex + 1),
      line_id: fixedUuid(line), stop_id: fixedUuid(number + 200),
      direction, pattern_no: 1, position: stopIndex + 1,
    })));
  await pool.query(`
    INSERT INTO line_stops (id, line_id, stop_id, direction, pattern_no, position)
    SELECT id, line_id, stop_id, direction, pattern_no, position
    FROM jsonb_to_recordset($1::jsonb) AS fixture(
      id uuid, line_id uuid, stop_id uuid, direction text, pattern_no integer, position integer
    )
  `, [JSON.stringify(positions)]);

  const { rows: counts } = await pool.query(`
    SELECT (SELECT count(*)::int FROM lines) AS lines,
           (SELECT count(*)::int FROM stops) AS stops,
           (SELECT count(DISTINCT (line_id, direction, pattern_no))::int FROM line_stops) AS patterns,
           (SELECT count(*)::int FROM line_stops) AS positions,
           EXISTS (SELECT 1 FROM lines WHERE id = $1) AS missing_line_present,
           EXISTS (SELECT 1 FROM stops WHERE id = $2) AS missing_stop_present
  `, [lineNotFoundId, stopNotFoundId]);
  assert.deepEqual(counts, [{
    lines: 3, stops: 22, patterns: 6, positions: 74,
    missing_line_present: false, missing_stop_present: false,
  }], 'catalogue Red fixture precondition');
}

before(async () => {
  if (!enabled) return;
  const connectionString = process.env.TEST_DATABASE_URL;
  if (!connectionString) throw new Error('NET catalogue Red requires TEST_DATABASE_URL for disposable PostgreSQL');

  db = await createTestDatabase(connectionString, 'network_catalog');
  await prepareCatalogue(db);
  configureAuth({ jwtSecret: randomBytes(32).toString('hex'), serviceToken: randomBytes(32).toString('hex') });
  configureProblem({ publicPathPrefix: '/api' });

  const { createApp } = await import('../../src/app.js');
  const app = createApp({ pool: db.pool });
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  try {
    if (server?.listening) await new Promise<void>((done, fail) => {
      server?.close((error) => error ? fail(error) : done());
    });
  } finally {
    await db?.drop();
  }
});

function asObject(value: unknown): Record<string, unknown> {
  assert.ok(value && typeof value === 'object' && !Array.isArray(value));
  return value as Record<string, unknown>;
}

function asArray(value: unknown): unknown[] {
  assert.ok(Array.isArray(value));
  return value;
}

function readStop(value: unknown) {
  const { id, code, name } = asObject(value);
  assert.ok(typeof id === 'string' && uuidV7.test(id));
  assert.ok(typeof code === 'string' && typeof name === 'string');
  return { id, code, name };
}

function readLine(value: unknown) {
  const { lineType } = asObject(value);
  assert.ok(lineType === 'urban' || lineType === 'suburban');
  return { ...readStop(value), lineType };
}

function readPattern(value: unknown) {
  const { direction, patternNo, stopIds } = asObject(value);
  assert.ok(direction === 'P-S' || direction === 'S-P');
  assert.ok(typeof patternNo === 'number' && Number.isInteger(patternNo) && patternNo >= 1);
  const ids = asArray(stopIds).map((id) => {
    assert.ok(typeof id === 'string' && uuidV7.test(id));
    return id;
  });
  assert.ok(ids.length > 0);
  return { direction, patternNo, stopIds: ids };
}

async function get(path: string, status: number, mediaType: string): Promise<unknown> {
  const response = await fetch(`${baseUrl}${path}`);
  const body = await response.text();
  assert.equal(response.status, status, `GET ${path} returned ${response.status}`);
  assert.equal(response.headers.get('content-type')?.split(';')[0].trim(), mediaType, `GET ${path}`);
  return JSON.parse(body);
}

async function expectProblem(path: string, status: number, code: string) {
  const problem = asObject(await get(path, status, 'application/problem+json'));
  assert.equal(problem.type, `${problemBase}${code}`);
  assert.equal(problem.status, status);
  assert.equal(typeof problem.title, 'string');
  assert.equal(problem.instance, `/api${path}`);
}

test('should list the three reference lines without authentication (AC-01)', options, async () => {
  const catalogue = asArray(await get('/v1/lines', 200, 'application/json')).map(readLine);
  for (const line of lines) {
    assert.deepEqual(catalogue.find(({ id }) => id === line.id), line);
  }
});

test('should return both complete U2 paths without authentication (AC-01)', options, async () => {
  const body = await get(`/v1/lines/${u2.id}`, 200, 'application/json');
  assert.deepEqual(readLine(body), u2);
  const patterns = asArray(asObject(body).patterns).map(readPattern);
  assert.equal(patterns.length, 2);

  const stopCatalogue = asArray(await get('/v1/stops', 200, 'application/json')).map(readStop);
  const stopsById = new Map(stopCatalogue.map((stop) => [stop.id, stop]));
  for (const [, direction, numbers] of paths.filter(([line]) => line === 102)) {
    const pattern = patterns.find((item) => item.direction === direction && item.patternNo === 1);
    assert.ok(pattern, `U2 pattern 1 ${direction}`);
    assert.deepEqual(pattern.stopIds, numbers.map((number) => fixedUuid(200 + number)));
    assert.deepEqual(pattern.stopIds.map((id) => stopsById.get(id)), numbers.map((number) => stopByNumber.get(number)));
  }
});

test('should include Loja de Cidadão in the public stops list (AC-01)', options, async () => {
  const catalogue = asArray(await get('/v1/stops', 200, 'application/json')).map(readStop);
  assert.deepEqual(catalogue.find(({ id }) => id === loja.id), loja);
});

test('should return the same Loja de Cidadão data in the public detail and list (AC-01)', options, async () => {
  const detail = readStop(await get(`/v1/stops/${loja.id}`, 200, 'application/json'));
  assert.deepEqual(detail, loja);
  const catalogue = asArray(await get('/v1/stops', 200, 'application/json')).map(readStop);
  assert.deepEqual(catalogue.find(({ id }) => id === loja.id), detail);
});

const invalidIds = [
  ['malformed UUID', 'not-a-uuid'],
  ['version 4 UUID', '01900000-0000-4000-8000-000000009901'],
  ['version 7 bits and an invalid RFC variant', '01900000-0000-7000-c000-000000009901'],
] as const;

for (const resource of ['lines', 'stops']) {
  for (const [label, id] of invalidIds) {
    test(`should reject ${label} in the ${resource} detail (NET-08)`, options, async () => {
      await expectProblem(`/v1/${resource}/${id}`, 400, 'invalid-id');
    });
  }
}

test('should report line-not-found for an absent line with a valid UUID (AC-13)', options, async () => {
  await expectProblem(`/v1/lines/${lineNotFoundId}`, 404, 'line-not-found');
});

test('should report stop-not-found for an absent stop with a valid UUID (AC-13)', options, async () => {
  await expectProblem(`/v1/stops/${stopNotFoundId}`, 404, 'stop-not-found');
});
