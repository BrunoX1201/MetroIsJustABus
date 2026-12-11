import assert from 'node:assert/strict';
import { test } from 'node:test';
import { computeOccupancyLevel } from './occupancy.service.js';

// FD-02 / REQ-OCC-02 (DV-04): exact integer arithmetic, no rounding and no clamp.
const cases: { count: number; capacity: number; level: 'low' | 'medium' | 'high' }[] = [
  // AC-03 (a), capacity 50.
  { count: 0, capacity: 50, level: 'low' },
  { count: 24, capacity: 50, level: 'low' }, // 48%
  { count: 25, capacity: 50, level: 'medium' }, // 50%
  { count: 42, capacity: 50, level: 'medium' }, // 84%
  { count: 43, capacity: 50, level: 'high' }, // 86%
  // AC-03 (b), capacity 500: boundaries that are not whole percentages.
  { count: 249, capacity: 500, level: 'low' }, // 49.8%
  { count: 250, capacity: 500, level: 'medium' }, // 50.0%
  { count: 425, capacity: 500, level: 'medium' }, // 85.0%
  { count: 426, capacity: 500, level: 'high' }, // 85.2%
  // AC-03, a new capacity changes the level of the same count.
  { count: 43, capacity: 500, level: 'low' },
  // AC-04, above 100% without clamp.
  { count: 55, capacity: 50, level: 'high' },
];

for (const { count, capacity, level } of cases) {
  test(`should return "${level}" when ${count} accepted validations meet capacity ${capacity} (AC-03, AC-04)`, () => {
    assert.equal(computeOccupancyLevel(count, capacity), level);
  });
}

test('should compare exactly when capacity is the largest allowed value (FD-01, FD-02)', () => {
  const capacity = 2147483647;
  // 50% of 2147483647 is 1073741823.5: one below is low, one above is medium.
  assert.equal(computeOccupancyLevel(1073741823, capacity), 'low');
  assert.equal(computeOccupancyLevel(1073741824, capacity), 'medium');
  // 85% of 2147483647 is 1825361099.95: 1825361099 is medium, 1825361100 is high.
  assert.equal(computeOccupancyLevel(1825361099, capacity), 'medium');
  assert.equal(computeOccupancyLevel(1825361100, capacity), 'high');
});
