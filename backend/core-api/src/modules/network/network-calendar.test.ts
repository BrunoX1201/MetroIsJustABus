import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { getCivilDayBounds, getDayVariant, resolvePassageTime, splitExtendedTime } from './network-calendar.js';

const winter = {
  input: ['2026-12-08', '05:05:00', 0],
  expected: { plannedAt: '2026-12-08T05:05:00Z', passageLocalDate: '2026-12-08' },
} as const;
const summer = {
  input: ['2026-07-10', '05:05:37', 0],
  expected: { plannedAt: '2026-07-10T04:05:37Z', passageLocalDate: '2026-07-10' },
} as const;
const springGap = {
  input: ['2026-03-29', '01:20:15', 0],
  expected: { plannedAt: '2026-03-29T01:20:15Z', passageLocalDate: '2026-03-29' },
} as const;
const autumnOverlap = {
  input: ['2026-10-25', '01:20:15', 0],
  expected: { plannedAt: '2026-10-25T00:20:15Z', passageLocalDate: '2026-10-25' },
} as const;

test('should select the weekly variant when given each day of the week (AC-02)', () => {
  const variants = [
    ['2026-07-06', 'weekday'],
    ['2026-07-07', 'weekday'],
    ['2026-07-08', 'weekday'],
    ['2026-07-09', 'weekday'],
    ['2026-07-10', 'weekday'],
    ['2026-07-11', 'saturday'],
    ['2026-07-12', 'sunday'],
  ] as const;

  for (const [serviceDate, expected] of variants) {
    assert.equal(getDayVariant(serviceDate), expected, serviceDate);
  }
});

test('should keep the holiday variant and resolve Lisbon passages in winter and summer (AC-03)', () => {
  assert.equal(getDayVariant(winter.input[0]), 'weekday');
  assert.deepEqual(resolvePassageTime(...winter.input), winter.expected);
  assert.deepEqual(resolvePassageTime(...summer.input), summer.expected);
});

test('should advance the local hour when a passage falls in the March gap (AC-11)', () => {
  const passage = resolvePassageTime(...springGap.input);
  assert.deepEqual(passage, springGap.expected);

  const lisbonTime = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Lisbon',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  assert.equal(lisbonTime.format(new Date(passage.plannedAt)), '02:20:15');
});

test('should convert consecutive March passages even when the second instant is earlier (OQ-11 / R-06)', () => {
  const firstPosition = resolvePassageTime('2026-03-29', '01:50:00', 0);
  const secondPosition = resolvePassageTime('2026-03-29', '02:10:00', 0);

  assert.equal(firstPosition.plannedAt, '2026-03-29T01:50:00Z');
  assert.equal(secondPosition.plannedAt, '2026-03-29T01:10:00Z');
  assert.ok(Date.parse(secondPosition.plannedAt) < Date.parse(firstPosition.plannedAt));
});

test('should choose the first occurrence when a local passage time repeats in October (AC-12)', () => {
  assert.deepEqual(resolvePassageTime(...autumnOverlap.input), autumnOverlap.expected);
});

test('should preserve the service date when an extended time passes midnight (AC-18)', () => {
  const serviceDate = '2026-07-10';
  const extendedTimes = [
    ['24:00:20', '00:00:20', '2026-07-10T23:00:20Z'],
    ['24:25:00', '00:25:00', '2026-07-10T23:25:00Z'],
    ['25:29:28', '01:29:28', '2026-07-11T00:29:28Z'],
  ] as const;

  assert.equal(getDayVariant(serviceDate), 'weekday');
  for (const [sourceTime, localTime, plannedAt] of extendedTimes) {
    const split = splitExtendedTime(sourceTime);
    assert.deepEqual(split, { localTime, dayOffset: 1 }, sourceTime);
    assert.deepEqual(resolvePassageTime(serviceDate, split.localTime, split.dayOffset), {
      plannedAt,
      passageLocalDate: '2026-07-11',
    }, sourceTime);
  }
});

test('should delimit a half-open interval between consecutive Lisbon midnights (FD-03/DD-04)', () => {
  const civilDays = [
    ['2026-07-10', '2026-07-09T23:00:00Z', '2026-07-10T23:00:00Z', 24],
    ['2026-03-29', '2026-03-29T00:00:00Z', '2026-03-29T23:00:00Z', 23],
    ['2026-10-25', '2026-10-24T23:00:00Z', '2026-10-26T00:00:00Z', 25],
  ] as const;
  const lisbonDate = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Lisbon', dateStyle: 'short' });

  for (const [date, startInclusive, endExclusive, hours] of civilDays) {
    const bounds = getCivilDayBounds(date);
    assert.deepEqual(bounds, { startInclusive, endExclusive }, date);
    const start = Date.parse(bounds.startInclusive);
    const end = Date.parse(bounds.endExclusive);
    assert.equal(end - start, hours * 3_600_000, date);

    const expectedDate = lisbonDate.format(Date.parse(`${date}T12:00:00Z`));
    const belongsToDay = (instant: number) => lisbonDate.format(instant) === expectedDate;
    assert.equal(belongsToDay(start - 1_000), false, date);
    assert.equal(belongsToDay(start), true, date);
    assert.equal(belongsToDay(end - 1_000), true, date);
    assert.equal(belongsToDay(end), false, date);
  }
});

test('should resolve the same Lisbon passages under different process time zones (DD-04)', () => {
  const overnight = {
    input: ['2026-07-10', '00:00:20', 1],
    expected: { plannedAt: '2026-07-10T23:00:20Z', passageLocalDate: '2026-07-11' },
  };
  const cases = [winter, summer, springGap, autumnOverlap, overnight];
  const script = `
    const [moduleUrl, inputs, requestedZone] = process.argv.slice(1);
    const effectiveZone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (effectiveZone !== requestedZone) {
      throw new Error(\`Expected default time zone \${requestedZone}, received \${effectiveZone}\`);
    }

    const { resolvePassageTime } = await import(moduleUrl);
    const passages = JSON.parse(inputs).map((input) => resolvePassageTime(...input));
    process.stdout.write(JSON.stringify(passages));
  `;
  const moduleUrl = new URL('./network-calendar.ts', import.meta.url).href;
  const inputs = JSON.stringify(cases.map(({ input }) => input));
  const zones = ['UTC', 'America/New_York', 'Asia/Tokyo'];

  const observations = zones.map((zone) => {
    const child = spawnSync(process.execPath, [
      '--import', 'tsx', '--input-type=module', '--eval', script, moduleUrl, inputs, zone,
    ], {
      env: { ...process.env, TZ: zone },
      encoding: 'utf8',
      timeout: 10_000,
    });

    if (child.error) throw child.error;
    if (child.status !== 0) {
      throw new Error(`TZ=${zone} exited with ${child.status ?? child.signal}\n${child.stderr}`);
    }
    return { zone, passages: JSON.parse(child.stdout) as unknown };
  });

  for (const { zone, passages } of observations) {
    assert.deepEqual(passages, cases.map(({ expected }) => expected), `TZ=${zone}`);
  }
});
