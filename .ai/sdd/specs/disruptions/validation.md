# Validação — Perturbações da operação (`disruptions`)

**Requisitos do projeto cobertos:** FR-4, FR-6, FR-7, FR-8 · **Data:** 2026-12-10 (PL7)
**Estado:** em curso. Feitas e à espera de revisão: TASK-DIS-02 (contrato), 04 (eventos), 05 (migrações), 06 (testes de aceitação AC-01..AC-24, AC-27..AC-34, AC-36, AC-37), 07 (*outbox* e *relay*), 08 (vista efetiva), 09, 10 e 11 (registo, alteração, fim, consultas e `effectiveFor()`), 13 (contrato dos eventos) e 14 (página web do pessoal). As 09/10/11 estão na branch `feat/disruptions-persistence` (sessão `S-20261211-M03`) e o resto na `feat/disruptions-tail` (sessão `S-20261211-M09`). Bloqueadas pela rede do David (NET-11, *endpoint* e página da viagem): TASK-DIS-12, 15, 19 e o AC-26 da 16. Por decidir: TASK-DIS-18 (*Could*). Por fazer: TASK-DIS-03 (fecho formal com o David) e a revisão humana dos testes.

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
| REQ-DIS-06 / AC-27, AC-28, AC-29 | TASK-DIS-09, 10 | `idempotent()` em `disruptions.service.ts` | `disruptions.more.test.ts`: `… (AC-27)`, `… (AC-28)`, `… (AC-29)`; AC-27/AC-28 20/20 seguidas | Pass |
| REQ-DIS-07 / AC-30 | TASK-DIS-10 | `disruptions.routes.ts` (`requireRole`) | `… (AC-30)` | Pass |
| REQ-DIS-03, 09 / AC-31 | TASK-DIS-10 | `updateDisruption`, `computeAffected` | `… (AC-31)` | Pass |
| REQ-DIS-09 / AC-32 | TASK-DIS-09 | `affected.ts` (`computeAffected`) | `… (AC-32)` | Pass (ver limitações: o filtro "partida nesse dia" não se distingue com estes dados) |
| REQ-DIS-01, 04 / AC-33 | TASK-DIS-09, 10 | `registerDisruption`, `endDisruption` | `… (AC-33)` | Pass |
| REQ-DIS-09, 11 / AC-34 | TASK-DIS-09, 11 | `computeAffected` (R-05), `effectiveFor()` | `… (AC-34)` | Pass |
| REQ-DIS-02, 09, 11 / AC-36 | TASK-DIS-09, 11 | `checkRules` (alvo inexistente), `effectiveFor()` | `… (AC-36)` | Pass |
| REQ-DIS-09, 11 / AC-37; DD-13 | TASK-DIS-09, 11 | `computeAffected` (percurso por ocorrência), `effectiveFor()` | `… (AC-37)` (2 testes) | Pass (rede em memória com versões, R-21) |
| REQ-DIS-09 / DD-09 | TASK-DIS-13 | eventos do *outbox* | `disruption-events.contract.test.ts` (2 testes) | Pass |
| REQ-DIS-14 / AC-25 (parte do cliente) | TASK-DIS-14 | `frontend/src/disruptions/disruptionsApi.ts`, `DisruptionsView.tsx` | `disruptionsApi.test.ts` (5 testes) | Pass (unitário); AC-25 de ponta a ponta: Not run (sem rede, o registo dá `422`, R-21) |
| REQ-DIS-11, 15 / AC-13 e AC-19 pelo *endpoint*, AC-26 | TASK-DIS-12, 15, 16 | — | — | Blocked (NET-11, *endpoint* e página da viagem do David) |
| REQ-DIS-16 / AC-35 | TASK-DIS-19 | — | — | Blocked (listas do David, OQ-5) |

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

### AC-27..AC-34, AC-36, AC-37 e TASK-DIS-12..19 (sessão `S-20261211-M09`, 2026-12-11)

Diretório de trabalho: *worktree* com a branch `feat/disruptions-tail`, cortada de `feat/disruptions-persistence` (`ecd45e6`). Arch Linux, Node v22.20.0 (o `.nvmrc` pede 24; as imagens usam Node 24). `npm ci` → exit 0.

**Ambiente.** O kernel da máquina foi atualizado sem reinício (a correr 7.3.6, módulos instalados só de 7.3.8), por isso o Docker não consegue criar as regras de DNAT: não publica portas, o DNS interno entre contentores não resolve e o `npm ci` dentro do `docker build` não tem DNS (`EAI_AGAIN`). Contornou-se sem tocar no repositório, com ficheiros de *override* fora dele: PostgreSQL e RabbitMQ do compose deste projeto sem portas publicadas, acedidos pelo IP do contentor (`TEST_DATABASE_URL=postgres://metro_core:…@172.18.0.3:5432/metro_core`, `TEST_AMQP_URL=amqp://metro:…@172.18.0.2:5672`); `build.network: host` no `docker compose build`; no perfil `container`, rede com sub-rede fixa (`172.30.0.0/24`), IP fixo e `extra_hosts` para cada serviço. Linha de base antes de mudar código: os 4 ficheiros de DIS (`disruptions.*.test.ts`, `outbox.relay.test.ts`) → 29 testes, 29 pass.

**AC-27..AC-34, AC-36, AC-37 (resto da TASK-DIS-06).** Ficheiro novo `test/integration/disruptions.more.test.ts` (11 testes). A rede em memória (`test/support/network.ts`) passou a ter versões publicadas por horário (`publishVersion`, `resetNetwork`), com o percurso da versão de maior `effectiveFrom` ≤ data de serviço (regra do `network-model.md`), para o AC-37.

- Estes AC são cobertos por código que já existia (TASK-DIS-09/10/11, sessão M03), por isso **não houve fase vermelha contra um *stub***: os testes foram escritos depois da implementação. Primeira execução: 11 testes, 9 pass, 2 fail, ambos por defeito do próprio teste, corrigidos antes de qualquer mudança de código e sem mexer em asserções do AC: (1) AC-30: o *helper* recebia `undefined` como token e o parâmetro por omissão punha o token do `ST1` (o pedido saía autenticado, `200`); passou a `''` (sem cabeçalho). (2) AC-33: o domingo dos dados comuns (13/12) é anterior ao relógio (`D` = 14/12 07:30), por isso o `endsAt` estava no passado (`422`, R-10); passou ao domingo seguinte (20/12). Depois, o AC-33 falhou na consulta de `T1` ao domingo (`delayed`): o teste pedia uma ocorrência que `T1` não tem (só corre em dias úteis), coisa que o *endpoint* da viagem nunca pede; a verificação passou a ser nos dias úteis à volta. Final: `npx tsx --conditions=development --test test/integration/disruptions.more.test.ts` → **11/11 pass**. *Commit* `2321424`.
- AC-27 e AC-28: `--test-name-pattern "AC-2[78]"` corrido **20 vezes seguidas: 20 pass, 0 fail**.
- **Verificação por mutação** (para mostrar que os testes falham por asserção quando o comportamento muda; mutantes revertidos com `git checkout`): M1 (`idempotent()` responde `409` em vez de repetir) → AC-27 e AC-28 falham; M2 (sem o filtro R-05 do desvio em `computeAffected`) → AC-34 e AC-37 (registo antes da versão 2) falham; M3 (encerramento sem o filtro "serve a paragem no intervalo") → **nenhum falha**: com estes dados, todas as viagens que servem `S_in` têm partida em qualquer dia útil, por isso o "partida nesse dia" do AC-32(b) não se distingue (limitação abaixo).

**TASK-DIS-12** (integração no *endpoint* da viagem): **bloqueada**. Não há código de `network-consultation` em `main` nem em nenhuma branch remota (só documentação em `test/net-foundation`, NET-01..03): faltam a NET-11 (funções de rede do David) e o *endpoint* da viagem. Do lado de DIS, `effectiveFor()` está exportado (`disruptionsService`, TASK-DIS-11) e os dados de teste estão em `test/support/network.ts`. Seguiu-se a recomendação já registada (R-19: o David liga o *endpoint* à `effectiveFor()`; R-21: FKs e `NetworkReader` quando houver rede). **Para o David rever.**

**TASK-DIS-13** (contrato dos eventos): `test/integration/disruption-events.contract.test.ts` com `ajv` (draft 2020-12, `strict`): os 4 exemplos válidos do contrato passam e o `extra-field` é recusado; os 12 eventos gerados (registo, alteração e fim de cada um dos 4 tipos) validam. Primeira execução: 1 pass, 1 fail por defeito do teste (chave `dis13-1` com menos de 8 caracteres, `400`); corrigida a chave. Final: **2/2 pass**. Mutação: mudar `description` para `note` no `buildEvent` sem mudar o schema → o teste falha (`must have required property 'description'`, `must NOT have additional properties`). Sem fase vermelha contra *stub*: o produtor já existia. *Commit* `364020d`.

**TASK-DIS-14** (página web "Perturbações" do pessoal): `frontend/src/disruptions/disruptionsApi.ts` (intenção = operação + corpo; a chave mantém-se enquanto a mesma intenção estiver pendente; `send()` repete até 3 vezes com a mesma chave quando a resposta se perde ou é `5xx`; `4xx` devolve o Problem) e `DisruptionsView.tsx` (lista, registar, alterar, terminar; entrada "Perturbações" no menu só para `role = staff`).
- Vermelho: `npx tsx --test src/disruptions/disruptionsApi.test.ts` (em `frontend/`) contra *stub* → **5 testes, 0 pass, 5 fail, todos `ERR_ASSERTION`**. *Commit* `987ecc9`.
- Verde: o mesmo → **5/5**. `npm test --workspace frontend` → 21/21; `npm run typecheck` (frontend) e `npm run lint` (raiz) → 0. *Commits* `f37aa77`, `1136cbc` (CSS do formulário).
- No browser (pane do Claude, Vite em `127.0.0.1:5173` com *proxy* para o `core-api` do perfil `container`): conta de pessoal criada com `create-staff` no contentor (credenciais de teste geradas, fora do repositório), "Entrar" com sessão, a entrada "Perturbações" aparece, a lista carrega (vazia), registar um atraso em `L1` mostra a mensagem do `422 disruption-target-not-found` (R-21). Com uma perturbação inserida à mão na base do contentor (com alvo `L1`), a lista mostrou-a ("Atraso · Ativa · versão 1"); **Alterar e Terminar deram `422`** (`Line … does not exist.`), porque também leem os alvos na rede.

**TASK-DIS-15** (alteração na página da viagem, David): **bloqueada** pela TASK-DIS-12 e pela página da viagem.

**TASK-DIS-16** (teste de sistema AC-25, AC-26): **não feito**. Não há `scripts/e2e/` nem P-4; e sem rede o registo dá `422`, por isso o AC-25 não pode passar de ponta a ponta. A verificação manual acima cobre só a página, até ao `422`. A parte "a repetição usa a mesma chave e a lista mostra uma perturbação" está coberta pelo teste unitário do cliente (AC-25 no nome) e pelo AC-02/AC-27 do lado do Core. AC-26: bloqueado (TASK-DIS-15).

**TASK-DIS-18** (*Could*, job de expiração): **não feito, por decidir.** Publicar `disruption.ended` na expiração contradiz o AC-18 aceite ("sem evento na expiração") e precisa de decisão sobre o `affected` desse evento (`tasks.md`). Não há recomendação registada para seguir, e inventar a regra violaria o princípio 22.

**TASK-DIS-19** (*Should*, listas com a vista efetiva, David): **bloqueada** (listas de `network-consultation` e a representação HTTP da OQ-5).

**Smoke em contentor (perfil `container` completo).** `docker compose --profile container build` → exit 1 (`npm ci` sem DNS, ver Ambiente); com `build.network: host` → exit 0. `docker compose --profile container up -d --no-build --wait` (com o *override* de rede) → os 6 serviços *healthy*. `scripts/smoke.mjs` ganhou a verificação de DIS (`GET /api/v1/disruptions` → `200` com `items`; `POST` sem token → `401`). `SMOKE_BASE_URL=http://172.30.0.15 node scripts/smoke.mjs` → **exit 0** (frontend, `/api/health`, `/api/notifications/health`, `ticket-types`, `disruptions`, página). Com `SMOKE_BASE_URL`, o script não testa os `/health` diretos (`127.0.0.1:300x`); testaram-se à mão pelos IPs dos contentores: os três `{"status":"ok"}`. Fluxo de DIS nos contentores: `create-staff` → exit 0; `POST /api/v1/auth/login` → token; `GET /api/v1/me` → `staff`; `POST /api/v1/disruptions` com esse token → `422 disruption-target-not-found` (R-21); `GET /api/v1/disruptions` → `200`. *Relay*: o exemplo `disruption.registered.v1.example.json` inserido em `outbox_events` ficou com `published_at` em ~2 s, e o `notification-service` registou `event processed … outcome: notified, notifications: 0` (sem subscrições). Ou seja, Core → RabbitMQ → `notifications` funcionam nos contentores. Não corrido: `docker compose --profile container up` sem *override* (portas publicadas), porque é impossível nesta máquina até reiniciar.

**Final (raiz, mesmo ambiente, PostgreSQL e RabbitMQ reais):** `npm run lint` → 0; `npm run typecheck` → 0; `npm run build` → 0; `npm test` → 0: `@metro/shared` 26/26; `frontend` 21/21; `@metro/core-api` 161 testes, 156 pass, 0 fail, 5 `todo` (TASK-OBS-04); `validation-service` 2 pass, 4 `todo`; `notification-service` 53 pass, 4 `todo`.

### Merge de `main` e AC-32(b) (sessão `S-20261211-M15`, 2026-12-11)

Diretório: *worktree* `disruptions-tail-c4c822`, branch `feat/disruptions-tail`, Linux (Arch, kernel 7.3.6 sem módulos: o Docker não publica portas), Node 24. PostgreSQL 17 e RabbitMQ 4 em contentores descartáveis sem portas publicadas (`m15-pg`, `m15-rmq`), acedidos pelo IP do contentor com `TEST_DATABASE_URL=postgres://metro_core:…@10.200.0.4:5432/metro_core` e `TEST_AMQP_URL=amqp://metro:…@10.200.0.5:5672`.

- **Merge de `origin/main`** (`7cbd7ec`, 48 *commits*), sem *rebase*: conflitos em `ai-sessions.csv` (união das linhas; 18 colunas e 117 IDs únicos, verificado com Python), `frontend/src/App.tsx` e `styles.css` (fica a página do pessoal e entra a `AlertsView` das notificações de `main`). *Commit* `28ad684`. Depois do merge: `npm ci` → 0; `npm run lint` → 0; `npm run typecheck` → 0; `npm test` → 0: `@metro/shared` 26/26; `frontend` 30/30; `@metro/core-api` 161 testes, 156 pass, 0 fail, 5 `todo`; `validation-service` 2 pass, 4 `todo`; `notification-service` 53 pass, 4 `todo`. `npm run build` não corrido.
- **AC-32(b), "partida nesse dia".** Dados novos na rede em memória (`test/support/network.ts`): `T5`, de `L2`, serve `S_in` só ao domingo; o encerramento de `S_in` num dia útil `D` não o pode incluir. A asserção do AC-32 já pedia `tripIds = [T1, T2, T4]`; acrescentou-se só `T5` ausente (asserção nova, nenhuma retirada). **Vermelho:** com a mutação M3 (encerramento sem o filtro "serve a paragem no intervalo", em `affected.ts`) → `npx tsx --conditions=development --test --test-name-pattern 'AC-32' test/integration/disruptions.more.test.ts` → 0 pass, 1 fail, `ERR_ASSERTION` com `00000000-0000-7000-8000-0000000000c5` (`T5`) a mais em `tripIds`; mutação revertida. A M09 tinha visto a mesma mutação passar sem falhas. **Verde** com o código existente (não foi preciso mudar código de produção): ficheiros de DIS (`disruptions.*.test.ts`, `outbox.relay.test.ts`) → 40/40; `npm test --workspace backend/core-api` → 161 testes, 156 pass, 0 fail, 5 `todo`; `npm run lint` → 0; `npm run typecheck` → 0.
- **TASK-DIS-12, 15, 19:** continuam bloqueadas: o módulo `network` não existe em `main` (`git ls-tree` de `7cbd7ec`: só `accounts`, `audit`, `disruptions`, `outbox`, `tickets`). `core-api/src/index.ts` não foi tocado.
- **TASK-DIS-18:** não feita; pergunta ao Miguel (contradiz o AC-18).

## Uso de IA e decisões humanas

- Ferramenta/modelo: Claude Code, Claude Opus 5.5, sessão de agente `S-20261210-30` (subagente lançado pela sessão principal). Instrução representativa: "implementar a TASK-DIS-08: função pura `computeEffectiveView` e cálculo do estado (FD-06), com testes unitários dos casos de AC-13..AC-19, AC-34 e AC-37 que a função decide, testes primeiro; não inventar regras".
- Revisão humana e decisão significativa: **por fazer** (revisão do PR).
- Sessão `S-20261211-M09` (Claude Code, Claude Opus 5.5; instrução: "testes AC-27..34, 36, 37 e TASK-DIS-12..19, uma de cada vez, testes primeiro; smoke completo de DIS; se depender da NET-11 ou de um ADR por escrever, seguir a recomendação documentada e registá-la para o David rever"). Decisões tomadas sem humano, a rever: DIS-12/15/19 deixadas bloqueadas pela rede (R-19, R-21); DIS-18 não feita (contradiz o AC-18; sem decisão registada); correções de três defeitos dos próprios testes novos (AC-30, AC-33, DIS-13), sem mudar asserções de AC.
- Alterações aos artefactos do PL6: nenhuma até 10/12. Sessão `S-20261211-M03` (Claude Code, Claude Opus 5.5, instrução: "TASK-DIS-05, 06, 07, 09, 10, 11, uma de cada vez, testes primeiro; não esperar por David, Gonçalo ou João e documentar as recomendações no `review.md`"): `design.md` §9 passa a `WORKERS`/`RABBITMQ_URL` (ADR-0014); `review.md` R-21 a R-24, por rever.

## Limitações e reflexão

- Só a função pura está testada. As horas previstas (planeada + atraso) do AC-13 e do AC-26 não são calculadas aqui: segundo o `design.md` §4.3, calcula-as o *endpoint* da viagem a partir de `delayMinutes`. O AC-13 e o AC-19 pelo *endpoint* HTTP são da TASK-DIS-12; a parte do evento do AC-18, AC-34 e AC-37 é da TASK-DIS-09/10; `effectiveFor()` com dados reais é da TASK-DIS-11.
- A função confia nos dados que recebe: não volta a validar a FD-01 (por exemplo, um atraso com `stopIds` é ignorado nesses alvos, porque só o encerramento usa paragens como alvo, design §5.4). Também não verifica se os `stopIds` passados são os do plano aplicável (DD-13): é o chamador que os escolhe.
- Os IDs dos testes são fixos e ilustrativos, não os do *seed* do modelo de rede.
- **Sessão `S-20261211-M03`:** sem modelo de rede em `main`, nenhum alvo real existe em produção (`422`, R-21); os testes usam uma rede em memória com um só percurso por horário e sem mudança de hora, por isso o AC-37 (versões do horário) e a conversão `Europe/Lisbon` não estão cobertos. A expansão do evento só é verificada contra o JSON Schema (AC-01, AC-07, AC-11) e pela presença de `T1` em `affected.tripIds` (AC-01); o AC-31, AC-32 e AC-34 (conteúdo exato de `affected`) ainda não têm teste. Em produção o *relay* não corre até haver contentores de *workers* (R-22). O `scripts/smoke.mjs` e o perfil `container` completo não correram nesta sessão.
- **Sessão `S-20261211-M09`:** os testes do AC-27..AC-37 e da TASK-DIS-13 foram escritos depois do código que verificam (sem vermelho contra *stub*); a capacidade de falharem foi mostrada por mutação, que não distinguiu o filtro "partida nesse dia" do encerramento (AC-32(b)): faltam dados com uma viagem que sirva `S_in` só noutro dia (resolvido na sessão `S-20261211-M15` com `T5`, só ao domingo). O AC-37 usa versões na rede em memória: verifica que DIS usa o percurso de cada ocorrência, não a regra real de versões da NET-11. O AC-25 e o AC-26 não estão validados de ponta a ponta (sem rede, R-21). As mensagens de erro da página do pessoal vêm do `detail` do Core, em inglês. O perfil `container` correu com *overrides* de rede (kernel sem módulos), não com as portas publicadas do `compose.yaml`.
- Reflexão: por fazer (no fim da funcionalidade).
