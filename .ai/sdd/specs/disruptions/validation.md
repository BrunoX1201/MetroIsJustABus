# Validação — Perturbações da operação (`disruptions`)

**Requisitos do projeto cobertos:** FR-4, FR-6, FR-7, FR-8 · **Data:** 2026-12-10 (PL7)
**Estado:** em curso. TASK-DIS-08 (vista efetiva, função pura) implementada com testes unitários e TASK-DIS-04 (biblioteca de eventos, branch `feat/shared-events`), à espera de revisão. O contrato OpenAPI (TASK-DIS-02) está na branch `docs/disruptions-openapi`. As restantes tarefas estão por fazer.

## Âmbito e rastreabilidade

Cenário(s) completo(s) selecionado(s): o alvo mínimo de `tasks.md` (AC-01, AC-02, AC-07, AC-11, AC-13 e AC-19 pelo *endpoint* da viagem, AC-22). **Por fazer:** nenhum destes AC está validado de ponta a ponta. A TASK-DIS-08 cobre só a parte da decisão da vista efetiva (estado, atraso, paragens não servidas, perturbações aplicadas) e o estado calculado de uma perturbação, por testes unitários da função pura.
Tarefas concluídas: nenhuma revista. Em revisão: TASK-DIS-08. Trabalho por fazer: TASK-DIS-01 a TASK-DIS-07 e TASK-DIS-09 a TASK-DIS-19.

| Requisito / cenário | Tarefa | Localização no código | Identificador do teste | Resultado final |
|---|---|---|---|---|
| REQ-DIS-11 / AC-13 (parte da função) | TASK-DIS-08 | `backend/core-api/src/modules/disruptions/effective-view.ts` | `should show the delay on the targeted trip when its departure is inside the interval (AC-13)`; `should be scheduled when the occurrence departs on another day outside the interval (AC-13)` | Pass (unitário) |
| REQ-DIS-11 / AC-14 | TASK-DIS-08 | idem | `should keep the largest delay when two delays overlap (AC-14)` | Pass (unitário) |
| REQ-DIS-11 / AC-15 | TASK-DIS-08 | idem | `should be cancelled without delay when a cancellation and a line delay cover the departure (AC-15)`; `should keep another trip of the line delayed when only the line delay affects it (AC-15)` | Pass (unitário) |
| REQ-DIS-11 / AC-16; FD-03 | TASK-DIS-08 | idem | `should list the union of diversion and closure stops when both affect the trip (AC-16)`; `should limit not served stops to the stops the trip serves when a closure targets a stop off its route (AC-16, FD-03)` | Pass (unitário) |
| REQ-DIS-11 / AC-17 | TASK-DIS-08 | idem | `should leave the trip that departs before a closure starts scheduled and divert the later one (AC-17)` | Pass (unitário) |
| REQ-DIS-05, 11 / AC-18 (parte da função) | TASK-DIS-08 | idem | `should use the planned end so the earlier trip is delayed and the later one scheduled (AC-18)`; `should be expired when endsAt is at or before now (AC-18, FD-06)` | Pass (unitário) |
| REQ-DIS-04, 11 / AC-19 (parte da função) | TASK-DIS-08 | idem | `should keep the effect on trips that departed before a manual end and drop it after (AC-19)`; `should be ended when endedAt is set, even if also expired or not yet started (AC-19, FD-06)` | Pass (unitário) |
| REQ-DIS-11 / AC-33 (parte da vista) | TASK-DIS-08 | idem | `should be scheduled when the targeted trip has no departure in the interval (AC-33, FD-11)` | Pass (unitário) |
| REQ-DIS-11 / AC-34 (parte da vista) | TASK-DIS-08 | idem | `should divert only the trips that serve a not served stop when a line is diverted (AC-34)`; `should not divert a targeted trip that does not serve any not served stop (FD-02, R-05)` | Pass (unitário) |
| REQ-DIS-11 / AC-37 (parte da vista); DD-13 | TASK-DIS-08 | idem | `should evaluate the diversion on the route applicable to each service date (AC-37, DD-13)` | Pass (unitário) |
| REQ-DIS-11 / FD-02, FD-03 | TASK-DIS-08 | idem | `should hide the delay minutes when a diversion takes precedence over a delay (FD-03)`; `should hide not served stops when a cancellation takes precedence over a closure (FD-03)`; `should affect a trip of another line that serves the closed stop (FD-02)`; `should ignore disruptions on other lines, schedules or stops (FD-02)` | Pass (unitário) |
| REQ-DIS-11 / FD-04 | TASK-DIS-08 | idem (`isWithinEffectiveInterval`) | 4 testes `isWithinEffectiveInterval` | Pass (unitário) |
| REQ-DIS-05 / FD-06 | TASK-DIS-08 | idem (`computeDisruptionStatus`) | 5 testes `computeDisruptionStatus` | Pass (unitário) |
| AC-01..AC-12, AC-20..AC-32, AC-35, AC-36; partes de AC-13, AC-18, AC-19, AC-33, AC-34, AC-37 que não são da função | TASK-DIS-05 a 07, 09 a 19 | — | — | Not run (por fazer) |

## Evidência de execução

Diretório de trabalho e pré-requisitos: raiz do repositório (branch `feat/disruptions-effective-view`), `npm ci` já executado. Node `v26.12.1` na máquina (o `.nvmrc` pede Node 24; não se testou com Node 24). A função é pura: não precisa de PostgreSQL nem de RabbitMQ.

### TASK-DIS-08 — vista efetiva (função pura)

O que foi feito: `backend/core-api/src/modules/disruptions/effective-view.ts` exporta os tipos de entrada e saída (`TripOccurrence`, com a forma dos `plans` de `effectiveFor()` do `design.md` §4.3; `DisruptionForView`, união discriminada por `type`; `EffectiveView`, igual ao §4.3) e três funções puras: `computeEffectiveView(occurrence, disruptions)` (FD-02, FD-03, design §5.4), `isWithinEffectiveInterval(disruption, instant)` (FD-04) e `computeDisruptionStatus(disruption, now)` (FD-06, DD-04, com o relógio passado pelo chamador).

Testes primeiro. Escreveu-se `effective-view.test.ts` (27 testes) e um *stub* com as assinaturas, que devolvia sempre `scheduled` sem perturbações aplicadas, `false` no intervalo e `active` no estado.

- Comando inicial: `npx tsx --test backend/core-api/src/modules/disruptions/effective-view.test.ts`
  Resultado: exit 1; 27 testes, **7 pass e 20 fail, todos por `AssertionError`** (nenhum erro de import, de tipos ou de ambiente). Os 7 que passaram contra o *stub* são casos em que o resultado correto coincide com o do *stub* (viagem `scheduled` fora do intervalo, desvio que não toca a viagem, perturbações de outros alvos, AC-33; `endedAt` depois de `endsAt`; estado `active`). Ficam como proteção contra regressões. *Commit* `754b848`.
- Comando final: o mesmo, exit 0: **27 testes, 27 pass**. *Commit* `886824b`.
- `npm run typecheck` (raiz): exit 0. `npm run lint` (raiz): exit 0. Não foi preciso compilar `@metro/shared` antes.
- Extra: `npm test --workspace backend/core-api` → exit 0, 67 testes, 41 pass, 26 skipped (os de PostgreSQL saltam sem `TEST_DATABASE_URL`), 0 fail. `npm run build` (raiz) → exit 0.

Escolhas de apresentação que a spec não fixava, decididas pelo Miguel a 10/12 (sessão `S-20261210-M02`; não mudam o estado):

1. `applied` vem ordenado por `startsAt` e, em empate, por `id` (registado no `design.md` §4.3, passo 4). Antes mantinha a ordem de entrada.
2. `notServedStopIds` vem pela ordem do percurso da ocorrência (`stopIds`), sem repetidos. Confirmado.
3. Um instante que não se consegue ler lança `RangeError` (erro de programação, não regra de negócio). Confirmado.

Desempate do ponto 1 (sessão `S-20261210-M02`, branch já com *rebase* sobre `main` `4630850`):

- Vermelho: novo teste `should order applied disruptions with the same startsAt by id (design §4.3)`; `npx tsx --test --test-name-pattern "same startsAt" backend/core-api/src/modules/disruptions/effective-view.test.ts` → falha por `AssertionError` (ids pela ordem de entrada, `…002` antes de `…001`).
- Verde: `npx tsx --test backend/core-api/src/modules/disruptions/effective-view.test.ts` → exit 0, **28 testes, 28 pass**.
- `npm run lint` (raiz) → exit 0. `npm run typecheck` (raiz) → exit 0.
- `npm test --workspace backend/core-api` → exit 0: 105 testes, 53 pass, 0 fail, 47 skipped (PostgreSQL sem `TEST_DATABASE_URL`), 5 *todo* (testes pendentes da TASK-OBS-04, vindos de `main`). `npm run build` não corrido nesta sessão.

### TASK-DIS-02 — contrato OpenAPI (branch `docs/disruptions-openapi`)

O contrato está noutra branch; o resultado fica aqui porque este é o `validation.md` da funcionalidade.

- *Rebase* sobre `main` `4630850` (sessão `S-20261210-M02`): conflito em `backend/contracts/openapi/core-api.yaml` com `accounts-access`, `network-consultation` e `observability`, resolvido por união. O `main` já tinha um `UtcInstant` sem frações de segundo (rede); ficou só esse, e os exemplos de DIS perderam o `.000` (decisão do Miguel). O código de DIS terá de escrever instantes sem milissegundos.
- `TODO(OQ)` decididos pelo Miguel e registados no `design.md` §4.1/§4.2: filtros `lineId`/`stopId`/`tripId` casam com os alvos registados e combinam-se com E; `{disruptionId}` que não é UUID → `404`; `endsAt: null` no registo = omitido; `description: null` no `PATCH` apaga; ids repetidos ou mais de 100 numa lista → `400`. Confirmados sem mudança: `description: null` na resposta quando ausente, `notServedStopIds: []` no `PATCH` → `400`, perturbação sem alvo → `422 disruption-invalid-target`.
- `npx @redocly/cli@2.90.0 lint backend/contracts/openapi/core-api.yaml` → exit 0, válido, 5 avisos `operation-4xx-response` (todos de operações que já estavam em `main`: `/metrics`, `/ready`, `/v1/ticket-types`, `/v1/lines`, `/v1/stops`; o `main` sozinho dá os mesmos 5).

### TASK-DIS-04 — biblioteca de eventos em `@metro/shared`

Feita noutra branch: `feat/shared-events` (a partir de `main` `9c0b9ca`), porque é partilhada com `notifications`. A `feat/notifications-service` está empilhada sobre ela. O que foi feito: `backend/shared/src/events/` com `createEvent` (envelope, `eventId` UUID v7, `occurredAt` em UTC), `connect`/`assertTopology`/`assertConsumerQueue` (*exchange* `metro.events` *topic*, DLX `metro.dlx`, fila `<fila>.dlq`), `publish` (canal de confirmação, persistente, `messageId = eventId`, prazo de 5 s) e `consume` (*ack* manual, `ack`/`retry(atraso)`/`deadLetter(motivo)`, *prefetch* 1, exceção do *handler* tratada como `retry`).

- Vermelho: testes `src/events/envelope.test.ts` e `test/integration/events.integration.test.ts` com *stubs* → 12 testes, 12 falharam por asserção (corrido com `timeout`, porque o *stub* de `consume` deixava o canal pendurado). *Commit* `c3e3f4a`.
- Verde: `TEST_AMQP_URL=amqp://metro:metro_dev@127.0.0.1:5672 npm test --workspace backend/shared` → 11/11, 5 execuções seguidas. `npm run typecheck`, `npm run lint`, `npm run build`: exit 0. *Commit* `31b9c73`. (Com a `auth` da `feat/notifications-service`, a mesma workspace dá 20/20.)
- Não corrido: publicação pelo *outbox* do Core (TASK-DIS-09/10, por fazer).

## Uso de IA e decisões humanas

- Ferramenta/modelo: Claude Code, Claude Opus 5.5, sessão de agente `S-20261210-30` (subagente lançado pela sessão principal). Instrução representativa: "implementar a TASK-DIS-08: função pura `computeEffectiveView` e cálculo do estado (FD-06), com testes unitários dos casos de AC-13..AC-19, AC-34 e AC-37 que a função decide, testes primeiro; não inventar regras".
- Revisão humana e decisão significativa: **por fazer** (revisão do PR).
- Alterações aos artefactos do PL6: nenhuma.

## Limitações e reflexão

- Só a função pura está testada. As horas previstas (planeada + atraso) do AC-13 e do AC-26 não são calculadas aqui: segundo o `design.md` §4.3, calcula-as o *endpoint* da viagem a partir de `delayMinutes`. O AC-13 e o AC-19 pelo *endpoint* HTTP são da TASK-DIS-12; a parte do evento do AC-18, AC-34 e AC-37 é da TASK-DIS-09/10; `effectiveFor()` com dados reais é da TASK-DIS-11.
- A função confia nos dados que recebe: não volta a validar a FD-01 (por exemplo, um atraso com `stopIds` é ignorado nesses alvos, porque só o encerramento usa paragens como alvo, design §5.4). Também não verifica se os `stopIds` passados são os do plano aplicável (DD-13): é o chamador que os escolhe.
- Os IDs dos testes são fixos e ilustrativos, não os do *seed* do modelo de rede.
- Reflexão: por fazer (no fim da funcionalidade).
