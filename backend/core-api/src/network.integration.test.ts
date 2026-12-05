import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { AddressInfo } from 'node:net';
import { app } from './app.js';
import { closeNetwork, migrateNetwork, listLines, listTrips } from './network.js';

if (process.env.DATABASE_URL) {
  before(migrateNetwork);
  after(closeNetwork);

  test('FR-1: paragens persistidas mantêm a ordem', async () => {
    const lines = await listLines();
    const line7 = lines.find((line) => line.id === 'line-7');
    assert.deepEqual(line7.stops.map((stop: { name: string }) => stop.name), ['Solum', 'Praça da República', 'Universidade', 'Portagem']);
  });

  test('FR-2/3: dias diferentes produzem passagens diferentes', async () => {
    const saturday = await listTrips('2026-12-05', 'line-7');
    const monday = await listTrips('2026-12-07', 'line-7');
    assert.equal(saturday[0].passages[0].plannedTime, '09:12');
    assert.equal(monday[0].passages[0].plannedTime, '08:12');
    assert.equal(saturday[0].passages.length, 4);
  });
  test('FR-19: Core confirma apenas alvos de rede existentes e ativos', async () => {
    const server = app.listen(0);
    try {
      const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/network-targets`;
      assert.equal((await fetch(`${base}/line/line-12`)).status, 200);
      assert.equal((await fetch(`${base}/stop/baixa`)).status, 200);
      assert.equal((await fetch(`${base}/trip/trip-sat-12`)).status, 200);
      assert.equal((await fetch(`${base}/line/inexistente`)).status, 404);
      assert.equal((await fetch(`${base}/other/line-12`)).status, 400);
    } finally { await new Promise<void>((resolve) => server.close(() => resolve())); }
  });
}
