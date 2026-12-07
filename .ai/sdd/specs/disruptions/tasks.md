# Tarefas — Perturbações da operação (`disruptions`)

**Requisitos do projeto cobertos:** FR-4, FR-6, FR-7, FR-8 · **Estado:** PL6, 2026-12-07. Nada disto está implementado.
Referências: `requirements.md` (REQ-DIS, AC, FD, OQ) e `design.md` (DD) desta pasta; contrato do evento em `backend/contracts/events/` (PR #18).

Regras para quem executa, humano ou agente (princípios 18 a 23):

- uma tarefa por *commit*/PR pequeno, Conventional Commits (`feat(core-api): …`, `feat(shared): …`) e, se for um agente, o *trailer* `Agent-Session`;
- testes primeiro: a falha inicial fica registada em `validation.md` antes de implementar;
- não alterar critérios de aceitação nem testes para "passar"; qualquer correção de teste fica justificada em `validation.md` com aprovação humana;
- a conclusão é verificada por um comando executado, não pela afirmação do agente;
- nenhuma tarefa de código começa antes de `tasks.md` revisto (TASK-DIS-01) e do ADR de que depende estar aceite (princípio 21).

**Alvo mínimo:** AC-01, AC-02, AC-07, AC-11 (teste "Registo de perturbação" da §9.1), AC-13 e AC-19 (teste "Consulta da operação" da §9.1, parte da perturbação) e AC-22 (o evento chega ao RabbitMQ, que `notifications` precisa para o fluxo Notificação). Para isso: TASK-DIS-01 a TASK-DIS-11, TASK-DIS-13 e TASK-DIS-17. O resto dos AC (falhas, listas, histórico, web) vem a seguir, pela ordem abaixo.

## Cobertura

| Requisito | Tarefas de implementação | Tarefas de validação |
|---|---|---|
| REQ-DIS-01 | TASK-DIS-09 | TASK-DIS-06 (AC-01) |
| REQ-DIS-02 | TASK-DIS-09 | TASK-DIS-06 (AC-06) |
| REQ-DIS-03 | TASK-DIS-10 | TASK-DIS-06 (AC-07..AC-10) |
| REQ-DIS-04 | TASK-DIS-10 | TASK-DIS-06 (AC-11, AC-12) |
| REQ-DIS-05 | TASK-DIS-08, TASK-DIS-11 | TASK-DIS-06 (AC-18, AC-20) |
| REQ-DIS-06 | TASK-DIS-09, TASK-DIS-10 | TASK-DIS-06 (AC-02..AC-04, AC-12) |
| REQ-DIS-07 | TASK-DIS-09 | TASK-DIS-06 (AC-05) |
| REQ-DIS-08 | TASK-DIS-07, TASK-DIS-09 | TASK-DIS-06 (AC-01, AC-21) |
| REQ-DIS-09 | TASK-DIS-09, TASK-DIS-10 | TASK-DIS-13; TASK-DIS-06 (AC-01, AC-07, AC-11, AC-18) |
| REQ-DIS-10 | TASK-DIS-04, TASK-DIS-07 | TASK-DIS-06 (AC-22, AC-23) |
| REQ-DIS-11 | TASK-DIS-08, TASK-DIS-12 | TASK-DIS-06 (AC-13..AC-19) |
| REQ-DIS-12 | TASK-DIS-11 | TASK-DIS-06 (AC-20) |
| REQ-DIS-13 | TASK-DIS-10 | TASK-DIS-06 (AC-24) |
| REQ-DIS-14 | TASK-DIS-14 | TASK-DIS-16 (AC-25) |
| REQ-DIS-15 | TASK-DIS-15 | TASK-DIS-16 (AC-26) |

## Ordem e dependências

```
DIS-01 ─► DIS-02 ─┐
DIS-03 (humano) ──┤
                  ├─► DIS-05 ─► DIS-06 ─┬─► DIS-07 ─┐
DIS-04 ───────────┘                     ├─► DIS-08 ─┼─► DIS-09 ─► DIS-10 ─► DIS-11 ─► DIS-12
                                        │           │                 └─► DIS-13
                                        └───────────┘
DIS-14, DIS-15 (web, depois de DIS-11/DIS-12) ─► DIS-16      DIS-17 (contínua)      DIS-18 (Could)
```

O TASK-DIS-08 (função pura) e o TASK-DIS-04 (biblioteca de eventos) não dependem da base de dados do Core nem de outras funcionalidades, e podem começar logo depois do TASK-DIS-01.

## Lista

| ID | Tarefa | Requisitos / AC | Área | Depende de | Concluída quando… |
|---|---|---|---|---|---|
| TASK-DIS-01 | **Confirmar decisões (humano).** O Miguel e o revisor (David) decidem os findings de `review.md`, confirmam FD-01 e FD-03 e as DD-01 a DD-12. | Todos | `.ai/sdd/specs/disruptions/` | — | Cada finding, FD-01, FD-03 e cada DD têm decisão humana registada em `review.md`. |
| TASK-DIS-02 | **Contrato OpenAPI** dos 5 *endpoints* de `design.md` §4, com cabeçalhos (`Idempotency-Key`, `Idempotency-Replayed`, `Retry-After`) e os erros de §4.2, no OpenAPI partilhado do Core. | REQ-DIS-01..07, 12 | `backend/contracts/openapi/core-api.yaml` | DIS-01 | `npx @redocly/cli lint backend/contracts/openapi/core-api.yaml` passa e um humano o reviu contra `requirements.md`. |
| TASK-DIS-03 | **Combinar a interface com `network-consultation` (humano).** Fixar com o David as funções de `design.md` §4.3 (`networkService.*` e `effectiveFor`) e registá-las no ADR-0006 ou em `design.md`. | REQ-DIS-02, 09, 11; FD-09; OQ-3 | `design.md`, `Documentation/adr/` | — | Assinaturas aceites pelos dois, escritas num ficheiro com *merge* ou em PR aprovado. |
| TASK-DIS-04 | **Mensageria partilhada:** `@metro/shared/events` (envelope, `createEvent`, `connect`, `assertTopology`, `publish` com *publisher confirms*, `consume` com *ack* manual e *dead-letter*). Teste de integração: publicar e consumir um evento de teste no RabbitMQ do CI. | REQ-DIS-10; DD-08 | `backend/shared/src/events/` | DIS-01; PR #17 (P-F1, P-F2); **ADR-0003** | `npm test --workspace backend/shared` passa com `TEST_AMQP_URL`; o evento consumido tem o mesmo `eventId`; um *nack* vai para a *dead-letter*. |
| TASK-DIS-05 | **Migrações** `<timestamp>_disruptions.sql` e `<timestamp>_outbox.sql` (design §3). | REQ-DIS-01, 06, 08, 10 | `backend/core-api/migrations/` | DIS-02; plataforma do Core e migrações do modelo de rede (`network-consultation`) | Numa BD vazia, as migrações correm depois das da rede; um teste confirma `UNIQUE (actor_id, idempotency_key)` e o `CHECK` de `ends_at > starts_at`. |
| TASK-DIS-06 | **Testes de aceitação primeiro (vermelho).** Um `test()` por AC (AC-01..AC-24), nome `should … when … (AC-xx)`, com PostgreSQL e RabbitMQ reais, tokens de `signTestToken`, relógio injetado e *trigger* de falha (DD-10). | AC-01..AC-24 | `backend/core-api/test/integration/disruptions.*.test.ts`, `outbox.relay.test.ts` | DIS-05; contrato `auth-token.md` | Testes revistos por um humano e executados: falham por **asserção** (ex.: `404` em rota inexistente), não por erro de import ou ambiente. Comando e saída em `validation.md`. |
| TASK-DIS-07 | **Outbox e *relay*:** `outbox.add(tx, event)`, `claimBatch` com `FOR UPDATE SKIP LOCKED`, publicação com confirmação, `published_at`, *backoff* de religação; arranque do *relay* no `index.ts` (`OUTBOX_RELAY_ENABLED`). | REQ-DIS-08, 10; AC-22, AC-23; DD-07 | `backend/core-api/src/modules/outbox/` | DIS-04, DIS-06; **ADR-0005** | AC-22 e AC-23 passam. |
| TASK-DIS-08 | **Vista efetiva (função pura):** `computeEffectiveView` e cálculo do estado (FD-06) com testes unitários dos casos de AC-13..AC-19 (precedência, atraso máximo, união das paragens não servidas, intervalo efetivo com `endedAt`). | REQ-DIS-05, 11; FD-02, FD-03, FD-04, FD-06; DD-04, DD-05 | `modules/disruptions/effective-view.ts` | DIS-01 | Os testes unitários passam (`npx tsx --test backend/core-api/src/modules/disruptions/effective-view.test.ts`), escritos e vistos a falhar antes da implementação. |
| TASK-DIS-09 | **Registo:** esquemas `zod`; validação FD-01 com `networkService`; idempotência (DD-02); transação com auditoria e *outbox*; expansão dos alvos (DD-06); evento `disruption.registered`. | REQ-DIS-01, 02, 06, 07, 08, 09; AC-01..AC-06, AC-21 | `modules/disruptions` | DIS-03, DIS-06, DIS-07, DIS-08; `audit.record` e `requireRole` (`accounts-access`) | AC-01 a AC-06 e AC-21 passam. Um humano revê o SQL da transação. |
| TASK-DIS-10 | **Alteração e fim:** `PATCH` e `/end` com versão otimista (DD-03), substituição dos alvos, `previousAffected`, `affected` sem `endedAt` no fim; eventos `disruption.updated` e `disruption.ended`. | REQ-DIS-03, 04, 06, 13; AC-07..AC-12, AC-24 | `modules/disruptions` | DIS-09 | AC-07 a AC-12 e AC-24 passam; AC-09 passa em 20 execuções seguidas. |
| TASK-DIS-11 | **Consultas:** `GET /v1/disruptions` (filtros, estados por papel) e `GET /v1/disruptions/{id}`; `effectiveFor()` exportado. | REQ-DIS-05, 11, 12; AC-13..AC-20 | `modules/disruptions` | DIS-09 | AC-18 e AC-20 passam; AC-13 a AC-17 e AC-19 passam pela função `effectiveFor()` com dados reais. |
| TASK-DIS-12 | **Integração no endpoint da viagem** (com o David): o endpoint de `network-consultation` chama `effectiveFor()` e devolve as horas previstas. | REQ-DIS-11; AC-13, AC-19 | `modules/network` (David), `modules/disruptions` | DIS-11; endpoint da viagem de `network-consultation`; **ADR-0006** | AC-13 e AC-19 passam também pelo endpoint HTTP da viagem. |
| TASK-DIS-13 | **Teste de contrato dos eventos:** os eventos gerados por DIS-09/DIS-10 e os exemplos do contrato validam com `ajv` (draft 2020-12, `strict`) contra `backend/contracts/events/`. | REQ-DIS-09; DD-09 | `backend/core-api/test/integration/disruption-events.contract.test.ts` | DIS-10 | O teste passa no CI; mudar um campo do evento sem mudar o schema faz o teste falhar. |
| TASK-DIS-14 | **Web: página "Perturbações" (pessoal):** lista, registar, alterar, terminar; uma chave por intenção, reutilizada na repetição. | REQ-DIS-14; AC-25 | `frontend/src` | DIS-11; login de `accounts-access` | AC-25 verificado (TASK-DIS-16). |
| TASK-DIS-15 | **Web: alteração na página da viagem:** estado, horas previstas, paragens não servidas. | REQ-DIS-15; AC-26 | `frontend/src` (página de `network-consultation`) | DIS-12; página da viagem do David | AC-26 verificado (TASK-DIS-16). |
| TASK-DIS-16 | **Teste de sistema** em `scripts/e2e/disruptions.mjs` (AC-25, AC-26) no ambiente de dev; se o P-4 não existir a tempo, verificação manual com capturas registada em `validation.md`. | AC-25, AC-26 | `scripts/e2e/` | DIS-14, DIS-15; P-4 (plataforma) | O script passa em dev, ou a verificação manual está registada com data e SHA. |
| TASK-DIS-17 | **Evidência (PL7):** `validation.md` com âmbito, rastreabilidade, comandos e resultados reais (inicial e final), uso de IA, decisões humanas e limitações. | Todos | `.ai/sdd/specs/disruptions/validation.md` | Contínua | Todos os "Pass" correspondem a comandos executados. |
| TASK-DIS-18 | *(Could)* **Job de expiração:** publicar `disruption.ended` quando `endsAt` passa (FD-06). | FD-06 | `modules/disruptions` | DIS-10 | Só se sobrar tempo; precisa de decisão sobre o `affected` desse evento. |

## Tarefas bloqueadas ou condicionadas

- **TASK-DIS-03:** precisa do David (OQ-3). Bloqueia DIS-09 (validação dos alvos e expansão) e DIS-12.
- **TASK-DIS-04:** bloqueada pelo PR #17 (`@metro/shared`, CI com RabbitMQ) e pelo **ADR-0003** (por escrever).
- **TASK-DIS-05:** bloqueada pela plataforma do Core e pelas migrações do modelo de rede (`network-consultation`, contrato `network-model.md` por escrever).
- **TASK-DIS-06:** precisa do contrato `auth-token.md` (`signTestToken`); sem ele, os testes de AC-05 não têm forma de gerar tokens.
- **TASK-DIS-07:** bloqueada pelo **ADR-0005** (por escrever).
- **TASK-DIS-09:** precisa de `audit.record` e `requireRole` (`accounts-access`).
- **TASK-DIS-12:** bloqueada pelo endpoint da viagem de `network-consultation` e pelo **ADR-0006** (David com Miguel).
- **TASK-DIS-14:** bloqueada pelo login web de `accounts-access`.
- **TASK-DIS-08** não tem bloqueios externos: é a primeira tarefa de código possível depois de TASK-DIS-01.
