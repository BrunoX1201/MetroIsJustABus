// TASK-NET-12 (Red): web navigation of the network (AC-08), against the shapes of
// backend/contracts/openapi/core-api.yaml. Responses are simulated; AC-08 in the browser is NET-13.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { saveSession } from '../src/auth/apiFetch.ts';
import { installSessionStorage, json, stubFetch } from '../src/testSupport.ts';
import {
  formatRoute, lineRoute, lisbonDate, lisbonTime, load, parseRoute, searchLines, tripPath, tripRows,
} from '../src/network/networkApi.ts';

const U3 = { id: '01900000-0000-7000-8000-000000000103', code: 'U3', name: 'U3', lineType: 'urban' };
const S2 = { id: '01900000-0000-7000-8000-000000000105', code: 'S2', name: 'Coimbra B - Taveiro', lineType: 'suburban' };
const B = { id: '01900000-0000-7000-8000-000000000473', code: 'cbr_mm031', name: 'Coimbra B' };
const A = { id: '01900000-0000-7000-8000-000000000472', code: 'cbr_mm030', name: 'Arnado' };
const R = { id: '01900000-0000-7000-8000-000000000476', code: 'cbr_mm001', name: 'República' };
const U3_DETAIL = { ...U3, patterns: [{ direction: 'P-S', patternNo: 1, stopIds: [B.id, A.id, R.id] }] };
const TRIP = '01900000-0000-7000-8001-202607100500';
const SCHEDULE = '01900000-0000-7000-8000-000000000405';
const plan = { scheduleId: SCHEDULE, lineId: U3.id, direction: 'P-S', finalDestination: 'República (asc)' };
const concrete = { ...plan, id: TRIP, tripId: TRIP, materialized: true, serviceDate: '2026-07-10', departureAt: '2026-07-10T04:25:00Z' };
const forecast = { ...plan, id: null, tripId: null, materialized: false, serviceDate: '2026-08-14', departureAt: '2026-08-14T04:25:00Z' };
const stopTimes = [
  { position: 1, stopId: B.id, plannedAt: '2026-07-10T04:25:00Z', passageLocalDate: '2026-07-10' },
  { position: 2, stopId: A.id, plannedAt: '2026-07-10T04:26:18Z', passageLocalDate: '2026-07-10' },
  { position: 3, stopId: R.id, plannedAt: '2026-07-10T04:33:35Z', passageLocalDate: '2026-07-10' },
];
const scheduled = { status: 'scheduled', delayMinutes: null, notServedStopIds: [], applied: [] };
const names = new Map([B, A, R].map((stop) => [stop.id, stop.name]));

beforeEach(() => { installSessionStorage(); });
const signIn = () => saveSession({ accessToken: 'tkn', tokenType: 'Bearer', expiresIn: 900 });

for (const who of ['visitante', 'passageiro com sessão'] as const) {
  test(`${who}: a lista de linhas vem de GET /api/v1/lines e mostra o que o Core devolve (AC-08)`, async () => {
    if (who !== 'visitante') signIn();
    const calls = stubFetch(json(200, [U3, S2]));

    assert.deepEqual(await load('/api/v1/lines'), { kind: 'ready', data: [U3, S2] });
    assert.equal(calls[0]?.url, '/api/v1/lines');
    assert.equal(new Headers(calls[0]?.init.headers).get('Authorization'), who === 'visitante' ? null : 'Bearer tkn');
  });
}

test('lista vazia é o estado "vazio", não um erro', async () => {
  stubFetch(json(200, []));
  assert.deepEqual(await load('/api/v1/stops'), { kind: 'empty' });
});

test('erros: 404 diz o que não existe, 5xx e falha de rede dizem que está indisponível, em PT-PT', async () => {
  const notFound = { type: 'https://metroisjustabus.example/problems/line-not-found', title: 'Line not found', status: 404 };
  stubFetch(json(404, notFound), json(503, {}), new TypeError('Failed to fetch'));

  assert.deepEqual(await load(`/api/v1/lines/${U3.id}`), { kind: 'error', message: 'Não encontrámos o que procuras na rede.' });
  assert.deepEqual(await load('/api/v1/lines'), { kind: 'error', message: 'A informação da rede está indisponível. Tenta de novo dentro de momentos.' });
  assert.deepEqual(await load('/api/v1/lines'), { kind: 'error', message: 'A informação da rede está indisponível. Tenta de novo dentro de momentos.' });
});

test('pesquisa por código ou nome da linha, e por nome de paragem servida (sem acentos nem maiúsculas)', () => {
  const details = [U3_DETAIL, { ...S2, patterns: [{ direction: 'P-S', patternNo: 1, stopIds: [B.id] }] }];
  assert.deepEqual(searchLines(details, names, 'u3').map((line) => line.code), ['U3']);
  assert.deepEqual(searchLines(details, names, 'taveiro').map((line) => line.code), ['S2']);
  assert.deepEqual(searchLines(details, names, 'republica').map((line) => line.code), ['U3']);
  assert.deepEqual(searchLines(details, names, 'coimbra b').map((line) => line.code), ['U3', 'S2']);
  assert.deepEqual(searchLines(details, names, '  ').map((line) => line.code), ['U3', 'S2']);
  assert.deepEqual(searchLines(details, names, 'zzz'), []);
});

test('o detalhe da linha mostra o percurso pela ordem de stopIds de cada sentido', () => {
  assert.deepEqual(lineRoute(U3_DETAIL, names), [{ direction: 'P-S', patternNo: 1, stops: ['Coimbra B', 'Arnado', 'República'] }]);
  assert.deepEqual(lineRoute({ ...U3_DETAIL, patterns: [] }, names), []);
});

test('horas e datas em Lisboa (verão e inverno)', () => {
  assert.equal(lisbonTime('2026-07-10T04:25:00Z'), '05:25');
  assert.equal(lisbonTime('2026-12-11T23:30:00Z'), '23:30');
  assert.equal(lisbonDate(new Date('2026-07-10T23:30:00Z')), '2026-07-11');
});

test('navegação por URL: cada página tem um endereço que se pode recarregar (DD-05)', () => {
  const routes = [
    { page: 'lines' },
    { page: 'line', id: U3.id, date: '2026-07-10' },
    { page: 'stop', id: B.id, date: '2026-07-10' },
    { page: 'trip', id: TRIP },
    { page: 'schedule', scheduleId: SCHEDULE, serviceDate: '2026-08-14' },
  ] as const;
  for (const route of routes) assert.deepEqual(parseRoute(formatRoute(route)), route);
  assert.equal(formatRoute({ page: 'trip', id: TRIP }), `#/viagens/${TRIP}`);
  assert.deepEqual(parseRoute(''), { page: 'lines' });
  assert.deepEqual(parseRoute('#/qualquer/coisa'), { page: 'lines' });
});

test('ambas as identidades: concreta abre por UUID, previsão abre por horário e data de serviço', () => {
  assert.equal(tripPath(concrete), `/api/v1/trips/${TRIP}`);
  assert.equal(tripPath(forecast), `/api/v1/schedules/${SCHEDULE}/trips/2026-08-14`);
  assert.deepEqual(parseRoute(formatRoute({ page: 'trip', id: TRIP })), { page: 'trip', id: TRIP });
});

test('detalhe da viagem sem perturbação: paragens pela ordem, só com a hora planeada', () => {
  const rows = tripRows({ ...concrete, effectiveView: scheduled, stopTimes }, names);
  assert.deepEqual(rows, [
    { stop: 'Coimbra B', planned: '05:25', expected: null, notServed: false },
    { stop: 'Arnado', planned: '05:26', expected: null, notServed: false },
    { stop: 'República', planned: '05:33', expected: null, notServed: false },
  ]);
});

test('detalhe da viagem com atraso: mantém a hora planeada e mostra a prevista (AC-26)', () => {
  const delayed = { status: 'delayed', delayMinutes: 10, notServedStopIds: [], applied: [{ id: '01900000-0000-7000-8000-000000000901', type: 'delay', version: 1 }] };
  const late = stopTimes.map((time) => ({ ...time, expectedAt: new Date(Date.parse(time.plannedAt) + 600_000).toISOString().replace('.000', '') }));
  const rows = tripRows({ ...concrete, effectiveView: delayed, stopTimes: late }, names);
  assert.deepEqual(rows.map((row) => [row.planned, row.expected]), [['05:25', '05:35'], ['05:26', '05:36'], ['05:33', '05:43']]);
});

test('detalhe da viagem desviada: marca as paragens não servidas sem as tirar do plano (AC-26)', () => {
  const diverted = { status: 'diverted', delayMinutes: null, notServedStopIds: [A.id], applied: [] };
  const rows = tripRows({ ...forecast, effectiveView: diverted, stopTimes }, names);
  assert.deepEqual(rows.map((row) => [row.stop, row.notServed]), [['Coimbra B', false], ['Arnado', true], ['República', false]]);
});
