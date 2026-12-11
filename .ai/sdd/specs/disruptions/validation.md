# Validação — Perturbações da operação (`disruptions`)

**Requisitos do projeto cobertos:** FR-4, FR-6, FR-7, FR-8 · **Data:** 2026-12-10 (PL7)
**Estado:** em curso. Feitas e à espera de revisão: TASK-DIS-02 (contrato), 04 (eventos), 05 (migrações), 06 (testes de aceitação AC-01..AC-24), 07 (*outbox* e *relay*), 08 (vista efetiva), 09, 10 e 11 (registo, alteração, fim, consultas e `effectiveFor()`), na branch `feat/disruptions-persistence` (sessão `S-20261211-M03`). Por fazer: TASK-DIS-03 (fecho formal com o David), 12 a 19 e os testes de AC-27..AC-34, AC-36 e AC-37.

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
| REQ-DIS-01, 05, 08, 09 / AC-01 | TASK-DIS-09 | `disruptions.service.ts` (`registerDisruption`), `disruptions.routes.ts` | `should register a delay with version 1, an audit row and a registered event when staff post it (AC-01)` | Pass (integração, PostgreSQL) |
| REQ-DIS-06 / AC-02, AC-03, AC-04 | TASK-DIS-09 | idem (`idempotent`) | `… (AC-02)`, `… (AC-03)`, `… (AC-04)` em `disruptions.acceptance.test.ts` | Pass |
| REQ-DIS-07 / AC-05 | TASK-DIS-09, 11 | `disruptions.routes.ts` (`requireRole`, `optionalAuth`) | `… (AC-05)` | Pass |
| REQ-DIS-02 / AC-06 | TASK-DIS-09 | `disruptions.schemas.ts`, `checkRules` | `… (AC-06)` | Pass (após correção do teste, ver abaixo) |
| REQ-DIS-03, 08, 09 / AC-07..AC-10 | TASK-DIS-10 | `updateDisruption`, `updateVersioned` | `… (AC-07)` … `… (AC-10)`; AC-09 20/20 seguidas | Pass |
| REQ-DIS-04, 13 / AC-11, AC-12 | TASK-DIS-10 | `endDisruption` | `… (AC-11)`, `… (AC-12)` | Pass |
| REQ-DIS-11 / AC-13..AC-19 (pela função, com dados reais) | TASK-DIS-11 | `effectiveFor()` | `disruptions.effective.test.ts`: `… (AC-13)` … `… (AC-19)` | Pass (sem o *endpoint* da viagem, TASK-DIS-12) |
| REQ-DIS-05, 12 / AC-20 | TASK-DIS-11 | `listDisruptionsPage`, `listDisruptions` | `… (AC-20)` | Pass |
| REQ-DIS-08 / AC-21 | TASK-DIS-09, 10 | transação única; `fail()` → 503 | `… (AC-21)` | Pass |
| REQ-DIS-10 / AC-22, AC-23 | TASK-DIS-07 | `outbox.repository.ts`, `outbox.relay.ts` | `outbox.relay.test.ts`: `… (AC-22)`, `… (AC-23)` | Pass (PostgreSQL + RabbitMQ; AC-23 com *proxy* TCP, R-13) |
| REQ-DIS-13 / AC-24 | TASK-DIS-10 | `recordAndPublish` (`after` = corpo) | `… (AC-24)` | Pass |
| Migrações (§3) | TASK-DIS-05 | `migrations/1797000000000_disruptions.sql`, `1797000000001_outbox.sql` | `disruptions.migration.test.ts` (5 testes) | Pass |
| AC-25, AC-26, AC-27..AC-37; AC-13 e AC-19 pelo *endpoint* da viagem | TASK-DIS-12 a 19 | — | — | Not run (por fazer) |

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

### TASK-DIS-05, 06, 07, 09, 10, 11 (sessão `S-20261211-M03`, 2026-12-11)

Diretório de trabalho: *worktree* `C:\Users\Miguel\dev\metro\dis-persist`, branch `feat/disruptions-persistence`, a partir de `origin/feat/shared-events` (`3fa9209`, PR #68) com *merge* de `feat/disruptions-effective-view` (`7351dfe`, TASK-DIS-08), `docs/disruptions-openapi` (`2e47986`, contrato TASK-DIS-02) e `origin/main` (`d95f379`). Windows 11, Node v24. PostgreSQL 17 e RabbitMQ do projeto compose `metro` (já a correr), com `TEST_DATABASE_URL=postgres://metro_core:…@127.0.0.1:55432/metro_core` e `TEST_AMQP_URL=amqp://metro:…@127.0.0.1:5672`. Linha de base antes de mudar código: `npm test --workspace backend/core-api` → 112 testes, 107 pass, 0 fail, 5 `todo`.

**Rede (R-21):** as migrações e funções de `network-consultation` não estão em `main` nem em PR aberto. Os testes usam a rede em memória `test/support/network.ts` (dados comuns de §7: `L1`, `L2`, `S_in`, `S_in2`, `S_out`, `T1`, `T2`, `T3`, `T4`) através da interface `NetworkReader`. Datas de inverno (`D` = 2026-12-14), em que Lisboa = UTC.

- **TASK-DIS-05.** Vermelho: `npx tsx --conditions=development --test test/integration/disruptions.migration.test.ts` → 5 testes, 0 pass, 5 fail (`AssertionError: expected SQLSTATE 23514, got error: relation "disruptions" does not exist` e equivalentes). *Commit* `f20de37`. Verde: o mesmo comando → 5/5 pass. *Commit* `dfc2595`. Extra: numa base vazia, `npm run migrate -- up` corre as 4 migrações; `down 2` e `up` outra vez terminam sem erro.
- **TASK-DIS-06.** Testes `disruptions.acceptance.test.ts` (AC-01..AC-12, AC-20, AC-21, AC-24), `disruptions.effective.test.ts` (AC-13..AC-19, pela `effectiveFor()`) e `outbox.relay.test.ts` (AC-22, AC-23), com *stubs* de `effectiveFor`, `outbox.add` e `startOutboxRelay`. Vermelho: `npx tsx --conditions=development --test` dos três ficheiros → **24 testes, 0 pass, 24 fail, todos `ERR_ASSERTION`** (por exemplo `404 !== 201` com `Cannot POST /v1/disruptions`; `the committed event did not reach the queue`). Nenhum erro de import, de tipos ou de ambiente. *Commit* `c455a83`. **Revisão humana dos testes: por fazer** (a TASK-DIS-06 só fica concluída com ela).
- **TASK-DIS-07.** `npx tsx … --test src/config.test.ts test/integration/outbox.relay.test.ts` → 10 testes, 9 pass; AC-22 passa; AC-23 continua vermelho (`404`), porque precisa do registo (TASK-DIS-09). *Commit* `95625b6`.
- **TASK-DIS-09, 10, 11.** Primeira execução dos três ficheiros: 24 testes, 23 pass, 1 fail (AC-06, caso `f=now`: `400 … The Idempotency-Key header is missing or invalid.`). Ver "Correção de um teste" abaixo. Depois da correção: AC-06 pass; **24/24**. AC-09: `--test-name-pattern "AC-09"` corrido **20 vezes seguidas, 20 pass**. *Commit* `1d3fad1`.
- **Final (raiz, mesmo ambiente):** `npm run lint` → 0; `npm run typecheck` → 0; `npm run build` → 0; `npm test` → 0: `@metro/shared` 26/26; `@metro/core-api` 144 testes, 139 pass, 0 fail, 5 `todo` (os 5 `todo` são da TASK-OBS-04, de `main`); `validation-service` e `notification-service` 2 pass, 4 `todo` cada.
- **Smoke em contentor (parcial).** O `docker compose --profile container up` completo não correu: o PostgreSQL e o RabbitMQ locais são do projeto compose de outra *worktree* (`events`, outro chat) e a porta 8080 está ocupada; subir o perfil `container` recriava ou colidia com esses contentores. Em vez disso: `docker build --build-arg SERVICE=core-api -f backend/Dockerfile .` (etiqueta `metro-local/core-api:dis-persist`) → exit 0; base temporária `metro_core_dis_smoke` com as migrações; contentor na rede `metro_default` com `RABBITMQ_URL` e `WORKERS` por omissão (`on`): `GET /health` → `{"status":"ok","service":"core-api"}`; `GET /v1/disruptions` → `{"items":[],"nextCursor":null}`; `POST /v1/disruptions` sem token → `401`; com token de pessoal → `422 disruption-target-not-found` (sem rede, R-21); uma linha inserida em `outbox_events` ficou com `published_at` preenchido em menos de 2 s (*relay* dentro do contentor). Contentor, base e imagem apagados no fim. `scripts/smoke.mjs` **não corrido**.

**Correção de um teste (princípio 20), aprovada pelo Miguel a 2026-12-11 (sessão `S-20261211-M07`).** No AC-06, os rótulos de dois casos (`f=now` e `f<now`) entravam na `Idempotency-Key` (`dis-ac06-rule-f=now`), e `=`/`<` não são válidos pela FD-07: o pedido dava `400` antes de chegar à regra do intervalo. O AC-06 pede uma chave nova e válida em cada caso; mudaram só os rótulos (`f-now`, `f-past`). As asserções e os dados não mudaram. O teste foi escrito nesta sessão e ainda não tinha revisão humana.

### TASK-DIS-20 — `/worker-health` e drenagem do *relay* (sessão `S-20261211-M16`, 2026-12-11)

**Decisões (Miguel, 2026-12-11, sessão `S-20261211-M16`):** aceites as 5 propostas: "pronto" no *relay* = canal aberto e último ciclo sem erro; no consumidor = registado na fila; `WORKERS=off` → `503`; no fecho, a espera de nova tentativa termina logo com *nack* e *requeue*; bloqueio no Nginx como o `/ready` (fica para depois do #67, que mexe nas mesmas linhas de `frontend/nginx.conf`, fora deste chat). O limite de saída forçada ficou em 25 s, abaixo dos 30 s do `docker stop -t 30` (#65), para o código de saída ser do processo.

Ambiente: `TEST_DATABASE_URL=postgres://postgres:…@127.0.0.1:55432/postgres TEST_AMQP_URL=amqp://metro:…@127.0.0.1:5672` (compose local, projeto `metro-m16`), Node 26 local.

- **Vermelho (antes do código):** `npx tsx --conditions=development --test --test-name-pattern "AC-38" test/integration/outbox.relay.test.ts` → 2 fail por `AssertionError` (`/worker-health` respondia `404`, esperado `503 {status:"not_ready"}` / `{status:"workers_off"}`).
- **AC-39 não ficou vermelho:** em `main` o processo já saía com código `0` logo após o `SIGTERM` com o *relay* em espera de religação (verificado à mão: `exit=0 after 0s`). O teste fica como regressão. A mudança do `index.ts` (parar o *relay* em paralelo com o fecho do servidor, sem esperar pelas ligações HTTP, e a saída forçada aos 25 s) **não tem teste que a prove**; o caso dos 25 s não se testa sem um processo pendurado.
- Primeira versão do teste de AC-39 com `PORT=0` (a configuração recusa) — defeito do teste, corrigido para `39502` antes de correr contra o código novo.
- **Verde:** `npm test --workspace backend/core-api` → 151 testes, 146 pass, 0 fail, 5 `todo` (OBS-04/06). `npm run lint`, `npm run typecheck`, `npm run build` com código 0.
- **Manual:** `index.ts` com `WORKERS=on` e RabbitMQ real: `/worker-health` → `503 not_ready` com a base inacessível **e** com uma base sem migrações (o ciclo falha por falta de `outbox_events`); `SIGTERM` → `exit=0`. O `200` com a base migrada está provado só pelo teste AC-38.
- **Não verificado:** o *healthcheck* do `core-worker` do #65 num ensaio real com as duas cores; o bloqueio no Nginx.

## Uso de IA e decisões humanas

- Ferramenta/modelo: Claude Code, Claude Opus 5.5, sessão de agente `S-20261210-30` (subagente lançado pela sessão principal). Instrução representativa: "implementar a TASK-DIS-08: função pura `computeEffectiveView` e cálculo do estado (FD-06), com testes unitários dos casos de AC-13..AC-19, AC-34 e AC-37 que a função decide, testes primeiro; não inventar regras".
- Revisão humana e decisão significativa: **por fazer** (revisão do PR).
- Alterações aos artefactos do PL6: nenhuma até 10/12. Sessão `S-20261211-M03` (Claude Code, Claude Opus 5.5, instrução: "TASK-DIS-05, 06, 07, 09, 10, 11, uma de cada vez, testes primeiro; não esperar por David, Gonçalo ou João e documentar as recomendações no `review.md`"): `design.md` §9 passa a `WORKERS`/`RABBITMQ_URL` (ADR-0014); `review.md` R-21 a R-24, por rever.

## Limitações e reflexão

- Só a função pura está testada. As horas previstas (planeada + atraso) do AC-13 e do AC-26 não são calculadas aqui: segundo o `design.md` §4.3, calcula-as o *endpoint* da viagem a partir de `delayMinutes`. O AC-13 e o AC-19 pelo *endpoint* HTTP são da TASK-DIS-12; a parte do evento do AC-18, AC-34 e AC-37 é da TASK-DIS-09/10; `effectiveFor()` com dados reais é da TASK-DIS-11.
- A função confia nos dados que recebe: não volta a validar a FD-01 (por exemplo, um atraso com `stopIds` é ignorado nesses alvos, porque só o encerramento usa paragens como alvo, design §5.4). Também não verifica se os `stopIds` passados são os do plano aplicável (DD-13): é o chamador que os escolhe.
- Os IDs dos testes são fixos e ilustrativos, não os do *seed* do modelo de rede.
- **Sessão `S-20261211-M03`:** sem modelo de rede em `main`, nenhum alvo real existe em produção (`422`, R-21); os testes usam uma rede em memória com um só percurso por horário e sem mudança de hora, por isso o AC-37 (versões do horário) e a conversão `Europe/Lisbon` não estão cobertos. A expansão do evento só é verificada contra o JSON Schema (AC-01, AC-07, AC-11) e pela presença de `T1` em `affected.tripIds` (AC-01); o AC-31, AC-32 e AC-34 (conteúdo exato de `affected`) ainda não têm teste. Em produção o *relay* não corre até haver contentores de *workers* (R-22). O `scripts/smoke.mjs` e o perfil `container` completo não correram nesta sessão.
- Reflexão: por fazer (no fim da funcionalidade).
