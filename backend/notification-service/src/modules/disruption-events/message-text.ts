/**
 * Title and body of a notification (DD-06 of `notifications` design §6; FD-08): a pure function of the
 * event, in European Portuguese, instants in Lisbon time as `dd/MM/yyyy HH:mm`.
 *
 * DD-06 fixes the phrase per type, the target forms per kind (singular/plural, "e mais N" after 3) and
 * the body parts. It does not say how to join lines and trips of the same disruption, nor the form for
 * several trips; this module joins the kinds with " e " and lists several trips as
 * "nas viagens das 08:15 para C, das 09:15 para D" (decided in DD-06 on 2026-12-10, PR #69 review).
 */
import type { DisruptionEvent, StopLabel, Targets } from './event.schemas.js';

export interface MessageText {
  title: string;
  body: string;
}

const MAX_TARGETS = 3;

const lisbon = new Intl.DateTimeFormat('pt-PT', {
  timeZone: 'Europe/Lisbon',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** `2026-12-09T07:00:00Z` → `09/12/2026 07:00` (Europe/Lisbon). */
export function formatLisbon(instant: string): string {
  const date = new Date(instant);
  if (Number.isNaN(date.getTime())) throw new RangeError(`Invalid instant: ${instant}`);
  const part = (type: Intl.DateTimeFormatPartTypes) => lisbon.formatToParts(date).find((p) => p.type === type)?.value ?? '';
  return `${part('day')}/${part('month')}/${part('year')} ${part('hour')}:${part('minute')}`;
}

type Kind = 'line' | 'trip' | 'stop';
interface Label {
  kind: Kind;
  text: string;
}

function labels(targets: Targets): Label[] {
  return [
    ...targets.lines.map((line) => ({ kind: 'line' as const, text: line.code })),
    ...targets.trips.map((trip) => ({
      kind: 'trip' as const,
      text: `das ${trip.departureLocalTime.slice(0, 5)} para ${trip.finalDestination}`,
    })),
    ...targets.stops.map((stop) => ({ kind: 'stop' as const, text: stop.name })),
  ];
}

const SINGULAR: Record<Kind, string> = { line: 'na linha', trip: 'na viagem', stop: 'na paragem' };
const PLURAL: Record<Kind, string> = { line: 'nas linhas', trip: 'nas viagens', stop: 'nas paragens' };

/** `{alvo}` of DD-06. */
function targetPhrase(targets: Targets): string {
  const all = labels(targets);
  const shown = all.slice(0, MAX_TARGETS);
  const groups: string[] = [];

  for (const kind of ['line', 'trip', 'stop'] as const) {
    const ofKind = shown.filter((label) => label.kind === kind);
    if (ofKind.length === 0) continue;
    // The plural is chosen by how many targets of this kind exist, not by how many are shown.
    const total = all.filter((label) => label.kind === kind).length;
    groups.push(`${total === 1 ? SINGULAR[kind] : PLURAL[kind]} ${ofKind.map((label) => label.text).join(', ')}`);
  }

  const phrase = groups.join(' e ');
  return all.length > MAX_TARGETS ? `${phrase} e mais ${all.length - MAX_TARGETS}` : phrase;
}

function sentence(event: DisruptionEvent): string {
  const { payload } = event;
  const target = targetPhrase(payload.targets);
  switch (payload.type) {
    case 'delay':
      return `Atraso de ${(payload.effect as { delayMinutes: number }).delayMinutes} min ${target}`;
    case 'cancellation':
      return `Cancelamento ${target}`;
    case 'diversion':
      return `Desvio ${target}`;
    case 'closure':
      return `Encerramento ${target}`;
  }
}

const TITLE_PREFIX: Record<DisruptionEvent['eventType'], string> = {
  'disruption.registered': '',
  'disruption.updated': 'Atualização: ',
  'disruption.ended': 'Terminou: ',
};

export function messageText(event: DisruptionEvent): MessageText {
  const { payload } = event;
  const parts: string[] = [];

  if (event.eventType === 'disruption.ended') {
    parts.push(`Terminou a ${formatLisbon(event.payload.endedAt)}.`);
  } else if (payload.endsAt) {
    parts.push(`De ${formatLisbon(payload.startsAt)} a ${formatLisbon(payload.endsAt)}.`);
  } else {
    parts.push(`A partir de ${formatLisbon(payload.startsAt)}.`);
  }

  if (payload.type === 'diversion') {
    const stops = (payload.effect as { notServedStops: StopLabel[] }).notServedStops;
    parts.push(`Paragens não servidas: ${stops.map((stop) => stop.name).join(', ')}.`);
  }

  if (payload.description) parts.push(payload.description);

  return { title: `${TITLE_PREFIX[event.eventType]}${sentence(event)}`, body: parts.join(' ') };
}
