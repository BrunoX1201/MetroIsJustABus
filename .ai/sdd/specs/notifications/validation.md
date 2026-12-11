# Validação — Subscrições e notificações (`notifications`)

**Requisitos do projeto cobertos:** FR-19, FR-20, FR-21; NFR-1; NFR-3 (eventos); NFR-6 (logs do consumidor) · **Data:** 2026-12-10 (PL7)
**Estado:** em curso. Serviço implementado e testado com PostgreSQL e RabbitMQ reais (TASK-NOT-03 a TASK-NOT-11, incluindo a TASK-NOT-07, que está fora do alvo mínimo). Falta a revisão humana dos testes (TASK-NOT-05) e do contrato (TASK-NOT-02), a web (TASK-NOT-12) e o teste de sistema NFR-1 (TASK-NOT-13). Enviado nos PR #68 (`feat/shared-events`, TASK-DIS-04) e #69 (`feat/notifications-service`, empilhado no #68); revisão do Bruno a 2026-12-10 (ver "Uso de IA e decisões humanas").

## Âmbito e rastreabilidade

Cenário selecionado: o alvo mínimo de `tasks.md` (AC-01, AC-06, AC-07, AC-09, AC-14, AC-15 ao nível do serviço) e todos os outros AC que não precisam da web nem do sistema em dev.
Tarefas feitas (sem revisão humana ainda): TASK-NOT-02 (branch `docs/notifications-openapi`), TASK-NOT-03 a TASK-NOT-11 (branch `feat/notifications-service`, empilhado em `feat/shared-events`, que traz a TASK-DIS-04). `@metro/shared/auth` e `@metro/shared/problem` são os de `main` (PR #59, TASK-ACC-03/04). TASK-NOT-12 no branch `feat/notifications-web` (sessão `S-20261211-M10`, sem revisão humana). Por fazer: TASK-NOT-13, TASK-NOT-15 (*Could*).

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
| REQ-NOT-09 / AC-16 | TASK-NOT-13 | — | `scripts/e2e/notifications-nfr1.mjs` | Pass parcial (sessão M21): paragem, registo `201` e 1 notificação, também com reentrega; faltam linhas/viagens e validação (não existem) |
| REQ-NOT-10 / AC-17 | TASK-NOT-12 | `frontend/src/notifications/` | `notificationsApi.test.ts` (9 testes, `fetch` simulado) | Pass (unidade); AC-17 por verificar no browser (TASK-NOT-13) |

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

O que foi feito: o `index.ts` arranca o consumidor (com religação em segundo plano) e fecha tudo no `SIGTERM`/`SIGINT`; o URL do *broker* lê `RABBITMQ_URL` (nome já usado no `compose.prod.yaml`) e, na falta dele, `AMQP_URL` (nome do `design.md`), com um teste novo em `config.test.ts` (7/7). No `compose.yaml`, o `notification-service` recebe `DATABASE_URL`, `RABBITMQ_URL` e `AUTH_JWT_SECRET`, espera pelo PostgreSQL e pelo RabbitMQ e corre `dist/migrate.js` antes de arrancar (ambiente local; em produção o ADR-0010 pede o *migrate* como passo separado, que ainda não existe no `deploy-production.sh`). O `backend/Dockerfile` copia `migrations/`. O `scripts/dev.mjs` corre o *migrate* antes das apps. (Os segredos vinham de um passo meu no `dev.mjs` e no *pipeline*; depois do *rebase* sobre o PR #59 ficam os de `main`: `.env` no `dev.mjs` e no `compose.yaml`, segredos por *job* no *pipeline*.)

- `docker compose -p metro --profile container build` → exit 0 (4 imagens).
- `docker compose -p metro --profile container up -d --no-build --wait` → o `frontend` não arrancou porque a porta 8080 do anfitrião já estava ocupada por outro programa desta máquina (não do projeto); os outros serviços ficaram *healthy*. Repeti só o `frontend` com `FRONTEND_BIND_ADDRESS=127.0.0.2` (variável que o `compose.yaml` já aceita): *healthy*.
- `FRONTEND_BIND_ADDRESS=127.0.0.2 node scripts/smoke.mjs` → exit 0: os 3 `/health` diretos, os 3 pelo *proxy* do Nginx e a página do *frontend* OK.
- Logs do `notification-service`: `migrate: done`, `listening on http://0.0.0.0:3003`, `disruption events consumer started` (fila `notification-service.disruption-events`).
- Verificações extra: `GET /api/notifications/v1/subscriptions` sem *token* pelo *proxy* → 401; `rabbitmqctl list_queues` → a fila tem 1 consumidor e a DLQ existe; tabela `pgmigrations` com 1 migração aplicada.
- Não corrido: o *pipeline* do GitHub (nada foi enviado) e o *deploy* em `metro-dev`.

**Teste instável encontrado e corrigido (configuração, não asserções):** ao correr `npm test --workspace backend/notification-service` com a pilha de contentores ligada, falharam 2 de 53 testes: o AC-12 viu uma notificação `disruption.updated` v2 que não publicou e o AC-26 falhou no `reset()` com `deadlock detected` (40P01). Causa: o `node:test` corre os ficheiros em paralelo e as filas dos dois ficheiros de integração ligam-se a `disruption.*` na mesma *exchange* `metro.events`. Assim, o consumidor de cada ficheiro também processa os eventos do outro, escreve notificações no seu esquema e disputa *locks* com o `TRUNCATE` do `reset()`. Não tinha aparecido antes só por acaso de tempos. Correção: `--test-concurrency=1` no *script* `test` do `package.json` (os ficheiros correm um a um; nenhuma asserção mudou). Depois, 3 execuções seguidas → `tests 53, pass 53, fail 0`. *Lint* e *typecheck* da raiz: exit 0.

### *Rebase* sobre `main` com `@metro/shared/auth` e `problem` do PR #59 (sessão `S-20261210-M01`)

Pedido do Bruno: fazer *rebase* e usar a versão de `main` de `@metro/shared/auth` e `@metro/shared/problem` (PR #59; também em `main`: #60 `audit.record`, #61, #62 ADR-0009 aceite, #63).

O que foi feito:
- `feat/shared-events` (TASK-DIS-04) com *rebase* sobre `origin/main` `4630850` (os 2 *commits*; o *merge* antigo `98eabbf` saiu). Conflito em `backend/shared/package.json`: ficam os *exports* `./auth`, `./problem` (de `main`) e `./events`; o `typecheck` passa a `tsconfig.test.json` (inclui os testes de `main` e `test/integration`); `package-lock.json` gerado de novo com `npm install --package-lock-only`.
- `feat/notifications-service` refeito sobre `feat/shared-events` com os *commits* de NOT-03..11 e da linha do CSV (*cherry-pick* um a um). Os 2 *commits* da cópia local do `auth` (`504da97`, `434abce`) ficaram de fora; do `5fd620c` ficaram só as alterações do serviço. Os *commits* intermédios não compilam isolados contra o `auth` de `main` (usavam a API antiga); o último compila e passa nos testes. Os ramos antigos ficam em `backup/M01-shared-events` e `backup/M01-notifications` (só locais).
- Apagados `backend/shared/src/auth.ts`, `auth.test.ts` e `problem.ts` meus: ficam os de `main`, sem mudar os *imports* do serviço (`createRouter`, `requireRole`, `publicRoute`, `configureAuth`, `loadAuthConfig`, `signTestToken`, `configureProblem`, `sendProblem` têm a mesma assinatura). Nenhum teste nem asserção mudou.
- Conflito em `scripts/dev.mjs`: fica o `.env` de `main` (princípio 17) e sai o meu `AUTH_JWT_SECRET` aleatório. Saíram também os 3 passos do *pipeline* que geravam `AUTH_JWT_SECRET` (o de `main` já gera `AUTH_JWT_SECRET` e `SERVICE_TOKEN` por *job* e usa os segredos no *deploy*). No `compose.yaml`, o `notification-service` passa a `${AUTH_JWT_SECRET:?AUTH_JWT_SECRET is required}`, como o `core-api`. CSV: fica o de `main` com a linha `S-20261210-30` no fim.

**TASK-NOT-06 contra o ADR-0009 (aceite no PR #62): cumpre**, sem alterações. Formato da chave 8–128 `[A-Za-z0-9_-]` e `400` sem efeitos; *hash* SHA-256 do JSON com chaves ordenadas do corpo validado e normalizado (`targetId` em minúsculas; sem parâmetros de caminho, a identidade é o âmbito); âmbito = passageiro (`UNIQUE (passenger_id, idempotency_key)` na migração); a restrição decide (`INSERT … ON CONFLICT DO NOTHING` na transação do efeito; um concorrente com a mesma chave relê a linha e acaba em repetição ou `409`); a chave é procurada antes das regras de negócio (AC-27, repetição depois de cancelar); resposta reconstruída da linha (`201`, mesmo corpo, `Idempotency-Replayed: true`); `409 already-subscribed` e `400` não ligam a chave (regra por omissão); as linhas nunca se apagam (cancelar é `cancelled_at`). Testes do ADR para NOT: AC-02, AC-26, AC-27, todos *pass* abaixo.

Comandos (raiz da *worktree* `C:\Users\Miguel\dev\metro\events`, Windows 11, Node `v26.12.1`, **não Node 24**; `.env` local com `AUTH_JWT_SECRET` e `SERVICE_TOKEN` aleatórios, carregado no ambiente; PostgreSQL e RabbitMQ do `compose.yaml` já a correr, projeto `metro`):
- `npm ci` → primeiro falhou com `EPERM` em `node_modules/@esbuild/win32-x64/esbuild.exe` (um `esbuild` de uma sessão anterior tinha o ficheiro aberto); depois de mover esse ficheiro para fora, exit 0.
- `npm run lint` → exit 0. `npm run typecheck` → exit 0. `npm run build` → exit 0.
- `npm test` sem `TEST_DATABASE_URL` → exit 0 (os de integração ficam *skipped*).
- `TEST_DATABASE_URL=postgres://metro_core:…@127.0.0.1:55432/metro_core TEST_AMQP_URL=amqp://metro:…@127.0.0.1:5672 npm test` → exit 0: `@metro/shared` `tests 26, pass 26`; `@metro/core-api` `tests 77, pass 61, todo 16`; `validation-service` `tests 6, pass 2, todo 4`; `notification-service` `tests 57, pass 53, fail 0, todo 4` (os 4 `todo` são testes de observabilidade de `main`, TASK-OBS-04/06).
- `docker compose -p metro --profile container build` → exit 0. `docker compose -p metro --profile container up -d --no-build --wait` → exit 1, porque a porta 8080 do anfitrião está ocupada por outro programa; com `FRONTEND_BIND_ADDRESS=127.0.0.2` → exit 0, tudo *healthy*.
- `FRONTEND_BIND_ADDRESS=127.0.0.2 node scripts/smoke.mjs` → exit 0 (3 `/health` diretos, 3 pelo *proxy*, página do *frontend*). Extra: `GET /api/notifications/v1/subscriptions` sem *token* pelo *proxy* → `401`, `WWW-Authenticate: Bearer`, `instance: /api/notifications/v1/subscriptions` (o `sendProblem` de `main`).
- Não corrido: o *pipeline* do GitHub (nada enviado) e o *deploy* em `metro-dev`.

Revisão do PR #69 (sessão `S-20261210-M03`, 2026-12-10): `CONSUMER_ENABLED=true|false` passou a `WORKERS=on|off` (ADR-0014) em `config.ts`, `index.ts` e `config.test.ts` (`WORKERS=true` passa a ser inválido); `WORKERS: "off"` no `notification-service` de `deploy/prod/app.compose.yaml`.
- `npm run lint`: exit 0. `npm run typecheck`: exit 0.
- `npm test --workspace backend/notification-service` com `TEST_DATABASE_URL`/`TEST_AMQP_URL` locais: exit 0, `tests 57, pass 53, fail 0, todo 4`.
- Não corrido: *smoke* em contentores e o *pipeline* do GitHub antes do *push* (o CI corre no PR).

### TASK-NOT-12 (sessão `S-20261211-M10`, 2026-12-11)

Branch `feat/notifications-web`, cortado de `main` depois do PR #72 (login web). Contrato: `notification-service.yaml` do branch `docs/notifications-openapi` (TASK-NOT-02, ainda fora de `main`). Rota P-5 já existe: o proxy do Vite e o `frontend/nginx.conf` encaminham `/api/notifications/*` para o `notification-service` sem o prefixo; nenhuma mudança de infraestrutura.

- Vermelho: `npx tsx --test src/notifications/notificationsApi.test.ts` (em `frontend/`) com um módulo vazio: `tests 9, pass 0, fail 9` (8 por asserção; o do `DELETE` por `calls[0]` indefinido, porque o módulo vazio não chama o `fetch`).
- Verde: o mesmo comando, `tests 9, pass 9, fail 0`.
- Raiz: `npm run lint`, `npm run typecheck`, `npm test` e `npm run build` com código 0 (frontend `tests 25, pass 25`; testes de integração dos backends *skipped*, sem base de teste).
- Não verificado: o browser com os serviços a correr (AC-17 e a parte web de AC-16 ficam para a TASK-NOT-13). Os nomes dos alvos vêm de `GET /api/v1/lines` e `/api/v1/stops`, que estão no contrato do Core mas ainda não existem em `main`: até lá a página mostra "Linha" e um ID curto, e o painel "Subscrever uma linha" diz que a lista não está disponível. As páginas de linha, paragem e viagem do frontend ainda usam dados de demonstração sem IDs, por isso o botão "Subscrever" está só no painel de linhas da rede; o de paragem e viagem entra com as páginas de `network-consultation` (o componente `SubscribeButton` já aceita os três tipos).

### TASK-NOT-13 (sessão `S-20261211-M21`, 2026-12-11)

Script `scripts/e2e/notifications-nfr1.mjs` (AC-16, contando pela caixa). Corre contra o perfil `container` (`E2E_OUTAGE=on`, por omissão): com `npm run dev` não se consegue parar só o `notification-service` (o `dev.mjs` pára tudo quando uma app termina), por isso aí corre com `E2E_OUTAGE=off` (só o fluxo; ver `validation.md` de `disruptions`). Com `CORE_DATABASE_URL` volta a publicar o evento para provar que a reentrega não duplica.

- Ambiente: projeto compose temporário `metro-m21` (PostgreSQL `55433`, RabbitMQ `5673`, *override* fora do repositório), imagens `metro-local/*:m21` construídas com `docker build --network host` (a primeira construção do `core-api` falhou, a segunda passou; a causa não ficou registada), `docker compose --profile container up -d --no-build --wait` → exit 0. Tudo removido no fim (`down -v`, `docker rmi`).
- `CORE_DATABASE_URL=… node scripts/e2e/notifications-nfr1.mjs` → **PASS, exit 0**: `P1` subscreve U1 (`201`); `docker compose stop notification-service` (o `/api/notifications/health` deixa de responder); com o serviço parado, `GET /api/v1/ticket-types`, `/api/v1/disruptions`, `/api/v1/me/tickets` → `200` e o pessoal regista um atraso em U1 → `201`; `docker compose start notification-service`; `P1` fica com **exatamente 1** notificação desse atraso, também depois de o evento ser publicado outra vez. `node scripts/smoke.mjs` → exit 0 no mesmo ambiente.
- Sem vermelho contra *stub*: não houve código de produção novo (o comportamento já existia, NOT-09/10/11). As primeiras execuções falharam por defeitos do script (milissegundos em `startsAt`, SQL), corrigidos sem mudar as verificações.
- **No pipeline (sessão `S-20261211-M24`, depois do merge de `main` `e901547`, que trouxe o #90):** o `container-smoke` corre agora todos os `scripts/e2e/*.mjs`. O script passou a: (a) sem `STAFF_EMAIL`/`STAFF_PASSWORD` e com `E2E_COMPOSE=on` (só o `container-smoke`, que é dono da pilha), criar uma conta de pessoal descartável com `docker compose exec core-api … create-staff.js`; (b) sem credenciais nem `E2E_COMPOSE=on` (o `system-tests-development` na VM de dev), sair com `SKIP` e exit 0, para não parar serviços de um ambiente partilhado; (c) usar `FRONTEND_BIND_ADDRESS`, como os outros cenários. As verificações não mudaram. Execução local igual à do CI (projeto `metro-m17`, sem `.env`, segredos gerados): `docker compose --profile container build` e `up -d --no-build --wait` → 0; `node scripts/smoke.mjs` → 0; `E2E_COMPOSE=on` nos 3 cenários → `network-and-public` OK, `notifications-nfr1` **PASS (outage: on)**, `passenger-purchase` OK; sem `E2E_COMPOSE` → `SKIP`, exit 0. Pilha removida (`down --volumes`).
- **AC-16 parcial.** Faltam as consultas de **linhas e viagens** (`GET /v1/lines`, `/v1/trips/{id}`: não existem no Core, NET do David) e a **validação de um bilhete** (o `validation-service` só tem `/health`, TASK-TV); o script consulta o que existe hoje. Também não verificados: a parte web do AC-16 (página da linha com o serviço parado) e o AC-17 no browser; o P-4 (correr isto no pipeline).

## Uso de IA e decisões humanas

- Sessão `S-20261210-M01`, Claude Code (Claude Opus 5.5): *rebase* sobre `main` e troca do `auth`/`problem` local pelo do PR #59, a pedido do Bruno; sem *push*.
- Sessão `S-20261210-30`, Claude Code (Claude Opus 5.5), autonomia A2: o Miguel pediu para fazer tudo o que não depende de ninguém, com *commits* locais e sem *push*. O contrato OpenAPI (TASK-NOT-02) foi escrito por um subagente e verificado por mim (lint).
- **Revisão humana (Bruno, 2026-12-10):** PR #68 aprovado; PR #69 revisto (`userId` do token, `requireRole`, ADR-0009, consumidor, prefixo `/api/notifications`, variáveis de produção) com um ajuste obrigatório: a variável do consumidor passa a `WORKERS=on|off` (ADR-0014; por omissão `on`) e o `deploy/prod/app.compose.yaml` fica com `WORKERS: "off"` até haver contentores de *worker* (sessão `S-20261210-M03`). O contrato (TASK-NOT-02, branch `docs/notifications-openapi`) ainda não foi revisto.
- **Correções aos testes (princípio 20; feitas antes de qualquer revisão, nos testes que eu próprio escrevi):**
  1. AC-09: o evento "marcador" (cópia de `E_div` com outro `disruptionId`) também tinha `L1` em `affected`, por isso `P1` recebia uma notificação legítima dele. O marcador passou a ter `affected` vazio. O AC não muda.
  2. AC-22: o teste exigia `P1` sem notificações, mas `E_div` também afeta `L1` (`P1` está subscrito a `L1`). O AC diz "sem notificações" de `E_reg`; o teste passou a contar só as de `E_reg` e a confirmar que `P2` recebe a de `E_div`. Diagnóstico: falha do teste, não do código nem da especificação.
- **Decisões humanas pedidas no PR (Bruno, 2026-12-10; aceites):**
  - Correções AC-09 e AC-22 acima: aceites (o erro estava nos dados do teste, não no código nem no AC).
  - DD-06, alvos mistos: aceite o implementado (tipos juntos com " e ", "nas viagens das 08:15 para C, das 09:15 para D", "e mais N" conta todos os alvos); registado no DD-06 do `design.md` e no `review.md`.
  - `RABBITMQ_URL` primeiro, `AMQP_URL` como alternativa: aceite; `design.md` §9 atualizado.
  - Um ficheiro por módulo: aceite para módulos deste tamanho; separa-se em `routes/service/repository` se algum crescer.
- **Outros pontos:**
  - A `design.md` §9 previa `MIGRATE_ON_START`; o ADR-0010 (posterior) proíbe migrar no arranque em produção (§9 corrigido a 2026-12-10). Implementado: `node backend/notification-service/dist/migrate.js` como passo próprio; no `compose.yaml` de desenvolvimento corre antes do serviço; **o `scripts/deploy-production.sh` ainda não o chama** (plataforma; seguimento do Gonçalo pedido na revisão do PR #69).
  - ~~`@metro/shared/auth` local~~: resolvido. O Bruno pôs o dele em `main` (PR #59) e a cópia local foi apagada no *rebase* (sessão `S-20261210-M01`, ver abaixo).

## TASK-NOT-16 — `/worker-health` e drenagem do consumidor (sessão `S-20261211-M16`, 2026-12-11)

**Decisões (Miguel, 2026-12-11, sessão `S-20261211-M16`):** aceites as 5 propostas: "pronto" no *relay* = canal aberto e último ciclo sem erro; no consumidor = registado na fila; `WORKERS=off` → `503`; no fecho, a espera de nova tentativa termina logo com *nack* e *requeue*; bloqueio no Nginx como o `/ready` (fica para depois do #67, que mexe nas mesmas linhas de `frontend/nginx.conf`, fora deste chat). O limite de saída forçada ficou em 25 s, abaixo dos 30 s do `docker stop -t 30` (#65), para o código de saída ser do processo.

Ambiente: `TEST_DATABASE_URL=postgres://postgres:…@127.0.0.1:55432/postgres TEST_AMQP_URL=amqp://metro:…@127.0.0.1:5672` (compose local, projeto `metro-m16`), Node 26 local.

- **Vermelho (antes do código):** AC-29 em `@metro/shared` (`npx tsx --conditions=development --test --test-name-pattern "retry delay" shared/test/integration/events.integration.test.ts`) → fail por `AssertionError: stop() took 30001 ms`. AC-28 (`test/integration/worker-health.test.ts`) → 3 fail por `AssertionError` (`404` em vez de `503`/`200`). Antes, uma primeira corrida falhava por `TypeError`/JSON (`isReady` inexistente, página 404 em HTML): os testes foram reordenados para a asserção HTTP vir primeiro, e o `after` chamava `db.close()` em vez de `db.drop()` (defeito do teste).
- **Verde:** `npm test` em `backend/shared` → 27/27; em `backend/notification-service` → 60 testes, 56 pass, 0 fail, 4 `todo` (OBS-04/06). `npm run lint`, `npm run typecheck`, `npm run build` com código 0.
- **Manual:** `index.ts` com `WORKERS=on`, RabbitMQ real e base inacessível: `/worker-health` → `200 {"status":"ok"}` (pela decisão 2, a base não entra no "pronto" do consumidor); `SIGTERM` → `exit=0` em 16 ms.
- **Não verificado:** o *healthcheck* do `notification-worker` do #65 num ensaio real; a saída forçada aos 25 s (sem teste); o bloqueio no Nginx.

## Limitações e reflexão

Não verificado localmente: Node 24 (o CI corre com Node 24 e passou no PR #69); AC-16 (sistema) e AC-17 (web); o comportamento com duas instâncias do consumidor (o *lock* por perturbação existe mas não há teste com dois processos). O limite de 5 tentativas é por execução do processo (DD-05). Os ACs e o `design.md` foram precisos o suficiente para escrever os 26 testes sem perguntas; o julgamento humano faz falta nos pontos acima, sobretudo na integração do passo de migração na produção (Gonçalo, ADR-0010) e nos contentores de *worker* do ADR-0014 (Gonçalo): até lá, em produção o consumidor não corre e as notificações não são geradas.
