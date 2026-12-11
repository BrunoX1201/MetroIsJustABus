/**
 * Runtime validation of `disruption.*` v1 events (TASK-NOT-08, DD-03): non-strict `zod` that mirrors
 * the JSON Schemas of `backend/contracts/events/` without `additionalProperties: false`. Unknown
 * properties are dropped at every level (contract: consumers tolerate new optional fields).
 * Equivalence with the tolerant JSON Schema is checked by `event-schemas.contract.test.ts`.
 */
import { z } from 'zod';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const UTC_INSTANT = /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,6})?Z$/;
const LOCAL_TIME = /^([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]$/;

const uuid = z.string().regex(UUID);
const uuidV7 = z.string().regex(UUID_V7);
const utcInstant = z.string().regex(UTC_INSTANT);

const idList = z.array(uuid).refine((ids) => new Set(ids).size === ids.length, 'ids must be unique');

const lineLabel = z.object({ id: uuid, code: z.string().min(1) });
const stopLabel = z.object({ id: uuid, name: z.string().min(1) });
const tripLabel = z.object({
  id: uuid,
  lineId: uuid,
  dayType: z.enum(['weekday', 'saturday', 'sunday']),
  departureLocalTime: z.string().regex(LOCAL_TIME),
  dayOffset: z.number().int().min(0),
  finalDestination: z.string().min(1),
});

const targets = z.object({
  lines: z.array(lineLabel),
  stops: z.array(stopLabel),
  trips: z.array(tripLabel),
});

const affected = z.object({ lineIds: idList, stopIds: idList, tripIds: idList });

export const DISRUPTION_TYPES = ['delay', 'cancellation', 'diversion', 'closure'] as const;
export type DisruptionType = (typeof DISRUPTION_TYPES)[number];

export type StopLabel = z.infer<typeof stopLabel>;
export type Targets = z.infer<typeof targets>;

/** Raw `effect`: kept as given so the per-type rules can count its properties (`maxProperties: 0`). */
const rawEffect = z.record(z.string(), z.unknown());

const delayEffect = z.object({ delayMinutes: z.number().int().min(1) });
const diversionEffect = z.object({ notServedStops: z.array(stopLabel).min(1) });

const basePayload = {
  disruptionId: uuidV7,
  type: z.enum(DISRUPTION_TYPES),
  startsAt: utcInstant,
  endsAt: utcInstant.nullable(),
  effect: rawEffect,
  description: z.string().min(1).nullable(),
  targets,
  affected,
};

interface TypedPayload {
  type: DisruptionType;
  effect: Record<string, unknown>;
  targets: Targets;
}

/** The `allOf` rules of the schemas: targets and effect allowed for each type. */
function checkTypeRules(payload: TypedPayload, context: z.RefinementCtx): void {
  const { type, effect, targets: t } = payload;
  const fail = (message: string, path: (string | number)[]) => context.addIssue({ code: 'custom', message, path });

  if (type === 'closure') {
    if (t.lines.length > 0 || t.trips.length > 0) fail('a closure targets only stops', ['targets']);
    if (t.stops.length < 1) fail('a closure needs at least one stop', ['targets', 'stops']);
  } else {
    if (t.stops.length > 0) fail(`a ${type} cannot target stops`, ['targets', 'stops']);
    if (t.lines.length < 1 && t.trips.length < 1) fail(`a ${type} needs a line or a trip`, ['targets']);
  }

  if (type === 'delay' && !delayEffect.safeParse(effect).success) fail('invalid delay effect', ['effect']);
  if (type === 'diversion' && !diversionEffect.safeParse(effect).success) fail('invalid diversion effect', ['effect']);
  if ((type === 'cancellation' || type === 'closure') && Object.keys(effect).length > 0) {
    fail(`a ${type} has an empty effect`, ['effect']);
  }
}

/** Keeps only the known effect fields of each type (drops unknown ones, like the rest of the event). */
function knownEffect<T extends TypedPayload>(payload: T): T & { effect: Effect } {
  const effect: Effect =
    payload.type === 'delay'
      ? delayEffect.parse(payload.effect)
      : payload.type === 'diversion'
        ? diversionEffect.parse(payload.effect)
        : {};
  return { ...payload, effect };
}

export type Effect = { delayMinutes: number } | { notServedStops: StopLabel[] } | Record<string, never>;

const registeredPayload = z
  .object({ ...basePayload, version: z.literal(1), endedAt: z.null() })
  .superRefine(checkTypeRules)
  .transform(knownEffect);

const updatedPayload = z
  .object({ ...basePayload, version: z.number().int().min(2), endedAt: z.null(), previousAffected: affected })
  .superRefine(checkTypeRules)
  .transform(knownEffect);

const endedPayload = z
  .object({ ...basePayload, version: z.number().int().min(2), endedAt: utcInstant })
  .superRefine(checkTypeRules)
  .transform(knownEffect);

const envelope = {
  eventId: uuidV7,
  schemaVersion: z.literal(1),
  occurredAt: utcInstant,
  producer: z.literal('core-api'),
  correlationId: z.string().min(1).max(128),
};

const eventSchema = z.discriminatedUnion('eventType', [
  z.object({ ...envelope, eventType: z.literal('disruption.registered'), payload: registeredPayload }),
  z.object({ ...envelope, eventType: z.literal('disruption.updated'), payload: updatedPayload }),
  z.object({ ...envelope, eventType: z.literal('disruption.ended'), payload: endedPayload }),
]);

export type DisruptionEvent = z.output<typeof eventSchema>;
export type DisruptionEventType = DisruptionEvent['eventType'];

export type ParseResult = { success: true; event: DisruptionEvent } | { success: false; reason: string };

/**
 * Validates an already-parsed JSON value. Invalid events, unknown `eventType` and `schemaVersion` ≠ 1
 * are failures (FD-10 case 1: dead-letter).
 */
export function parseDisruptionEvent(value: unknown): ParseResult {
  const result = eventSchema.safeParse(value);
  if (result.success) return { success: true, event: result.data };
  const issue = result.error.issues[0];
  const where = issue?.path.length ? issue.path.join('.') : 'event';
  return { success: false, reason: `${where}: ${issue?.message ?? 'invalid event'}` };
}
