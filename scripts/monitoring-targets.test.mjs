import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { buildMonitoringTargets, publishMonitoringTargets } from './monitoring-targets.mjs';

test('should preserve all six blue-green targets with only one active color', () => {
  for (const activeColor of ['blue', 'green']) {
    const groups = buildMonitoringTargets(activeColor);
    assert.equal(groups.length, 6);
    assert.deepEqual(new Set(groups.map((group) => group.labels.color)), new Set(['blue', 'green']));
    for (const color of ['blue', 'green']) {
      const current = groups.filter((group) => group.labels.color === color);
      assert.equal(current.length, 3);
      assert.deepEqual(current.map((group) => group.labels.service).sort(),
        ['core-api', 'notification-service', 'validation-service']);
      assert.ok(current.every((group) => group.labels.active === String(color === activeColor)));
      assert.ok(current.every((group) => group.targets.length === 1 &&
        group.targets[0].startsWith('metro-' + color + '-')));
    }
  }
});

test('should reject an unknown active color', () => {
  for (const color of ['', 'BLUE', 'red', '../green']) {
    assert.throws(() => buildMonitoringTargets(color), /Invalid production color/);
  }
});

test('should publish complete JSON via a temporary file and atomic rename', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'metro-observability-'));
  const output = join(directory, 'targets', 'services.json');
  try {
    await publishMonitoringTargets('blue', output);
    assert.deepEqual(JSON.parse(await readFile(output, 'utf8')), buildMonitoringTargets('blue'));
    await publishMonitoringTargets('green', output);
    assert.deepEqual(JSON.parse(await readFile(output, 'utf8')), buildMonitoringTargets('green'));
    assert.deepEqual(await readdir(join(directory, 'targets')), ['services.json']);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
