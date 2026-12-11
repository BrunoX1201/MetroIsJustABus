import assert from 'node:assert/strict';

const host = process.env.FRONTEND_BIND_ADDRESS && process.env.FRONTEND_BIND_ADDRESS !== '0.0.0.0'
  ? process.env.FRONTEND_BIND_ADDRESS : '127.0.0.1';
const base = (process.env.E2E_BASE_URL ?? `http://${host}:8080`).replace(/\/$/, '');

async function get(path, status = 200) {
  const response = await fetch(base + path, { signal: AbortSignal.timeout(10000) });
  assert.equal(response.status, status, `GET ${path}: expected ${status}, got ${response.status}`);
  return await response.json();
}

// A real integration test, not demoData.ts. The development seed must be installed.
const lines = await get('/api/v1/lines');
assert.equal(lines.length, 5, 'The Metrobus seed must contain five lines');
assert.deepEqual(lines.map((line) => line.code), ['S1', 'S2', 'U1', 'U2', 'U3']);
assert.ok(lines.every((line) => typeof line.id === 'string'));
const stops = await get('/api/v1/stops');
assert.equal(stops.length, 39, 'The Metrobus seed must contain 39 stops');
assert.ok(stops.every((stop) => stop.id && stop.name));

const sample = lines.find((line) => line.code === 'U1');
const detail = await get(`/api/v1/lines/${sample.id}`);
assert.equal(detail.id, sample.id);
assert.ok(Array.isArray(detail.patterns) && detail.patterns.length > 0);
for (const pattern of detail.patterns) {
  assert.ok(pattern.stopIds.length > 1);
  assert.ok(pattern.stopIds.every((id) => stops.some((stop) => stop.id === id)));
}
const stopDetail = await get(`/api/v1/stops/${stops[0].id}`);
assert.equal(stopDetail.id, stops[0].id);
await get('/api/v1/lines/not-a-uuid', 400);
await get('/api/v1/me', 401);
await get('/api/v1/me/tickets', 401);

const disruptions = await get('/api/v1/disruptions');
assert.ok(Array.isArray(disruptions.items), 'Public disruptions must be a paginated list');

console.log('P-4 network + access E2E: real seed, catalogue details, roles and disruptions OK');
