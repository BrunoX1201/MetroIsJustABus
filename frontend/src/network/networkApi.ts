// Shapes from backend/contracts/openapi/core-api.yaml (Line, LineDetail, Stop, DatedPlan, StopPassage, DatedTripDetail).
import { apiFetch } from '../auth/apiFetch.ts';

export type Line = { id: string; code: string; name: string; lineType: 'urban' | 'suburban' | string };
export type LinePattern = { direction: 'P-S' | 'S-P' | string; patternNo: number; stopIds: string[] };
export type LineDetail = Line & { patterns: LinePattern[] };
export type Stop = { id: string; code: string; name: string };
export type PlannedStopTime = { position: number; stopId: string; plannedAt: string; passageLocalDate: string; expectedAt?: string };
type PlanIdentity =
  | { id: string; tripId: string; materialized: true }
  | { id: null; tripId: null; materialized: false };
export type DatedPlan = PlanIdentity & {
  scheduleId: string; lineId: string; serviceDate: string; departureAt: string;
  direction: string; finalDestination: string; stopTimes: PlannedStopTime[];
};
export type StopPassage = PlanIdentity & {
  scheduleId: string; lineId: string; serviceDate: string; departureAt: string;
  position: number; stopId: string; plannedAt: string; passageLocalDate: string;
};
export type EffectiveView = {
  status: 'scheduled' | 'delayed' | 'diverted' | 'cancelled' | string;
  delayMinutes: number | null; notServedStopIds: string[];
  applied: Array<{ id: string; type: string; version: number }>;
};
export type TripDetail = DatedPlan & { effectiveView: EffectiveView };

export type Load<T> = { kind: 'loading' } | { kind: 'empty' } | { kind: 'error'; message: string } | { kind: 'ready'; data: T };
export type Route =
  | { page: 'lines' }
  | { page: 'line'; id: string; date: string }
  | { page: 'stop'; id: string; date: string }
  | { page: 'trip'; id: string }
  | { page: 'schedule'; scheduleId: string; serviceDate: string };
export type TripRow = { stop: string; planned: string; expected: string | null; notServed: boolean };

const NOT_FOUND = 'Não encontrámos o que procuras na rede.';
const UNAVAILABLE = 'A informação da rede está indisponível. Tenta de novo dentro de momentos.';

/** GET of a public network resource, as one of the four page states (empty list = empty). */
export async function load<T>(path: string): Promise<Load<T>> {
  try {
    const response = await apiFetch(path, { headers: { Accept: 'application/json' } });
    // A 404 without JSON is a route the Core does not have yet (e.g. trips before NET-11), not a missing resource.
    if (response.status === 404 && response.headers.get('Content-Type')?.includes('json')) return { kind: 'error', message: NOT_FOUND };
    if (!response.ok) return { kind: 'error', message: UNAVAILABLE };
    const data = await response.json() as T;
    return Array.isArray(data) && data.length === 0 ? { kind: 'empty' } : { kind: 'ready', data };
  } catch {
    return { kind: 'error', message: UNAVAILABLE };
  }
}

const fold = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-PT').trim();

export function searchLines(lines: LineDetail[], stopNames: Map<string, string>, query: string): LineDetail[] {
  const wanted = fold(query);
  if (!wanted) return lines;
  return lines.filter((line) => [line.code, line.name, ...line.patterns.flatMap((pattern) => pattern.stopIds.map((id) => stopNames.get(id) ?? ''))]
    .some((text) => fold(text).includes(wanted)));
}

export function lineRoute(line: LineDetail, stopNames: Map<string, string>): Array<{ direction: string; patternNo: number; stops: string[] }> {
  return line.patterns.map(({ direction, patternNo, stopIds }) => ({ direction, patternNo, stops: stopIds.map((id) => stopNames.get(id) ?? 'Paragem sem nome') }));
}

const time = new Intl.DateTimeFormat('pt-PT', { timeZone: 'Europe/Lisbon', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit' });
export const lisbonTime = (iso: string) => time.format(new Date(iso));
/** Civil date in Lisbon as YYYY-MM-DD (en-CA formats it that way). */
export const lisbonDate = (now: Date) => date.format(now);

export function formatRoute(route: Route): string {
  switch (route.page) {
    case 'lines': return '#/linhas';
    case 'line': return `#/linhas/${route.id}/${route.date}`;
    case 'stop': return `#/paragens/${route.id}/${route.date}`;
    case 'trip': return `#/viagens/${route.id}`;
    case 'schedule': return `#/horarios/${route.scheduleId}/${route.serviceDate}`;
  }
}

export function parseRoute(hash: string): Route {
  const [, page, a, b] = hash.split('/');
  if (page === 'linhas' && a && b) return { page: 'line', id: a, date: b };
  if (page === 'paragens' && a && b) return { page: 'stop', id: a, date: b };
  if (page === 'viagens' && a) return { page: 'trip', id: a };
  if (page === 'horarios' && a && b) return { page: 'schedule', scheduleId: a, serviceDate: b };
  return { page: 'lines' };
}

/** Concrete trips open by trips.id; forecasts (id null) by schedule and service date. */
export function tripPath(plan: { id: string | null; scheduleId: string; serviceDate: string }): string {
  return plan.id ? `/api/v1/trips/${plan.id}` : `/api/v1/schedules/${plan.scheduleId}/trips/${plan.serviceDate}`;
}

export function tripRoute(plan: { id: string | null; scheduleId: string; serviceDate: string }): Route {
  return plan.id ? { page: 'trip', id: plan.id } : { page: 'schedule', scheduleId: plan.scheduleId, serviceDate: plan.serviceDate };
}

/** The original plan stays visible; the effective view only adds the expected time and the not-served mark (AC-26). */
export function tripRows(trip: Pick<TripDetail, 'stopTimes' | 'effectiveView'>, stopNames: Map<string, string>): TripRow[] {
  return [...trip.stopTimes].sort((x, y) => x.position - y.position).map((stopTime) => ({
    stop: stopNames.get(stopTime.stopId) ?? 'Paragem sem nome',
    planned: lisbonTime(stopTime.plannedAt),
    expected: stopTime.expectedAt ? lisbonTime(stopTime.expectedAt) : null,
    notServed: trip.effectiveView.notServedStopIds.includes(stopTime.stopId),
  }));
}
