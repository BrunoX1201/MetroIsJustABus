type DayVariant = 'weekday' | 'saturday' | 'sunday';

const lisbonClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Lisbon',
  calendar: 'iso8601',
  numberingSystem: 'latn',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

function shiftCalendarDate(date: Date, days: number): number {
  const shifted = new Date(date);
  return shifted.setUTCDate(shifted.getUTCDate() + days);
}

function lisbonLocalTimestamp(instant: number): string {
  const { year, month, day, hour, minute, second } = Object.fromEntries(
    lisbonClock.formatToParts(instant).map(({ type, value }) => [type, value]),
  );
  return `${year.padStart(4, '0')}-${month}-${day}T${hour}:${minute}:${second}`;
}

function lisbonOffset(instant: number): number {
  return Date.parse(`${lisbonLocalTimestamp(instant)}Z`) - instant;
}

export function getLisbonCivilDate(instant: Date): string {
  return lisbonLocalTimestamp(instant.getTime()).slice(0, 10);
}

export function addCivilDays(civilDate: string, days: number): string {
  const date = new Date(`${civilDate}T00:00:00Z`);
  return new Date(shiftCalendarDate(date, days)).toISOString().slice(0, 10);
}

export function getDayVariant(serviceDate: string): DayVariant {
  switch (new Date(`${serviceDate}T00:00:00Z`).getUTCDay()) {
    case 0:
      return 'sunday';
    case 6:
      return 'saturday';
    default:
      return 'weekday';
  }
}

export function splitExtendedTime(sourceTime: string): { localTime: string; dayOffset: number } {
  const [hours, minutes, seconds] = sourceTime.split(':');
  const hour = Number(hours);
  return {
    localTime: `${String(hour % 24).padStart(2, '0')}:${minutes}:${seconds}`,
    dayOffset: Math.floor(hour / 24),
  };
}

export function resolvePassageTime(
  serviceDate: string,
  localTime: string,
  dayOffset: number,
): { plannedAt: string; passageLocalDate: string } {
  // Use UTC fields as a civil calendar until the Lisbon offsets have been applied.
  const serviceClock = new Date(`${serviceDate}T${localTime}Z`);
  const localClock = shiftCalendarDate(serviceClock, dayOffset);
  const localDate = new Date(localClock);
  const usingBeforeOffset = localClock - lisbonOffset(shiftCalendarDate(localDate, -1));
  const usingAfterOffset = localClock - lisbonOffset(shiftCalendarDate(localDate, 1));
  const earlier = Math.min(usingBeforeOffset, usingAfterOffset);
  const later = Math.max(usingBeforeOffset, usingAfterOffset);

  // The earlier candidate wins the October overlap. In the March gap, the
  // later candidate uses the pre-transition offset, advancing the local hour.
  const instant = earlier + lisbonOffset(earlier) === localClock ? earlier : later;
  return {
    plannedAt: new Date(instant).toISOString().replace('.000Z', 'Z'),
    passageLocalDate: lisbonLocalTimestamp(instant).slice(0, 10),
  };
}

export function getCivilDayBounds(civilDate: string): { startInclusive: string; endExclusive: string } {
  return {
    startInclusive: resolvePassageTime(civilDate, '00:00:00', 0).plannedAt,
    endExclusive: resolvePassageTime(civilDate, '00:00:00', 1).plannedAt,
  };
}
