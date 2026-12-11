import { apiFetch } from '../auth/apiFetch.ts';
import { getJson, newKey } from '../tickets/ticketsApi.ts';

// Shapes from backend/contracts/openapi/notification-service.yaml (Subscription, Preferences, NotificationPage).
export type TargetType = 'line' | 'stop' | 'trip';
export type Target = { targetType: TargetType; targetId: string };
export type Subscription = Target & { id: string; createdAt: string };
export type Preferences = { delay: boolean; cancellation: boolean; diversion: boolean; closure: boolean };
export type Notification = {
  id: string; title: string; body: string; disruptionId: string; disruptionType: keyof Preferences;
  eventType: 'disruption.registered' | 'disruption.updated' | 'disruption.ended'; version: number; createdAt: string;
};
export type NotificationPage = { items: Notification[]; nextCursor: string | null };
export type SubscribeOutcome =
  | { kind: 'subscribed'; subscription: Subscription }
  | { kind: 'already' }
  | { kind: 'unavailable' }
  | { kind: 'rejected'; status: number };

// Nginx and the Vite proxy strip /api/notifications before the notification-service.
export const BASE = '/api/notifications/v1';

/** One Idempotency-Key per click (FD-04): a repeated click after a lost response gets 409 already-subscribed. */
export async function subscribe(targetType: TargetType, targetId: string): Promise<SubscribeOutcome> {
  let response: Response;
  try {
    response = await apiFetch(`${BASE}/subscriptions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': newKey() },
      body: JSON.stringify({ targetType, targetId }),
    });
  } catch {
    return { kind: 'unavailable' };
  }
  if (response.status === 201) return { kind: 'subscribed', subscription: await response.json() as Subscription };
  if (response.status >= 500) return { kind: 'unavailable' };
  if (response.status === 409) {
    const problem = await response.json().catch(() => ({})) as { type?: string };
    if (problem.type?.endsWith('/already-subscribed')) return { kind: 'already' };
  }
  return { kind: 'rejected', status: response.status };
}

/** 404 means it is no longer active (already cancelled elsewhere): the outcome the passenger wanted. */
export async function cancelSubscription(id: string): Promise<void> {
  const response = await apiFetch(`${BASE}/subscriptions/${encodeURIComponent(id)}`, { method: 'DELETE' });
  if (!response.ok && response.status !== 404) throw new Error(`HTTP ${response.status}`);
}

export async function savePreferences(preferences: Preferences): Promise<Preferences> {
  const response = await apiFetch(`${BASE}/preferences`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(preferences),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return await response.json() as Preferences;
}

export const listSubscriptions = () => getJson<{ items: Subscription[] }>(`${BASE}/subscriptions`);
export const getPreferences = () => getJson<Preferences>(`${BASE}/preferences`);
export const listNotifications = (cursor?: string) =>
  getJson<NotificationPage>(`${BASE}/notifications?limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);

/** Target names from the Core network catalogue (FD-02); an unavailable catalogue just leaves names out. */
export async function loadTargetNames(): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  const [lines, stops] = await Promise.allSettled([
    getJson<Array<{ id: string; code: string; name: string }>>('/api/v1/lines'),
    getJson<Array<{ id: string; name: string }>>('/api/v1/stops'),
  ]);
  if (lines.status === 'fulfilled') lines.value.forEach((line) => names.set(line.id, line.code === line.name ? line.code : `${line.code} · ${line.name}`));
  if (stops.status === 'fulfilled') stops.value.forEach((stop) => names.set(stop.id, stop.name));
  return names;
}

const typeLabel: Record<TargetType, string> = { line: 'Linha', stop: 'Paragem', trip: 'Viagem' };

export function targetLabel(target: Target, names: Map<string, string>): string {
  return `${typeLabel[target.targetType]} ${names.get(target.targetId) ?? `${target.targetId.slice(0, 8)}…`}`;
}
