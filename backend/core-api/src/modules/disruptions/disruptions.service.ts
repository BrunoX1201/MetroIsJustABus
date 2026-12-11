// Service of `disruptions` (TASK-DIS-09, TASK-DIS-10, TASK-DIS-11; design §4, §5.1, §5.4).
// Rules FD-01..FD-08, idempotency (DD-02, ADR-0009), optimistic version (DD-03), computed status
// (FD-06, DD-04), and effectiveFor() for the trip endpoint (FD-09).
import { createHash } from 'node:crypto';
import { createEvent } from '@metro/shared/events';
import { currentTraceId } from '@metro/shared/observability';
import type pg from 'pg';
import { v7 as uuidv7 } from 'uuid';
import { DomainError } from '../../domain-error.js';
import { withTransaction, type Tx } from '../../infra/db.js';
import { audit } from '../audit/audit.service.js';
import { outbox } from '../outbox/outbox.repository.js';
import { computeAffected, type Affected, type ExpansionInput } from './affected.js';
import {
  findDisruption,
  findOperation,
  findTouching,
  insertDisruption,
  insertOperation,
  listDisruptions,
  replaceTargets,
  setOperationResponse,
  updateVersioned,
  type DisruptionRow,
  type DisruptionType,
  type TargetList,
} from './disruptions.repository.js';
import type { CreateDisruptionInput, Status, UpdateDisruptionInput } from './disruptions.schemas.js';
import {
  computeDisruptionStatus,
  computeEffectiveView,
  type DisruptionForView,
  type EffectiveView,
  type TripOccurrence,
} from './effective-view.js';
import type { Db, LineLabel, NetworkReader, ScheduleLabel, StopLabel } from './network.js';

export interface DisruptionsDeps {
  pool: pg.Pool;
  network: NetworkReader;
  now: () => Date;
}

/** Disruption of the OpenAPI contract (design §4.1). Instants without milliseconds (UtcInstant). */
export interface Disruption {
  id: string;
  version: number;
  type: DisruptionType;
  status: Status;
  startsAt: string;
  endsAt: string | null;
  endedAt: string | null;
  effect: { delayMinutes: number } | { notServedStopIds: string[] } | Record<string, never>;
  description: string | null;
  targets: { lineIds: string[]; stopIds: string[]; tripIds: string[] };
  createdAt: string;
  updatedAt: string;
}

export interface WriteResult {
  replayed: boolean;
  status: number;
  body: Disruption;
}

/** The contract's instants have whole seconds, so the service clock is truncated once per operation. */
const wholeSeconds = (date: Date) => new Date(Math.floor(date.getTime() / 1000) * 1000);
const iso = (date: Date) => date.toISOString().replace(/\.\d{3}Z$/, 'Z');
const isoOrNull = (date: Date | null) => (date === null ? null : iso(date));

function effectOf(row: DisruptionRow): Disruption['effect'] {
  if (row.type === 'delay') return { delayMinutes: row.delay_minutes! };
  if (row.type === 'diversion') return { notServedStopIds: row.not_served_stop_ids };
  return {};
}

function toDisruption(row: DisruptionRow, now: Date): Disruption {
  const startsAt = iso(row.starts_at);
  const endsAt = isoOrNull(row.ends_at);
  const endedAt = isoOrNull(row.ended_at);
  return {
    id: row.id,
    version: row.version,
    type: row.type,
    status: computeDisruptionStatus({ startsAt, endsAt, endedAt }, now),
    startsAt,
    endsAt,
    endedAt,
    effect: effectOf(row),
    description: row.description,
    targets: { lineIds: row.line_ids, stopIds: row.stop_ids, tripIds: row.trip_ids },
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}

// ---------- rules (FD-01, FD-04) ----------

interface Candidate {
  type: DisruptionType;
  lineIds: string[];
  stopIds: string[];
  tripIds: string[];
  notServedStopIds: string[];
  startsAt: Date;
  endsAt: Date | null;
}

interface Labels {
  lines: LineLabel[];
  stops: StopLabel[];
  trips: ScheduleLabel[];
  notServedStops: StopLabel[];
}

const rule = (code: string, message: string) => new DomainError(code, message);

/** Labels of the targets, in registration order; a missing one is `disruption-target-not-found`. */
async function labelsFor(
  network: NetworkReader,
  db: Db,
  d: Pick<Candidate, 'lineIds' | 'stopIds' | 'tripIds' | 'notServedStopIds'>,
): Promise<Labels> {
  const inOrder = async <T extends { id: string }>(ids: string[], find: (ids: string[]) => Promise<T[]>, kind: string): Promise<T[]> => {
    if (ids.length === 0) return [];
    const found = new Map((await find(ids)).map((item) => [item.id, item]));
    return ids.map((id) => {
      const item = found.get(id);
      if (!item) throw rule('disruption-target-not-found', `${kind} ${id} does not exist.`);
      return item;
    });
  };
  return {
    lines: await inOrder(d.lineIds, (ids) => network.findLines(db, ids), 'Line'),
    stops: await inOrder(d.stopIds, (ids) => network.findStops(db, ids), 'Stop'),
    trips: await inOrder(d.tripIds, (ids) => network.findTrips(db, ids), 'Trip'),
    notServedStops: await inOrder(d.notServedStopIds, (ids) => network.findStops(db, ids), 'Stop'),
  };
}

async function checkRules(network: NetworkReader, db: Db, d: Candidate, registeredAt?: Date): Promise<Labels> {
  const byStops = d.stopIds.length > 0;
  const byLinesOrTrips = d.lineIds.length + d.tripIds.length > 0;
  if (d.type === 'closure' ? !byStops || byLinesOrTrips : byStops || !byLinesOrTrips) {
    throw rule(
      'disruption-invalid-target',
      d.type === 'closure' ? 'A closure can only target stops.' : `A ${d.type} can only target lines or trips.`,
    );
  }
  const labels = await labelsFor(network, db, d);
  if (d.type === 'diversion') {
    const lines = new Set([...d.lineIds, ...labels.trips.map((trip) => trip.lineId)]);
    for (const lineId of lines) {
      const served = new Set(await network.lineStopIds(db, lineId));
      const outside = d.notServedStopIds.find((stopId) => !served.has(stopId));
      if (outside) throw rule('disruption-invalid-target', `Stop ${outside} does not belong to line ${lineId}.`);
    }
  }
  if (d.endsAt !== null && d.endsAt <= d.startsAt) throw rule('disruption-invalid-interval', 'endsAt must be after startsAt.');
  if (registeredAt && d.endsAt !== null && d.endsAt <= registeredAt) {
    throw rule('disruption-invalid-interval', 'endsAt must be in the future.'); // FD-04, R-10: registration only
  }
  return labels;
}

function candidateOf(row: DisruptionRow): Candidate {
  return {
    type: row.type,
    lineIds: row.line_ids,
    stopIds: row.stop_ids,
    tripIds: row.trip_ids,
    notServedStopIds: row.not_served_stop_ids,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
  };
}

// ---------- events (contract backend/contracts/events) ----------

function buildEvent(
  eventType: 'disruption.registered' | 'disruption.updated' | 'disruption.ended',
  body: Disruption,
  labels: Labels,
  affected: Affected,
  previousAffected: Affected | undefined,
  correlationId: string,
  now: Date,
) {
  const effect = body.type === 'delay' ? body.effect : body.type === 'diversion' ? { notServedStops: labels.notServedStops } : {};
  return createEvent({
    eventType,
    producer: 'core-api',
    correlationId,
    now,
    payload: {
      disruptionId: body.id,
      version: body.version,
      type: body.type,
      startsAt: body.startsAt,
      endsAt: body.endsAt,
      endedAt: body.endedAt,
      effect,
      description: body.description,
      targets: { lines: labels.lines, stops: labels.stops, trips: labels.trips },
      affected,
      ...(previousAffected ? { previousAffected } : {}),
    },
  });
}

const expansion = (d: Candidate): ExpansionInput => ({ ...d, endedAt: null });

// ---------- idempotency (DD-02, R-01, ADR-0009) ----------

/** JSON with keys sorted at every level (ADR-0009 "Hash"). */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    return `{${Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

/**
 * Runs `work` in one transaction that starts by inserting the key (R-01). A key already used by
 * this actor returns the stored response when the request hash matches, else 409. Any error rolls
 * back the key too, so a rejected request does not bind it.
 */
async function idempotent(
  deps: DisruptionsDeps,
  op: { actorId: string; key: string; operation: 'register' | 'update' | 'end'; disruptionId: string; request: unknown },
  work: (tx: Tx, now: Date, correlationId: string) => Promise<{ status: number; body: Disruption }>,
): Promise<WriteResult> {
  const pathId = op.operation === 'register' ? undefined : op.disruptionId;
  const requestHash = createHash('sha256')
    .update(canonical({ operation: op.operation, disruptionId: pathId, body: op.request }))
    .digest('hex');
  const operationId = uuidv7();
  const now = wholeSeconds(deps.now());

  const done = await withTransaction(deps.pool, async (tx) => {
    if (!(await insertOperation(tx, { id: operationId, ...op, requestHash, now }))) return undefined;
    // Use the effective HTTP trace for NFR-6. Direct service calls without HTTP keep a stable fallback.
    const result = await work(tx, now, currentTraceId() ?? operationId);
    await setOperationResponse(tx, operationId, result.status, result.body, now);
    return result;
  });
  if (done) return { replayed: false, ...done };

  // The insert waited for the request that owns the key, which committed (otherwise ours would have inserted).
  const existing = await findOperation(deps.pool, op.actorId, op.key);
  if (!existing) throw new Error('Idempotency key held by a request that did not commit');
  if (existing.request_hash !== requestHash) {
    throw rule('idempotency-key-reused', 'This Idempotency-Key was already used with a different request.');
  }
  return { replayed: true, status: existing.response_status, body: existing.response_body as Disruption };
}

/** Audit row (after = the full response body, R-08) and event, in the operation's transaction. */
async function recordAndPublish(tx: Tx, actorId: string, action: string, body: Disruption, event: ReturnType<typeof buildEvent>) {
  await audit.record(tx, { actorId, action, entity: 'disruption', entityId: body.id, after: body });
  await outbox.add(tx, event);
}

const LISTS = { lineIds: 'line_ids', stopIds: 'stop_ids', tripIds: 'trip_ids', notServedStopIds: 'not_served_stop_ids' } as const;

async function writeTargets(tx: Tx, id: string, d: Candidate, lists: (keyof typeof LISTS)[], now: Date): Promise<void> {
  for (const list of lists) await replaceTargets(tx, id, LISTS[list] as TargetList, d[list], now);
}

// ---------- operations ----------

/** TASK-DIS-09: registration (REQ-DIS-01, 02, 06, 08, 09). */
export function registerDisruption(deps: DisruptionsDeps, actorId: string, key: string, input: CreateDisruptionInput): Promise<WriteResult> {
  const d: Candidate = {
    type: input.type,
    lineIds: input.lineIds ?? [],
    stopIds: input.stopIds ?? [],
    tripIds: input.tripIds ?? [],
    notServedStopIds: input.type === 'diversion' ? input.notServedStopIds : [],
    startsAt: new Date(input.startsAt),
    endsAt: input.endsAt ? new Date(input.endsAt) : null,
  };
  // Omitted lists are empty and endsAt null is omitted (design §4.1), so both forms hash the same.
  const request = { ...input, lineIds: d.lineIds, stopIds: d.stopIds, tripIds: d.tripIds, endsAt: input.endsAt ?? undefined };
  const id = uuidv7();

  return idempotent(deps, { actorId, key, operation: 'register', disruptionId: id, request }, async (tx, now, correlationId) => {
    const labels = await checkRules(deps.network, tx, d, now);
    await insertDisruption(tx, {
      id,
      type: d.type,
      startsAt: d.startsAt,
      endsAt: d.endsAt,
      delayMinutes: input.type === 'delay' ? input.delayMinutes : null,
      description: input.description ?? null,
      actorId,
      now,
    });
    await writeTargets(tx, id, d, ['lineIds', 'stopIds', 'tripIds', 'notServedStopIds'], now);
    const body = toDisruption((await findDisruption(tx, id))!, now);
    const affected = await computeAffected(deps.network, tx, expansion(d));
    await recordAndPublish(tx, actorId, 'disruption.register', body, buildEvent('disruption.registered', body, labels, affected, undefined, correlationId, now));
    return { status: 201, body };
  });
}

/** Current row for an update or end: 404, 409 ended or 409 version conflict (DD-03). */
async function currentFor(tx: Tx, id: string, expectedVersion: number): Promise<DisruptionRow> {
  const current = await findDisruption(tx, id);
  if (!current) throw rule('disruption-not-found', 'Disruption not found.');
  if (current.ended_at !== null) throw rule('disruption-ended', 'The disruption is already ended.');
  if (current.version !== expectedVersion) {
    throw rule('disruption-version-conflict', `The disruption is at version ${current.version}, not ${expectedVersion}.`);
  }
  return current;
}

/** The optimistic UPDATE matched no row: another request changed it after our read (DD-03). */
async function lostRace(tx: Tx, id: string, expectedVersion: number): Promise<never> {
  await currentFor(tx, id, expectedVersion);
  throw new Error('Optimistic update matched no row for an unchanged disruption');
}

/** TASK-DIS-10: update (REQ-DIS-02, 03, 06, 08, 09; FD-05). */
export function updateDisruption(deps: DisruptionsDeps, actorId: string, key: string, id: string, input: UpdateDisruptionInput): Promise<WriteResult> {
  return idempotent(deps, { actorId, key, operation: 'update', disruptionId: id, request: input }, async (tx, now, correlationId) => {
    const current = await currentFor(tx, id, input.expectedVersion);
    if (input.delayMinutes !== undefined && current.type !== 'delay') {
      throw rule('validation-error', 'delayMinutes only applies to a delay.'); // FD-12
    }
    if (input.notServedStopIds !== undefined && current.type !== 'diversion') {
      throw rule('validation-error', 'notServedStopIds only applies to a diversion.');
    }
    const before = candidateOf(current);
    const after: Candidate = {
      ...before,
      lineIds: input.lineIds ?? before.lineIds,
      stopIds: input.stopIds ?? before.stopIds,
      tripIds: input.tripIds ?? before.tripIds,
      notServedStopIds: input.notServedStopIds ?? before.notServedStopIds,
      startsAt: input.startsAt ? new Date(input.startsAt) : before.startsAt,
      endsAt: input.endsAt === undefined ? before.endsAt : input.endsAt === null ? null : new Date(input.endsAt),
    };
    const labels = await checkRules(deps.network, tx, after);
    const previousAffected = await computeAffected(deps.network, tx, expansion(before));

    const fields = {
      startsAt: after.startsAt,
      endsAt: after.endsAt,
      endedAt: null,
      delayMinutes: input.delayMinutes ?? current.delay_minutes,
      description: input.description === undefined ? current.description : input.description,
    };
    if (!(await updateVersioned(tx, id, input.expectedVersion, fields, actorId, now))) await lostRace(tx, id, input.expectedVersion);
    const changed = (Object.keys(LISTS) as (keyof typeof LISTS)[]).filter((list) => input[list] !== undefined);
    await writeTargets(tx, id, after, changed, now);

    const body = toDisruption((await findDisruption(tx, id))!, now);
    const affected = await computeAffected(deps.network, tx, expansion(after));
    const event = buildEvent('disruption.updated', body, labels, affected, previousAffected, correlationId, now);
    await recordAndPublish(tx, actorId, 'disruption.update', body, event);
    return { status: 200, body };
  });
}

/** TASK-DIS-10: manual end (REQ-DIS-04, 06, 08, 09; FD-06, FD-11). */
export function endDisruption(deps: DisruptionsDeps, actorId: string, key: string, id: string, input: { expectedVersion: number }): Promise<WriteResult> {
  return idempotent(deps, { actorId, key, operation: 'end', disruptionId: id, request: input }, async (tx, now, correlationId) => {
    const current = await currentFor(tx, id, input.expectedVersion);
    const fields = {
      startsAt: current.starts_at,
      endsAt: current.ends_at,
      endedAt: now,
      delayMinutes: current.delay_minutes,
      description: current.description,
    };
    if (!(await updateVersioned(tx, id, input.expectedVersion, fields, actorId, now))) await lostRace(tx, id, input.expectedVersion);

    const before = candidateOf(current);
    const labels = await labelsFor(deps.network, tx, before);
    // The ended event carries the previous version's affected set, without endedAt (contract of the event).
    const affected = await computeAffected(deps.network, tx, expansion(before));
    const body = toDisruption((await findDisruption(tx, id))!, now);
    await recordAndPublish(tx, actorId, 'disruption.end', body, buildEvent('disruption.ended', body, labels, affected, undefined, correlationId, now));
    return { status: 200, body };
  });
}

// ---------- consultation (TASK-DIS-11) ----------

export async function getDisruption(deps: DisruptionsDeps, id: string): Promise<Disruption> {
  const row = await findDisruption(deps.pool, id);
  if (!row) throw rule('disruption-not-found', 'Disruption not found.');
  return toDisruption(row, wholeSeconds(deps.now()));
}

function decodeCursor(cursor: string): { startsAt: Date; id: string } {
  try {
    const { s, i } = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as { s: unknown; i: unknown };
    if (typeof s === 'string' && typeof i === 'string' && /^[0-9a-f-]{36}$/.test(i) && !Number.isNaN(Date.parse(s))) {
      return { startsAt: new Date(s), id: i };
    }
  } catch {
    // not base64url JSON: same answer as a wrong shape
  }
  throw rule('validation-error', 'The cursor is not valid.');
}

/** REQ-DIS-12, FD-08: expired and ended only for staff; for others those values are ignored (R-12). */
export async function listDisruptionsPage(
  deps: DisruptionsDeps,
  query: { status: Status[]; lineId?: string; stopId?: string; tripId?: string; limit: number; cursor?: string },
  isStaff: boolean,
): Promise<{ items: Disruption[]; nextCursor: string | null }> {
  const statuses = isStaff ? query.status : query.status.filter((s) => s === 'active' || s === 'scheduled');
  const after = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
  if (statuses.length === 0) return { items: [], nextCursor: null };
  const now = wholeSeconds(deps.now());
  const rows = await listDisruptions(deps.pool, {
    now,
    statuses,
    lineId: query.lineId,
    stopId: query.stopId,
    tripId: query.tripId,
    after,
    limit: query.limit + 1,
  });
  const items = rows.slice(0, query.limit).map((row) => toDisruption(row, now));
  const last = items.at(-1);
  const more = rows.length > query.limit && last;
  return { items, nextCursor: more ? Buffer.from(JSON.stringify({ s: last.startsAt, i: last.id })).toString('base64url') : null };
}

function toView(row: DisruptionRow): DisruptionForView {
  const base = {
    id: row.id,
    version: row.version,
    startsAt: iso(row.starts_at),
    endsAt: isoOrNull(row.ends_at),
    endedAt: isoOrNull(row.ended_at),
    targets: { lineIds: row.line_ids, stopIds: row.stop_ids, tripIds: row.trip_ids },
  };
  switch (row.type) {
    case 'delay':
      return { ...base, type: 'delay', effect: { delayMinutes: row.delay_minutes! } };
    case 'diversion':
      return { ...base, type: 'diversion', effect: { notServedStopIds: row.not_served_stop_ids } };
    case 'cancellation':
      return { ...base, type: 'cancellation', effect: {} };
    case 'closure':
      return { ...base, type: 'closure', effect: {} };
  }
}

/**
 * Effective view of each occurrence, keyed `${scheduleId}|${serviceDate}` (design §4.3, FD-09):
 * one query for every occurrence, then the pure function of TASK-DIS-08.
 */
export async function effectiveFor(db: Db, plans: readonly TripOccurrence[]): Promise<Map<string, EffectiveView>> {
  if (plans.length === 0) return new Map();
  const departures = plans.map((p) => Date.parse(p.departureAt));
  const rows = await findTouching(db, {
    scheduleIds: [...new Set(plans.map((p) => p.scheduleId))],
    lineIds: [...new Set(plans.map((p) => p.lineId))],
    stopIds: [...new Set(plans.flatMap((p) => p.stopIds))],
    from: new Date(Math.min(...departures)),
    to: new Date(Math.max(...departures)),
  });
  const disruptions = rows.map(toView);
  return new Map(plans.map((plan) => [`${plan.scheduleId}|${plan.serviceDate}`, computeEffectiveView(plan, disruptions)]));
}

/** What other modules (network-consultation) call; they never touch the disruptions repository. */
export const disruptionsService = { effectiveFor };
