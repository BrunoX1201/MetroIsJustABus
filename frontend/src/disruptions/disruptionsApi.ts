// Stub (TASK-DIS-14, red phase): signatures only.
export type Disruption = { id: string; version: number; status: string; type: string };
export type Operation =
  | { kind: 'register'; body: Record<string, unknown> }
  | { kind: 'update'; id: string; body: Record<string, unknown> }
  | { kind: 'end'; id: string; body: { expectedVersion: number } };
export type Intent = { operation: Operation; signature: string; key: string };
export type Problem = { type: string; title: string; status: number; detail?: string };
export type Outcome = { kind: 'done'; disruption: Disruption; replayed: boolean } | { kind: 'retry' } | { kind: 'rejected'; status: number; problem: Problem | null };

export function intentFor(_current: Intent | null, operation: Operation): Intent {
  return { operation, signature: '', key: '' };
}

export async function send(_intent: Intent): Promise<Outcome> {
  return { kind: 'retry' };
}

export async function listDisruptions(): Promise<Disruption[]> {
  return [];
}
