export type OccupancyLevel = 'low' | 'medium' | 'high';

/**
 * Occupancy level of DV-04 (occupancy-usage FD-02): exact integer comparison, no rounding and no
 * clamp above 100%. Exact because capacity <= 2147483647 keeps 85 * capacity below 2^53 (FD-01).
 */
export function computeOccupancyLevel(acceptedValidations: number, capacity: number): OccupancyLevel {
  const percent = acceptedValidations * 100;
  if (percent < 50 * capacity) return 'low';
  if (percent <= 85 * capacity) return 'medium';
  return 'high';
}
