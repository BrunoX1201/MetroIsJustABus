import { apiFetch } from '../auth/apiFetch.ts';
import { lisbonTime, type DatedPlan } from '../network/networkApi.ts';

// Shapes from backend/contracts/openapi/core-api.yaml (Disruption, DisruptionPage, Problem).
export type DisruptionType = 'delay' | 'cancellation' | 'diversion' | 'closure';
export type DisruptionStatus = 'scheduled' | 'active' | 'expired' | 'ended';
export type Disruption = {
  id: string; version: number; status: DisruptionStatus; type: DisruptionType;
  startsAt: string; endsAt: string | null; endedAt: string | null; description: string | null;
  effect: { delayMinutes?: number; notServedStopIds?: string[] };
  targets: { lineIds: string[]; stopIds: string[]; tripIds: string[] };
};
export type Operation =
  | { kind: 'register'; body: Record<string, unknown> }
  | { kind: 'update'; id: string; body: Record<string, unknown> }
  | { kind: 'end'; id: string; body: { expectedVersion: number } };
/** One staff intent: the key is reused on every repetition of the same request (REQ-DIS-14). */
export type Intent = { operation: Operation; signature: string; key: string };
export type Problem = { type: string; title: string; status: number; detail?: string };
export type Outcome =
  | { kind: 'done'; disruption: Disruption; replayed: boolean }
  | { kind: 'retry' }
  | { kind: 'rejected'; status: number; problem: Problem | null };

const ATTEMPTS = 3;
// 32 hex chars from getRandomValues: also works outside a secure context, where crypto.randomUUID does not exist.
const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');

/** Keeps the pending intent when the request is the same (a retry); anything else starts a new intent. */
export function intentFor(current: Intent | null, operation: Operation): Intent {
  const signature = JSON.stringify(operation);
  return current?.signature === signature ? current : { operation, signature, key: newKey() };
}

function request(operation: Operation): { path: string; method: string } {
  if (operation.kind === 'register') return { path: '/api/v1/disruptions', method: 'POST' };
  if (operation.kind === 'update') return { path: `/api/v1/disruptions/${operation.id}`, method: 'PATCH' };
  return { path: `/api/v1/disruptions/${operation.id}/end`, method: 'POST' };
}

/** Sends the intent, repeating it with the same key when the outcome is unknown (lost response or 5xx). */
export async function send(intent: Intent): Promise<Outcome> {
  const { path, method } = request(intent.operation);
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    let response: Response;
    try {
      response = await apiFetch(path, {
        method,
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': intent.key },
        body: JSON.stringify(intent.operation.body),
      });
    } catch {
      continue;
    }
    if (response.ok) {
      return { kind: 'done', disruption: await response.json() as Disruption, replayed: response.headers.get('Idempotency-Replayed') === 'true' };
    }
    if (response.status < 500) return { kind: 'rejected', status: response.status, problem: await response.json().catch(() => null) as Problem | null };
  }
  return { kind: 'retry' };
}

/** Every disruption the caller may see (staff: all four statuses, REQ-DIS-12). */
export async function listDisruptions(): Promise<Disruption[]> {
  const items: Disruption[] = [];
  let cursor: string | null = null;
  do {
    const response = await apiFetch(`/api/v1/disruptions?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`, { headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const page = await response.json() as { items: Disruption[]; nextCursor: string | null };
    items.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  return items;
}

/** The list is stale after a success or a version conflict (409): reload it either way. */
export function shouldReload(outcome: Outcome): boolean {
  return outcome.kind === 'done' || (outcome.kind === 'rejected' && outcome.status === 409);
}

/** Recurring schedules (the contract's `tripIds`, FD-02) as select options, one per schedule, by departure. */
export function scheduleOptions(plans: DatedPlan[], lineCodes: Map<string, string>): Array<{ id: string; label: string }> {
  const seen = new Set<string>();
  return [...plans].sort((a, b) => a.departureAt.localeCompare(b.departureAt))
    .filter((plan) => !seen.has(plan.scheduleId) && seen.add(plan.scheduleId))
    .map((plan) => ({ id: plan.scheduleId, label: `${lineCodes.get(plan.lineId) ?? 'Linha'} · ${lisbonTime(plan.departureAt)} → ${plan.finalDestination}` }));
}
