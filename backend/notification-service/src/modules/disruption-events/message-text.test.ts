/**
 * Notification texts (DD-06 of `notifications` design §6), with the three examples the design gives
 * and the rules of the template table.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parseDisruptionEvent, type DisruptionEvent } from './event.schemas.js';
import { formatLisbon, messageText } from './message-text.js';

const examples = new URL('../../../../contracts/events/examples/', import.meta.url);
function example(name: string): DisruptionEvent {
  const result = parseDisruptionEvent(JSON.parse(readFileSync(new URL(name, examples), 'utf8')));
  if (!result.success) throw new Error(result.reason);
  return result.event;
}

const E_reg = example('disruption.registered.v1.example.json');
const E_upd = example('disruption.updated.v1.example.json');
const E_end = example('disruption.ended.v1.example.json');
const E_div = example('disruption.registered.v1.diversion.example.json');

function withPayload(event: DisruptionEvent, change: Partial<DisruptionEvent['payload']>): DisruptionEvent {
  return { ...event, payload: { ...event.payload, ...change } } as DisruptionEvent;
}

const line = (code: string, n: number) => ({ id: `00000000-0000-0000-0001-00000000000${n}`, code });
const stop = (name: string, n: number) => ({ id: `00000000-0000-0000-0002-00000000000${n}`, name });

test('should build the texts of the registered example when it is a delay on a line (DD-06)', () => {
  assert.deepEqual(messageText(E_reg), {
    title: 'Atraso de 10 min na linha U1',
    body: 'De 09/12/2026 07:00 a 09/12/2026 10:00. Trânsito condicionado por obras.',
  });
});

test('should build the texts of the diversion example when it diverts a trip (DD-06)', () => {
  assert.deepEqual(messageText(E_div), {
    title: 'Desvio na viagem das 08:15 para Paragem Exemplo C',
    body: 'A partir de 09/12/2026 08:00. Paragens não servidas: Paragem Exemplo B. Rua cortada; a paragem Exemplo B não é servida.',
  });
});

test('should build the texts of the ended example when the disruption ends (DD-06)', () => {
  assert.deepEqual(messageText(E_end), {
    title: 'Terminou: Atraso de 15 min na linha U1',
    body: 'Terminou a 09/12/2026 09:30. Trânsito condicionado por obras.',
  });
});

test('should prefix the title with Atualização when the disruption is updated', () => {
  assert.deepEqual(messageText(E_upd), {
    title: 'Atualização: Atraso de 15 min na linha U1',
    body: 'De 09/12/2026 07:00 a 09/12/2026 11:00. Trânsito condicionado por obras.',
  });
});

test('should use the plural and list the codes when there are several lines', () => {
  const event = withPayload(E_reg, {
    type: 'cancellation',
    effect: {},
    targets: { lines: [line('U1', 1), line('U2', 2)], stops: [], trips: [] },
  });

  assert.equal(messageText(event).title, 'Cancelamento nas linhas U1, U2');
});

test('should name the stops when a closure targets stops', () => {
  const one = withPayload(E_reg, { type: 'closure', effect: {}, targets: { lines: [], trips: [], stops: [stop('Aliados', 1)] } });
  const two = withPayload(E_reg, {
    type: 'closure',
    effect: {},
    targets: { lines: [], trips: [], stops: [stop('Aliados', 1), stop('Bolhão', 2)] },
  });

  assert.equal(messageText(one).title, 'Encerramento na paragem Aliados');
  assert.equal(messageText(two).title, 'Encerramento nas paragens Aliados, Bolhão');
});

test('should show the first 3 targets and "e mais N" when there are more than 3', () => {
  const event = withPayload(E_reg, {
    targets: { lines: [line('U1', 1), line('U2', 2), line('U3', 3), line('U4', 4), line('U5', 5)], stops: [], trips: [] },
  });

  assert.equal(messageText(event).title, 'Atraso de 10 min nas linhas U1, U2, U3 e mais 2');
});

test('should omit the description when it is null', () => {
  const event = withPayload(E_reg, { description: null });

  assert.equal(messageText(event).body, 'De 09/12/2026 07:00 a 09/12/2026 10:00.');
});

test('should format instants in Lisbon time including summer time', () => {
  assert.equal(formatLisbon('2026-12-09T07:00:00Z'), '09/12/2026 07:00');
  assert.equal(formatLisbon('2026-07-01T07:00:00Z'), '01/07/2026 08:00');
  assert.equal(formatLisbon('2026-12-31T23:59:59.999Z'), '31/12/2026 23:59');
});
