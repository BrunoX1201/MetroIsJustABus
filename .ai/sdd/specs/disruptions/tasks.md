# Tarefas — Perturbações da operação (`disruptions`)

**Requisitos do projeto cobertos:** FR-4, FR-6, FR-7, FR-8 · **Estado:** PL6, 2026-12-07; decisões da revisão (`review.md`, R-01 a R-16) aplicadas a 2026-12-09; R-17 a R-19 (revisão do PR #41) a 2026-12-10. Nada disto está implementado.
Referências: `requirements.md` (REQ-DIS, AC, FD, OQ) e `design.md` (DD) desta pasta; contrato do evento em `backend/contracts/events/` (em `main` desde o PR #18).

Regras para quem executa, humano ou agente (princípios 18 a 23):

- uma tarefa por *commit*/PR pequeno, Conventional Commits (`feat(core-api): …`, `feat(shared): …`) e, se for um agente, o *trailer* `Agent-Session`;
- testes primeiro: a falha inicial fica registada em `validation.md` antes de implementar;
- não alterar critérios de aceitação nem testes para "passar"; qualquer correção de teste fica justificada em `validation.md` com aprovação humana;
- a conclusão é verificada por um comando executado, não pela afirmação do agente;
- nenhuma tarefa de código começa antes de `tasks.md` revisto (TASK-DIS-01) e do ADR de que depende estar aceite (princípio 21).

**Alvo mínimo:** AC-01, AC-02, AC-07, AC-11 (teste "Registo de perturbação" da §9.1), AC-13 e AC-19 pelo *endpoint* HTTP da viagem (teste "Consulta da operação" da §9.1, parte da perturbação) e AC-22 (o evento chega ao RabbitMQ, que `notifications` precisa para o fluxo Notificação). Para isso: TASK-DIS-01 a TASK-DIS-13 e TASK-DIS-17. A TASK-DIS-12 entrou no alvo mínimo pelo R-02: sem ela, nenhum passageiro vê a alteração. Depende do *endpoint* da viagem do David (o ADR-0006 já está aceite). O resto dos AC (falhas, listas, histórico, web) vem a seguir, pela ordem abaixo. A TASK-DIS-19 (REQ-DIS-16, *Should*) fica fora do alvo mínimo.

## Cobertura

| Requisito | Tarefas de implementação | Tarefas de validação |
|---|---|---|
| REQ-DIS-01 | TASK-DIS-09 | TASK-DIS-06 (AC-01, AC-33) |
| REQ-DIS-02 | TASK-DIS-09, TASK-DIS-10 | TASK-DIS-06 (AC-06, AC-10, AC-36) |
| REQ-DIS-03 | TASK-DIS-10 | TASK-DIS-06 (AC-07..AC-10, AC-18, AC-28, AC-31) |
| REQ-DIS-04 | TASK-DIS-10 | TASK-DIS-06 (AC-11, AC-12, AC-28, AC-33) |
| REQ-DIS-05 | TASK-DIS-08, TASK-DIS-11 | TASK-DIS-06 (AC-18, AC-20) |
| REQ-DIS-06 | TASK-DIS-09, TASK-DIS-10 | TASK-DIS-06 (AC-02..AC-04, AC-12, AC-27..AC-29) |
| REQ-DIS-07 | TASK-DIS-09, TASK-DIS-10, TASK-DIS-11 | TASK-DIS-06 (AC-05, AC-20, AC-30) |
| REQ-DIS-08 | TASK-DIS-07, TASK-DIS-09, TASK-DIS-10 | TASK-DIS-06 (AC-01, AC-21) |
| REQ-DIS-09 | TASK-DIS-09, TASK-DIS-10 | TASK-DIS-13; TASK-DIS-06 (AC-01, AC-07, AC-11, AC-18, AC-31, AC-32, AC-34, AC-36, AC-37) |
| REQ-DIS-10 | TASK-DIS-04, TASK-DIS-07 | TASK-DIS-06 (AC-22, AC-23) |
| REQ-DIS-11 | TASK-DIS-08, TASK-DIS-11, TASK-DIS-12 | TASK-DIS-06 (AC-13..AC-19, AC-34, AC-36, AC-37) |
| REQ-DIS-12 | TASK-DIS-11 | TASK-DIS-06 (AC-20) |
| REQ-DIS-13 | TASK-DIS-09, TASK-DIS-10 | TASK-DIS-06 (AC-24) |
| REQ-DIS-14 | TASK-DIS-14 | TASK-DIS-16 (AC-25) |
| REQ-DIS-15 | TASK-DIS-15 | TASK-DIS-16 (AC-26) |
| REQ-DIS-16 | TASK-DIS-19 | AC-35 (testes de `network-consultation`) |
| REQ-DIS-17 | TASK-DIS-20 | TASK-DIS-20 (AC-38, AC-39) |

## Ordem e dependências

O grafo segue a coluna "Depende de" da lista (R-15). Entre parênteses retos, as dependências externas (ADR, PR, outras funcionalidades).

```
DIS-01 (humano) ─┬─► DIS-02 ─► DIS-05 [migrações da rede] ─► DIS-06 [auth-token] ─┐
                 ├─► DIS-04 [ADR-0003] ────────────────────────────────────────────┼─► DIS-07 [ADR-0005] ─┐
                 └─► DIS-08 [ADR-0006] ────────────────────────────────────────────┼──────────────────────┤
DIS-03 (humano, com o David) ──────────────────────────────────────────────────────┴──────────────────────┴─► DIS-09 [ADR-0009, accounts-access]
DIS-09 ─┬─► DIS-10 [ADR-0009] ─┬─► DIS-13
        │                      └─► DIS-18 (Could, não se faz)
        └─► DIS-11 [ADR-0006] ─┬─► DIS-12 [endpoint da viagem, ADR-0006] ─► DIS-15 ─┐
                               ├─► DIS-14 [login] ──────────────────────────────────┴─► DIS-16
                               └─► DIS-19 (Should) [OQ-5, listas do David]
DIS-17 (contínua)
```

A TASK-DIS-08 (função pura) e a TASK-DIS-04 (biblioteca de eventos) não dependem da base de dados do Core nem de outras funcionalidades: podem começar logo depois da TASK-DIS-01 e do respetivo ADR (ADR-0006 e ADR-0003).

## Lista

| ID | Tarefa | Requisitos / AC | Área | Depende de | Concluída quando… |
|---|---|---|---|---|---|
| TASK-DIS-01 | **Confirmar decisões (humano).** O Miguel decide os findings de `review.md` (feito a 9/12: R-01 a R-16); o revisor (David) confirma FD-01, FD-02 e FD-03; decidem-se as DD-01 a DD-12. | Todos | `.ai/sdd/specs/disruptions/` | — | Cada finding, FD-01, FD-02, FD-03 e cada DD têm decisão humana registada em `review.md`. **Concluída a 2026-12-10.** |
| TASK-DIS-02 | **Contrato OpenAPI** dos 5 *endpoints* de `design.md` §4, com cabeçalhos (`Idempotency-Key`, `Idempotency-Replayed`, `Retry-After`), `cursor`/`limit` na lista e os erros de §4.2, no OpenAPI partilhado do Core. | REQ-DIS-01..07, 12 | `backend/contracts/openapi/core-api.yaml` | DIS-01 | `npx @redocly/cli lint backend/contracts/openapi/core-api.yaml` passa e um humano o reviu contra `requirements.md`. |
| TASK-DIS-03 | **Combinar a interface com `network-consultation` (humano).** Fixar com o David as funções de `design.md` §4.3 (`networkService.*` e `effectiveFor`) e registá-las no ADR-0006 ou em `design.md`. **Concluída a 2026-12-10:** o David aceitou as oito leituras de §4.3 (com a `routesInInterval`) e a DD-13 (FD-08 de `network-consultation`, PR #46). A representação HTTP das listas (OQ-5) e a salvaguarda de vigência (DD-14) ficaram assumidas a 11/12, a rever por David. | REQ-DIS-02, 09, 11, 16; FD-09; OQ-3, OQ-5 | `design.md`, `Documentation/adr/` | — | Assinaturas aceites pelos dois, escritas num ficheiro com *merge* ou em PR aprovado; resposta à OQ-5 registada. |
| TASK-DIS-04 | **Mensageria partilhada:** `@metro/shared/events` (envelope, `createEvent`, `connect`, `assertTopology`, `publish` com *publisher confirms*, `consume` com *ack* manual, em que o *handler* devolve `ack`, `retry(delayMs)` (espera e *nack* com *requeue*) ou `deadLetter(reason)` (*nack* sem *requeue*), como pede o `design.md` §5 de `notifications`). Teste de integração: publicar e consumir um evento de teste no RabbitMQ do CI. | REQ-DIS-10; DD-08 | `backend/shared/src/events/` | DIS-01; **ADR-0003** | `npm test --workspace backend/shared` passa com `TEST_AMQP_URL`; o evento consumido tem o mesmo `eventId`; `retry` volta a entregar a mensagem depois da espera; `deadLetter` põe-na na DLQ ligada pela `x-dead-letter-routing-key`. |
| TASK-DIS-05 | **Migrações** `<timestamp>_disruptions.sql` e `<timestamp>_outbox.sql` (design §3, com `id`/`created_at` nas tabelas de alvos e a FK diferida de `disruption_operations`). | REQ-DIS-01, 06, 08, 10 | `backend/core-api/migrations/` | DIS-02; plataforma do Core e migrações do modelo de rede (`network-consultation`, PR #20) | Numa BD vazia, as migrações correm depois das da rede; um teste confirma `UNIQUE (actor_id, idempotency_key)` e o `CHECK` de `ends_at > starts_at`. |
| TASK-DIS-06 | **Testes de aceitação primeiro (vermelho).** Um `test()` por AC (AC-01..AC-24, AC-27..AC-34, AC-36 e AC-37; o AC-25 e o AC-26 são da TASK-DIS-16 e o AC-35 da TASK-DIS-19), nome `should … when … (AC-xx)`, com PostgreSQL e RabbitMQ reais, `ST1`/`ST2` criados com `createTestAccount` e `P1` com `signTestToken` (R-20), relógio injetado e *trigger* de falha (DD-10). O AC-37 publica uma versão 2 de um horário na BD de teste. | AC-01..AC-24, AC-27..AC-34, AC-36, AC-37 | `backend/core-api/test/integration/disruptions.*.test.ts`, `outbox.relay.test.ts` | DIS-05; contrato `auth-token.md` (aceite, PR #25); TASK-ACC-06 e TASK-ACC-08 (`createTestAccount`, R-20) | Testes revistos por um humano e executados: falham por **asserção** (ex.: `404` em rota inexistente), não por erro de import ou ambiente. Comando e saída em `validation.md`. |
| TASK-DIS-07 | **Outbox e *relay*:** `outbox.add(tx, event)`, `claimBatch` com `FOR UPDATE SKIP LOCKED`, publicação com confirmação, `published_at`, *backoff* de religação; arranque do *relay* no `index.ts` (`OUTBOX_RELAY_ENABLED`). | REQ-DIS-08, 10; AC-22, AC-23; DD-07 | `backend/core-api/src/modules/outbox/` | DIS-04, DIS-06; **ADR-0005** | AC-22 e AC-23 passam (AC-23 com o mesmo URL, parando e arrancando o *broker*, R-13). |
| TASK-DIS-08 | **Vista efetiva (função pura):** `computeEffectiveView` e cálculo do estado (FD-06) com testes unitários dos casos de AC-13..AC-19 e AC-34 (precedência, atraso máximo, união das paragens não servidas limitada às que a viagem serve, desvio que não toca a viagem, percurso diferente por data (AC-37), intervalo efetivo com `endedAt`). | REQ-DIS-05, 11; FD-02, FD-03, FD-04, FD-06; DD-04, DD-05 | `modules/disruptions/effective-view.ts` | DIS-01; **ADR-0006** (R-04) | Os testes unitários passam (`npx tsx --test backend/core-api/src/modules/disruptions/effective-view.test.ts`), escritos e vistos a falhar antes da implementação. |
| TASK-DIS-09 | **Registo:** esquemas `zod` (união discriminada por `type`, FD-12); validação FD-01 com `networkService`; `endsAt` no passado → `422`; idempotência com a chave inserida no início da transação (DD-02, R-01); transação com auditoria (`after` = corpo completo) e *outbox*; expansão dos alvos (DD-06, com o filtro do desvio e o percurso de cada ocorrência, DD-13); evento `disruption.registered`. | REQ-DIS-01, 02, 06, 07, 08, 09, 13; AC-01..AC-06, AC-21, AC-27, AC-29, AC-32, AC-33, AC-36, AC-37 | `modules/disruptions` | DIS-03, DIS-06, DIS-07, DIS-08; `audit.record` e `requireRole` (`accounts-access`); **ADR-0009** (R-04) | AC-01 a AC-06, AC-21, AC-27, AC-29, AC-32, AC-33, AC-36 e AC-37 (parte do evento) passam; AC-27 passa em 20 execuções seguidas. Um humano revê o SQL da transação. |
| TASK-DIS-10 | **Alteração e fim:** `PATCH` (substituição por lista, pedido vazio → `400`) e `/end` com versão otimista (DD-03) e a chave inserida no início (R-01); `previousAffected`, `affected` sem `endedAt` no fim; eventos `disruption.updated` e `disruption.ended`. | REQ-DIS-02, 03, 04, 06, 07, 08, 13; AC-07..AC-12, AC-18, AC-24, AC-28, AC-30, AC-31 | `modules/disruptions` | DIS-09; **ADR-0009** (R-04) | AC-07 a AC-12, AC-18, AC-24, AC-28, AC-30 e AC-31 passam; AC-09 e AC-28 passam em 20 execuções seguidas. |
| TASK-DIS-11 | **Consultas:** `GET /v1/disruptions` (filtros, estados por papel, `optionalAuth`, paginação por cursor) e `GET /v1/disruptions/{id}`; `effectiveFor()` exportado. | REQ-DIS-05, 07, 11, 12; AC-13..AC-20, AC-34, AC-37 | `modules/disruptions` | DIS-09; **ADR-0006** (R-04) | AC-18 e AC-20 passam; AC-13 a AC-17, AC-19, AC-34 e AC-37 (parte da vista) passam pela função `effectiveFor()` com dados reais. |
| TASK-DIS-12 | **Integração no endpoint da viagem** (com o David, R-19): o David liga o endpoint de `network-consultation` a `effectiveFor()` e devolve as horas previstas; o Miguel fornece `effectiveFor()` (TASK-DIS-11) e os dados de teste das perturbações. Validação conjunta do teste "Consulta da operação" da §9.1, sem duplicar a NET-20. **No alvo mínimo** (R-02). | REQ-DIS-11; AC-13, AC-19 | `modules/network` (David), `modules/disruptions` | DIS-11; endpoint da viagem de `network-consultation`; **ADR-0006** | AC-13 e AC-19 passam também pelo endpoint HTTP da viagem, sem token. |
| TASK-DIS-13 | **Teste de contrato dos eventos:** os eventos gerados por DIS-09/DIS-10 e os exemplos do contrato validam com `ajv` (draft 2020-12, `strict`) contra `backend/contracts/events/`. É a única verificação do produtor contra o schema (sem validação em *runtime*, DD-09, R-14). | REQ-DIS-09; DD-09 | `backend/core-api/test/integration/disruption-events.contract.test.ts` | DIS-10 | O teste passa no CI; mudar um campo do evento sem mudar o schema faz o teste falhar. |
| TASK-DIS-14 | **Web: página "Perturbações" (pessoal):** lista, registar, alterar, terminar; uma chave por intenção, reutilizada na repetição. | REQ-DIS-14; AC-25 | `frontend/src` | DIS-11; login de `accounts-access` | AC-25 verificado (TASK-DIS-16). |
| TASK-DIS-15 | **Web: alteração na página da viagem** (David, R-19; o Miguel revê): estado, horas previstas, paragens não servidas. | REQ-DIS-15; AC-26 | `frontend/src` (página de `network-consultation`) | DIS-12; página da viagem do David | AC-26 verificado (TASK-DIS-16). |
| TASK-DIS-16 | **Teste de sistema** em `scripts/e2e/disruptions.mjs` (AC-25, AC-26) no ambiente de dev; o AC-26 é validado em conjunto com o David (R-19); se o P-4 não existir a tempo, verificação manual com capturas registada em `validation.md`. | AC-25, AC-26 | `scripts/e2e/` | DIS-14, DIS-15; P-4 (plataforma) | O script passa em dev, ou a verificação manual está registada com data e SHA. |
| TASK-DIS-17 | **Evidência (PL7):** `validation.md` com âmbito, rastreabilidade, comandos e resultados reais (inicial e final), uso de IA, decisões humanas e limitações. | Todos | `.ai/sdd/specs/disruptions/validation.md` | Contínua | Todos os "Pass" correspondem a comandos executados. |
| TASK-DIS-18 | *(Could)* **Job de expiração:** publicar `disruption.ended` quando `endsAt` passa (FD-06). | FD-06 | `modules/disruptions` | DIS-10 | **Não se faz (decisão do Miguel, 2026-12-11):** mantém-se a FD-06, o REQ-DIS-09 e o AC-18 (a expiração não gera evento). Fazê-la obrigava a mudar esses três e o contrato do evento (o `disruption.ended` exige `endedAt` e versão nova; uma expirada continua alterável), mais um job com migração, sem ganho para o alvo mínimo. |
| TASK-DIS-19 | *(Should)* **Listas com a vista efetiva** (com o David): as listas de viagens de uma linha e de uma paragem numa data chamam `effectiveFor()` (R-03). | REQ-DIS-16; AC-35 | `modules/network` (David) | DIS-11; representação HTTP acordada com o David (OQ-5); *endpoints* das listas de `network-consultation` | AC-35 passa. O David aceitou a OQ-5 (PR #41); representação HTTP assumida a 11/12, a rever por David. |
| TASK-DIS-20 | **`/worker-health` e drenagem do *relay*** (ADR-0014): `isReady()` no *relay*, rota no `createApp`, paragem em paralelo e limite de 30 s no `index.ts`. O bloqueio no Nginx e no *smoke* entra depois do #67 (mesmas linhas de `frontend/nginx.conf`). | REQ-DIS-17; AC-38, AC-39; DD-15 | `modules/outbox`, `app.ts`, `index.ts` | DIS-07 | AC-38 e AC-39 passam; o *healthcheck* do `core-worker` (#65) passa num ensaio. |

## Tarefas bloqueadas ou condicionadas

- **TASK-DIS-03:** concluída (OQ-3 fechada, PR #46); já não bloqueia DIS-09, DIS-12 nem DIS-19.
- **TASK-DIS-04:** desbloqueada: ADR-0003 aceite (PR #33) e PR #17 em `main`.
- **TASK-DIS-05:** bloqueada pela plataforma do Core e pelas migrações do modelo de rede (contrato `network-model.md` em `main`, PR #20; as migrações ainda não).
- **TASK-DIS-06:** usa o contrato `auth-token.md` (aceite no PR #25, já em `main`: `signTestToken`, `optionalAuth`) e, pelo R-20, o `createTestAccount` e a migração de `accounts` de `accounts-access` (TASK-ACC-08 e TASK-ACC-06, PR #49 por integrar).
- **TASK-DIS-07:** o ADR-0005 está aceite (PR #33); espera só pelas TASK-DIS-04 e 06.
- **TASK-DIS-08 e TASK-DIS-11:** o ADR-0006 está aceite (PR #20; R-04); a TASK-DIS-08 pode começar.
- **TASK-DIS-09 e TASK-DIS-10:** precisam de `audit.record` e `requireRole` (`accounts-access`) e do **ADR-0009** (Bruno, por escrever; R-04).
- **TASK-DIS-12:** feita pelo #110 (NET-14/20; código do David, `effectiveFor()` do Miguel), em `main` `701236f`. Já não está bloqueada.
- **TASK-DIS-15:** feita pelo #106 (página da viagem) + #110 (vista efetiva no detalhe).
- **TASK-DIS-16:** AC-26 verificado à mão no browser (sessão `S-20261211-M26`, `validation.md`); AC-25 pela página e o *script* `scripts/e2e/disruptions.mjs` por fazer.
- **TASK-DIS-14:** bloqueada pelo login web de `accounts-access`.
- **TASK-DIS-19:** OQ-5 aceite pelo David; representação HTTP assumida a 11/12 (a mesma `effectiveView` por item, `expectedAt` só em `delayed`), a rever por David.
