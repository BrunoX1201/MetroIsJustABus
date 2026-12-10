# Validação — Subscrições e notificações (`notifications`)

**Requisitos do projeto cobertos:** FR-19, FR-20, FR-21; NFR-1; NFR-3 (eventos); NFR-6 (logs do consumidor) · **Data:** 2026-12-10 (PL7)
**Estado:** em curso. Serviço implementado e testado com PostgreSQL e RabbitMQ reais (TASK-NOT-03 a TASK-NOT-11, incluindo a TASK-NOT-07, que está fora do alvo mínimo). Falta a revisão humana dos testes (TASK-NOT-05) e do contrato (TASK-NOT-02), a web (TASK-NOT-12) e o teste de sistema NFR-1 (TASK-NOT-13). Nada disto foi enviado para o GitHub: está em commits locais (branches abaixo).

## Âmbito e rastreabilidade

Cenário selecionado: o alvo mínimo de `tasks.md` (AC-01, AC-06, AC-07, AC-09, AC-14, AC-15 ao nível do serviço) e todos os outros AC que não precisam da web nem do sistema em dev.
Tarefas feitas (sem revisão humana ainda): TASK-NOT-02 (branch `docs/notifications-openapi`), TASK-NOT-03 a TASK-NOT-11 (branch `feat/notifications-service`, empilhado em `feat/shared-events`, que traz a TASK-DIS-04 e `@metro/shared/auth`). Por fazer: TASK-NOT-12, TASK-NOT-13, TASK-NOT-15 (*Could*).

| Requisito / cenário | Tarefa | Localização no código | Identificador do teste | Resultado final |
|---|---|---|---|---|
| REQ-NOT-01..04, 08 / contrato dos 6 *endpoints* | TASK-NOT-02 | `backend/contracts/openapi/notification-service.yaml` | lint OpenAPI (Redocly 2.89.0) | Pass (0 erros, 0 avisos); falta revisão humana |
| REQ-NOT-04, 07 / infraestrutura | TASK-NOT-03 | `src/config.ts`, `src/infra/db.ts`, `src/infra/migrate.ts`, `src/migrate.ts`, `src/http/problem.ts`, `src/index.ts` | `src/config.test.ts` (7 testes) | Pass |
| REQ-NOT-01..08 / esquema | TASK-NOT-04 | `migrations/1765368000000_notifications.sql` | `test/integration/notifications.migration.test.ts` (5 testes) | Pass |
| REQ-NOT-01 / AC-01, AC-02 | TASK-NOT-06 | `src/modules/subscriptions/subscriptions.ts` | `subscriptions.acceptance.test.ts` `(AC-01)`, `(AC-02)` | Pass |
| REQ-NOT-02 / AC-03, AC-04, AC-25, AC-27 | TASK-NOT-06 | idem | `(AC-03)`, `(AC-04)`, `(AC-25)`, `(AC-27)` | Pass |
| REQ-NOT-04 / AC-05, AC-26 | TASK-NOT-06 | idem; `@metro/shared/auth` | `(AC-05)`, `(AC-26)` | Pass |
| REQ-NOT-02 / AC-24 | TASK-NOT-03, 06 | `src/http/problem.ts` | `(AC-24)` | Pass |
| REQ-NOT-01, FD-02 / AC-18 | TASK-NOT-06, 09 | idem | `(AC-18)` | Pass |
| REQ-NOT-03 / AC-12, AC-23 | TASK-NOT-07 | `src/modules/preferences/preferences.ts` | `(AC-12)`, `(AC-23)` | Pass |
| REQ-NOT-08 / AC-15 | TASK-NOT-10 | `src/modules/notifications/inbox.ts` | `(AC-15)` | Pass |
| REQ-NOT-07 / AC-13, AC-21 (validação) | TASK-NOT-08 | `src/modules/disruption-events/event.schemas.ts` | `event-schemas.contract.test.ts` (4 testes, 39 casos) | Pass |
| REQ-NOT-05 / AC-06, AC-07, AC-08, AC-19, AC-20 | TASK-NOT-09 | `src/modules/disruption-events/consumer.ts`, `recipients.repository.ts`, `message-text.ts` | `disruption-events.consumer.test.ts` | Pass |
| REQ-NOT-06 / AC-09, AC-10 | TASK-NOT-09 | idem | `(AC-09)`, `(AC-10)` | Pass, 20 execuções seguidas |
| REQ-NOT-05, FD-06 / AC-11 | TASK-NOT-09 | idem | `(AC-11)` | Pass |
| REQ-NOT-07 / AC-13, AC-14, AC-21, AC-22 | TASK-NOT-09 | idem | `(AC-13)`, `(AC-14)`, `(AC-21)`, `(AC-22)` | Pass |
| NFR-6 / logs com `eventId`, `disruptionId`, `correlationId` | TASK-NOT-09 | `consumer.ts` | `should log the eventId, disruptionId and correlationId of a processed event (NFR-6)` | Pass |
| DD-06 / textos | TASK-NOT-09 | `message-text.ts` | `message-text.test.ts` (9 testes) | Pass |
| REQ-NOT-09 / configuração e arranque | TASK-NOT-11 | `compose.yaml`, `scripts/dev.mjs`, `backend/Dockerfile`, `.github/workflows/pipeline.yml` | *smoke* local em contentores (ver abaixo) | ver "TASK-NOT-11" |
| REQ-NOT-09 / AC-16 | TASK-NOT-13 | — | — | Not run (precisa de `disruptions` e `ticket-validation` em dev) |
| REQ-NOT-10 / AC-17 | TASK-NOT-12 | — | — | Blocked (login web de `accounts-access`) |

## Evidência de execução

Diretório de trabalho e pré-requisitos: cópia do repositório em `C:\Users\Miguel\dev\metro\events` (fora do Google Drive, para o `node_modules` não sincronizar), Node `v26.12.1` (o `.nvmrc` pede 24: **não corrido com Node 24**), `npm ci`; `docker compose -p metro up -d --wait postgres rabbitmq` (o `compose.yaml` do repositório).
Variáveis: `TEST_DATABASE_URL=postgres://metro_notifications:metro_notifications_dev@127.0.0.1:55432/metro_notifications`, `TEST_AMQP_URL=amqp://metro:metro_dev@127.0.0.1:5672`.

### Vermelho (TASK-NOT-05), antes de implementar

- `npx tsx --conditions=development --test --test-timeout=30000 test/integration/subscriptions.acceptance.test.ts test/integration/disruption-events.consumer.test.ts` (em `backend/notification-service`), com as rotas e o consumidor em *stub*.
  Primeira execução: os testes HTTP falharam por `SyntaxError` (o 404 do Express é HTML e o *helper* fazia `JSON.parse`) e os do consumidor por um `404 NOT_FOUND` do RabbitMQ (a DLQ não existia porque o *stub* não declarava a fila). Não servia de *baseline*: corrigi o *helper* (só faz `JSON.parse` com `content-type` JSON) e o teste passou a declarar a topologia da fila no `before`.
  Execução seguinte: **26/26 falham por `AssertionError`** (13 HTTP: estados 404 em vez de 201/401/…; 13 do consumidor: "timed out … waiting for event … to be processed" e para a DLQ).
- `message-text.test.ts` com *stub*: 9/9 falham. `event-schemas.contract.test.ts` com *stub*: 2/4 falham (os 2 que passam são os de recusa, que o *stub* acerta por recusar tudo; o lado `ajv` já passava nos 39 casos).

### Verde

- `npm test --workspace backend/notification-service` (mesmas variáveis): primeira execução **50/52**. Falharam AC-09 e AC-22 por erro **nos testes**, não no código (ver "Correções aos testes"). Depois da correção: consumidor 13/13 em 3 execuções seguidas.
- `npx tsx --conditions=development --test --test-name-pattern "AC-09|AC-10" test/integration/disruption-events.consumer.test.ts`, 20 vezes seguidas: **20/20** com 2/2 pass.
- Teste de contrato: mudar `delayMinutes.minimum` de 1 para 0 no schema, sem mudar o `zod`, faz o teste falhar ("tolerant JSON Schema rejects delayMinutes 0"); o ficheiro foi reposto.
- `npm run typecheck --workspace backend/notification-service`, `npm run lint`: sem erros.
- Arranque sem variáveis: `npx tsx --conditions=development src/index.ts` termina com código 1 e "Missing required environment variable(s): DATABASE_URL, AMQP_URL, AUTH_JWT_SECRET" (antes de aceitar também `RABBITMQ_URL`).

### TASK-NOT-11

O que foi feito: o `index.ts` arranca o consumidor (com religação em segundo plano) e fecha tudo no `SIGTERM`/`SIGINT`; o URL do *broker* lê `RABBITMQ_URL` (nome já usado no `compose.prod.yaml`) e, na falta dele, `AMQP_URL` (nome do `design.md`), com um teste novo em `config.test.ts` (7/7). No `compose.yaml`, o `notification-service` recebe `DATABASE_URL`, `RABBITMQ_URL` e `AUTH_JWT_SECRET`, espera pelo PostgreSQL e pelo RabbitMQ e corre `dist/migrate.js` antes de arrancar (ambiente local; em produção o ADR-0010 pede o *migrate* como passo separado, que ainda não existe no `deploy-production.sh`). O `backend/Dockerfile` copia `migrations/`. O `scripts/dev.mjs` gera um `AUTH_JWT_SECRET` aleatório por arranque se não houver um no ambiente e corre o *migrate* antes das apps. No *pipeline*, `container-smoke` e `verify-published-images` geram um segredo por *job* (`openssl rand -hex 32`, mascarado) e `deploy-development` usa `secrets.AUTH_JWT_SECRET` se existir.

- `docker compose -p metro --profile container build` → exit 0 (4 imagens).
- `docker compose -p metro --profile container up -d --no-build --wait` → o `frontend` não arrancou porque a porta 8080 do anfitrião já estava ocupada por outro programa desta máquina (não do projeto); os outros serviços ficaram *healthy*. Repeti só o `frontend` com `FRONTEND_BIND_ADDRESS=127.0.0.2` (variável que o `compose.yaml` já aceita): *healthy*.
- `FRONTEND_BIND_ADDRESS=127.0.0.2 node scripts/smoke.mjs` → exit 0: os 3 `/health` diretos, os 3 pelo *proxy* do Nginx e a página do *frontend* OK.
- Logs do `notification-service`: `migrate: done`, `listening on http://0.0.0.0:3003`, `disruption events consumer started` (fila `notification-service.disruption-events`).
- Verificações extra: `GET /api/notifications/v1/subscriptions` sem *token* pelo *proxy* → 401; `rabbitmqctl list_queues` → a fila tem 1 consumidor e a DLQ existe; tabela `pgmigrations` com 1 migração aplicada.
- Não corrido: o *pipeline* do GitHub (nada foi enviado) e o *deploy* em `metro-dev`.

**Teste instável encontrado e corrigido (configuração, não asserções):** ao correr `npm test --workspace backend/notification-service` com a pilha de contentores ligada, falharam 2 de 53 testes: o AC-12 viu uma notificação `disruption.updated` v2 que não publicou e o AC-26 falhou no `reset()` com `deadlock detected` (40P01). Causa: o `node:test` corre os ficheiros em paralelo e as filas dos dois ficheiros de integração ligam-se a `disruption.*` na mesma *exchange* `metro.events`. Assim, o consumidor de cada ficheiro também processa os eventos do outro, escreve notificações no seu esquema e disputa *locks* com o `TRUNCATE` do `reset()`. Não tinha aparecido antes só por acaso de tempos. Correção: `--test-concurrency=1` no *script* `test` do `package.json` (os ficheiros correm um a um; nenhuma asserção mudou). Depois, 3 execuções seguidas → `tests 53, pass 53, fail 0`. *Lint* e *typecheck* da raiz: exit 0.

## Uso de IA e decisões humanas

- Sessão `S-20261210-30`, Claude Code (Claude Opus 5.5), autonomia A2: o Miguel pediu para fazer tudo o que não depende de ninguém, com *commits* locais e sem *push*. O contrato OpenAPI (TASK-NOT-02) foi escrito por um subagente e verificado por mim (lint).
- **Revisão humana: ainda nenhuma.** Os testes (TASK-NOT-05) e o contrato (TASK-NOT-02) têm de ser revistos por um humano antes do PR.
- **Correções aos testes (princípio 20; feitas antes de qualquer revisão, nos testes que eu próprio escrevi):**
  1. AC-09: o evento "marcador" (cópia de `E_div` com outro `disruptionId`) também tinha `L1` em `affected`, por isso `P1` recebia uma notificação legítima dele. O marcador passou a ter `affected` vazio. O AC não muda.
  2. AC-22: o teste exigia `P1` sem notificações, mas `E_div` também afeta `L1` (`P1` está subscrito a `L1`). O AC diz "sem notificações" de `E_reg`; o teste passou a contar só as de `E_reg` e a confirmar que `P2` recebe a de `E_div`. Diagnóstico: falha do teste, não do código nem da especificação.
- **Precisa de decisão humana (não decidido pela spec):**
  - DD-06 não diz como juntar linhas e viagens da mesma perturbação nem a forma para várias viagens. Implementado: tipos juntos com " e " e "nas viagens das 08:15 para C, das 09:15 para D". "e mais N" conta todos os alvos.
  - O `design.md` §9 chama `AMQP_URL` à variável do *broker*; o `deploy/prod/app.compose.yaml` (plataforma) já usa `RABBITMQ_URL`. O serviço aceita as duas (`RABBITMQ_URL` primeiro).
  - A `design.md` §9 previa `MIGRATE_ON_START`; o ADR-0010 (posterior) proíbe migrar no arranque em produção. Implementado: `node backend/notification-service/dist/migrate.js` como passo próprio; no `compose.yaml` de desenvolvimento corre antes do serviço; **o `scripts/deploy-production.sh` ainda não o chama** (plataforma).
  - `@metro/shared/auth` não existia em nenhum branch e o contrato proíbe validar o token em cada serviço; implementei `requireRole`, `optionalAuth`, `publicRoute` e `signTestToken` em `backend/shared/src/auth.ts` segundo o `auth-token.md` §3–§4 (sem o token de serviço). Tem de ser combinado com o Bruno (`accounts-access`).
  - Cada módulo está num ficheiro (rotas, serviço e repositório em secções) em vez de `routes/service/repository/schemas.ts` separados como no `design.md` §2.

## Limitações e reflexão

Não verificado: Node 24; o pipeline do GitHub (nada foi enviado); AC-16 (sistema) e AC-17 (web); o comportamento com duas instâncias do consumidor (o *lock* por perturbação existe mas não há teste com dois processos). O limite de 5 tentativas é por execução do processo (DD-05). Os ACs e o `design.md` foram precisos o suficiente para escrever os 26 testes sem perguntas; o julgamento humano faz falta nos pontos acima, sobretudo nos textos de alvos mistos e na integração do passo de migração na produção.
