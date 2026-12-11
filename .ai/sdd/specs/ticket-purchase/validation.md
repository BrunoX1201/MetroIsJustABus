# Validação — Aquisição de bilhetes (`ticket-purchase`)

**Requisitos do projeto cobertos:** FR-9 (catálogo para o passageiro), FR-10, FR-11; NFR-3 (compra), NFR-7 · **Data:** 2026-12-10 (PL7)
**Estado:** em curso. TASK-TP-01 concluída a 7/12; TASK-TP-02 (contrato OpenAPI) com merge no PR #40. TASK-TP-03 (infraestrutura do `core-api`, PR #42), TASK-TP-04 (migração `001_ticketing.sql`, PR #43) e TASK-TP-05 (testes de aceitação, vermelho, PR #44) com merge a 10/12. TASK-TP-06 (autenticação com `@metro/shared/auth`) e TASK-TP-07 (catálogo) com merge no PR #61. TASK-TP-16 (`consumeForValidation`), TASK-TP-08 (compra idempotente) e TASK-TP-09 (carteira) implementadas a 10/12 (sessão `S-20261210-49`), com merge no PR #66. TASK-TP-10, TP-11 e TP-12 (testes do AC-06 em 20 execuções, do AC-12 e do AC-11) a 11/12 (sessão `S-20261211-23`).

## Âmbito e rastreabilidade

Cenário(s) completo(s) selecionado(s): o alvo mínimo de `tasks.md`, **AC-02, AC-03 e AC-06** com PostgreSQL real. A API emite um bilhete, mostra-o na carteira e devolve o mesmo resultado no retry; dois pedidos simultâneos com a mesma chave emitem um só bilhete.
Tarefas concluídas: TASK-TP-01 a TASK-TP-09 e TASK-TP-16 (PR #66 com merge); TASK-TP-10, TP-11, TP-12 e TP-15 na sessão `S-20261211-23` (por integrar). Trabalho por fazer: TASK-TP-13 (outra sessão) e TASK-TP-14 (frontend, depende da ACC-13).

| Requisito / cenário | Tarefa | Localização no código | Identificador do teste | Resultado final |
|---|---|---|---|---|
| REQ-TP-01…12 / contrato dos 4 endpoints | TASK-TP-02 | `backend/contracts/openapi/core-api.yaml` | lint OpenAPI (Redocly 2.89.0) | Pass (0 erros, 1 aviso justificado); merge no PR #40 |
| REQ-TP-09; DD-04, DD-06 / infraestrutura | TASK-TP-03 | `backend/core-api/src/config.ts`, `src/infra/db.ts`, `src/index.ts` | `src/config.test.ts`, `src/infra/db.test.ts`, `src/index.test.ts`, `test/integration/db.integration.test.ts` (15 testes) | Pass (local, com PostgreSQL real) |
| REQ-TP-01, 03, 04, 10, 12; FD-03, FD-05, FD-09 / esquema e *seed* | TASK-TP-04 | `backend/core-api/migrations/001_ticketing.sql` | `test/integration/ticketing.migration.test.ts` (8 testes) | Pass (local, com PostgreSQL real) |
| REQ-TP-01 / AC-01 | TASK-TP-07 | `src/modules/tickets/` (`tickets.routes.ts`, `tickets.service.ts`, `tickets.repository.ts`) | `test/integration/ticket-purchase.acceptance.test.ts`, `(AC-01)` | Pass (local, com PostgreSQL real) |
| REQ-TP-09 / `503` do catálogo (design §6) | TASK-TP-07 | `src/modules/tickets/tickets.routes.ts` | `src/modules/tickets/tickets.routes.test.ts` | Pass (local) |
| REQ-TP-02, 03, 07, 10 / AC-02 | TASK-TP-08, TP-09 | `src/modules/tickets/` (`tickets.routes.ts`, `tickets.service.ts`, `tickets.repository.ts`, `tickets.schemas.ts`) | `test/integration/ticket-purchase.acceptance.test.ts`, `(AC-02)` | Pass (local, com PostgreSQL real) |
| REQ-TP-04 / AC-03 | TASK-TP-08 | `src/modules/tickets/` (`tickets.routes.ts`, `tickets.service.ts`, `tickets.repository.ts`, `tickets.schemas.ts`) | `test/integration/ticket-purchase.acceptance.test.ts`, `(AC-03)` | Pass (local, com PostgreSQL real) |
| REQ-TP-05 / AC-04 | TASK-TP-08 | `src/modules/tickets/` (`tickets.routes.ts`, `tickets.service.ts`, `tickets.repository.ts`, `tickets.schemas.ts`) | `test/integration/ticket-purchase.acceptance.test.ts`, `(AC-04)` | Pass (local, com PostgreSQL real) |
| REQ-TP-02, FD-05 / AC-05 | TASK-TP-08 | `src/modules/tickets/` (`tickets.routes.ts`, `tickets.service.ts`, `tickets.repository.ts`, `tickets.schemas.ts`) | `test/integration/ticket-purchase.acceptance.test.ts`, `(AC-05)` | Pass (local, com PostgreSQL real) |
| REQ-TP-06 / AC-06 | TASK-TP-08, TP-10 | `src/modules/tickets/` (`tickets.routes.ts`, `tickets.service.ts`, `tickets.repository.ts`, `tickets.schemas.ts`) | `test/integration/ticket-purchase.acceptance.test.ts`, `(AC-06)` | Pass (local, com PostgreSQL real) |
| REQ-TP-04, 08 / AC-07 | TASK-TP-08 | `src/modules/tickets/` (`tickets.routes.ts`, `tickets.service.ts`, `tickets.repository.ts`, `tickets.schemas.ts`) | `test/integration/ticket-purchase.acceptance.test.ts`, `(AC-07)` | Pass (local, com PostgreSQL real) |
| REQ-TP-08 / AC-08 | TASK-TP-06 | `src/modules/tickets/tickets.routes.ts` (`requireRole('passenger')` de `@metro/shared/auth`) | `test/integration/ticket-purchase.acceptance.test.ts`, `(AC-08)` | Pass (local, com PostgreSQL real) |
| REQ-TP-08 / AC-09 | TASK-TP-08 | `src/modules/tickets/` (`tickets.routes.ts`, `tickets.service.ts`, `tickets.repository.ts`, `tickets.schemas.ts`) | `test/integration/ticket-purchase.acceptance.test.ts`, `(AC-09)` | Pass (local, com PostgreSQL real) |
| REQ-TP-07 / AC-10 | TASK-TP-09 | `src/modules/tickets/` (`tickets.routes.ts`, `tickets.service.ts`, `tickets.repository.ts`, `tickets.schemas.ts`) | `test/integration/ticket-purchase.acceptance.test.ts`, `(AC-10)` | Pass (local, com PostgreSQL real) |
| REQ-TP-04, FD-05 / AC-13 | TASK-TP-08 | `src/modules/tickets/` (`tickets.routes.ts`, `tickets.service.ts`, `tickets.repository.ts`, `tickets.schemas.ts`) | `test/integration/ticket-purchase.acceptance.test.ts`, `(AC-13)` | Pass (local, com PostgreSQL real) |
| REQ-TP-04 / AC-14 | TASK-TP-08 | `src/modules/tickets/` (`tickets.routes.ts`, `tickets.service.ts`, `tickets.repository.ts`, `tickets.schemas.ts`) | `test/integration/ticket-purchase.acceptance.test.ts`, `(AC-14)` | Pass (local, com PostgreSQL real) |
| REQ-TP-08 / AC-15 | TASK-TP-06 | `src/modules/tickets/tickets.routes.ts` (`requireRole('passenger')`) | `test/integration/ticket-purchase.acceptance.test.ts`, `(AC-15)` | Pass (local, com PostgreSQL real) |
| REQ-TP-12 / AC-16 | TASK-TP-09 | `src/modules/tickets/` (`tickets.routes.ts`, `tickets.service.ts`, `tickets.repository.ts`, `tickets.schemas.ts`) | `test/integration/ticket-purchase.acceptance.test.ts`, `(AC-16)` | Pass (local, com PostgreSQL real) |
| REQ-TP-07 / paginação da carteira (25 → 20 + `nextCursor`, depois 5 + `null`; `400` em `limit`/`cursor` inválidos) | TASK-TP-09 | `src/modules/tickets/` | `test/integration/ticket-purchase.acceptance.test.ts`, `(TASK-TP-09)` | Pass (local, com PostgreSQL real) |
| REQ-TP-13 / AC-17 (regras 1, 2, 3, 4 e 6) | TASK-TP-16 | `src/modules/tickets/tickets.service.ts` (`consumeForValidation`), `tickets.repository.ts` (`lockTicket`, `updateTicketLifecycle`) | `test/integration/tickets.consume.integration.test.ts`, `(AC-17)` | Pass (local, com PostgreSQL real) |
| REQ-TP-13 / regras 5 e 7 (`tickets.md` §5) | TASK-TP-16 | idem | `test/integration/tickets.consume.integration.test.ts`, `(rules 5 and 7, …)` | Pass (local, com PostgreSQL real) |
| REQ-TP-13 / AC-18 | TASK-TP-16 | idem (`SELECT … FOR UPDATE`) | `test/integration/tickets.consume.integration.test.ts`, `(AC-18)` | Pass, 20/20 seguidas (local, com PostgreSQL real) |
| REQ-TP-06 / AC-06 (20 execuções) | TASK-TP-10 | idem (`INSERT … ON CONFLICT DO NOTHING` e nova procura da chave) | `(AC-06)`, num ciclo de 20 processos | Pass, 20/20 (local, com PostgreSQL real) |
| REQ-TP-09 / AC-12 | TASK-TP-11 | `src/modules/tickets/tickets.routes.ts` (`isConnectionError` → `503` + `Retry-After: 5`), `src/app.ts` (`handleError`), `src/infra/db.ts` (ligação com prazo de 2 s) | `should answer 503 with Retry-After while the database is unreachable and then complete the purchase with K4 once (AC-12)` | Pass (local, com PostgreSQL real; pedido falhado em 47 ms) |
| REQ-TP-03 / AC-11 | TASK-TP-12 | `tickets.repository.ts` (`insertPurchase`, `insertTicket`: cópia de `version` e `price_cents`) | `should keep version 1 and 200 cents on the bought ticket and charge 250 with version 2 after T_single changes (AC-11)` | Pass (local, com PostgreSQL real) |

Todos os AC da spec (AC-01 a AC-18) têm teste. O FR-18 com tokens do login real (AC-11 de `accounts-access`) está em `accounts.wallet.acceptance.test.ts` (TASK-ACC-12).

## Evidência de execução

Diretório de trabalho e pré-requisitos: raiz do repositório, Node `v24.21.0`, `npm ci` executado a 2026-12-10.

### TASK-TP-02 — contrato OpenAPI (branch `feature/ticket-purchase-openapi`, a partir de `main` `d62f68b`)

O que foi feito: criado `backend/contracts/openapi/core-api.yaml` (OpenAPI 3.1), com `GET /v1/ticket-types`, `POST /v1/ticket-purchases`, `GET /v1/me/tickets` e `GET /v1/me/tickets/{ticketId}`, os esquemas `TicketType`, `Ticket`, `TicketPurchase`, `TicketPage` e `Problem`, os cabeçalhos `Idempotency-Key`, `Idempotency-Replayed`, `Retry-After` e `WWW-Authenticate`, as respostas Problem Details e exemplos completos.

- Lint OpenAPI (condição de conclusão de TASK-TP-02): `npx --yes @redocly/cli@2.89.0 lint backend/contracts/openapi/core-api.yaml` (configuração `recommended`, por omissão; o repositório não tem nenhum validador de OpenAPI, por isso o `npx` descarrega o pacote, com autorização do Bruno a 2026-12-10)
  Resultado: exit 0, "Your API description is valid", **0 erros e 1 aviso**: `operation-4xx-response` em `GET /v1/ticket-types` ("Operation must have at least one `4XX` response"). O aviso fica, de propósito: o `design.md` §3 só prevê `503` para esta rota pública e sem parâmetros. Acrescentar um 4XX que a rota nunca devolve seria inventar comportamento.
  Contraprova da validação dos exemplos: numa cópia fora do repositório, com `priceCents: "200"` (texto) num exemplo, o mesmo comando deu um segundo aviso, `no-invalid-media-type-examples`. Logo, no ficheiro real, os exemplos validam contra os esquemas.
- Verificações do repositório (o YAML não entra em nenhuma delas; servem para mostrar que nada partiu):
  `npm run lint` → exit 0; `npm run typecheck` → exit 0; `npm run build` → exit 0;
  `npm test` → exit 0: core-api 3 testes (2 pass, 1 skipped: o teste de PostgreSQL salta sem `TEST_DATABASE_URL`), outras duas workspaces 2 pass cada.
- Revisão humana contra `requirements.md`: **por fazer** (no PR).

Escolhas do contrato que o `design.md` §3 não fixava e que o revisor deve confirmar:

1. **Validade dos passes:** `validity = {kind: "duration", durationMinutes: N}`. O `design.md` só mostra o exemplo `journeys`; o nome segue a coluna `duration_minutes` em camelCase.
2. **`type` dos erros sem nome definido** (`400`, `404`, `500`, `503`): `about:blank`, como prevê a RFC 9457. Ficam com `type` próprio só os já nomeados na spec e no `auth-token.md`: `idempotency-key-reused`, `ticket-type-not-available`, `unauthenticated` e `forbidden`.
3. **`GET /v1/me/tickets/{ticketId}` com um `ticketId` que não é UUID → `400`.** O `design.md` §3 não lista `400` para o detalhe; seguiu-se a convenção "400 invalid input". Alternativa: `404`.
4. **`500`** documentado em todas as operações (convenções, "Errors"), embora o `design.md` §3 não o liste.
5. `servers`: `/api` (como o browser chama) e `/` (como o Express monta), para os caminhos `/v1/...` servirem aos dois.
6. Os UUIDs dos exemplos são ilustrativos. Os IDs fixos do *seed* FD-03 definem-se em TASK-TP-04.

### TASK-TP-03 — infraestrutura do `core-api` (branch `feature/ticket-purchase-core-infra`, empilhado sobre o PR #40)

O que foi feito:
- dependências do `core-api`: `pg` (passou de *devDependency* para dependência), `node-pg-migrate`, `jose`, `uuid` e `zod`, todas da lista autorizada no `AGENTS.md`;
- `src/config.ts`: `loadConfig()` exige `DATABASE_URL` e valida `PORT` (por omissão 3001) e `HOST` (por omissão `127.0.0.1`); `src/index.ts` termina com código 1 e uma mensagem de uma linha, sem *stack trace*;
- `src/infra/db.ts`: `createPool` (ligação com *timeout* de 2 s, `statement_timeout` e `query_timeout` de 5 s), `withTransaction` (BEGIN/COMMIT, ROLLBACK e erro relançado; uma ligação que falha no ROLLBACK é destruída) e `isConnectionError` (erros de rede, SQLSTATE da classe 08, 57P01–57P03 e os *timeouts* de ligação do `pg`);
- script `npm run migrate` (`node-pg-migrate --migrations-dir migrations --migration-file-language sql`);
- o `test` do `core-api` passou de `src/*.test.ts` para `src/**/*.test.ts`, para incluir os testes de `src/infra/` e dos módulos (o `test/integration/**` já estava incluído);
- `DATABASE_URL` de desenvolvimento no `compose.yaml` e no `scripts/dev.mjs` (`design.md` §7; as credenciais são as de `init.sql`).

**Desvio decidido pelo Bruno a 2026-12-10:** a TP-03 pedia que o arranque falhasse sem `DATABASE_URL` **e** sem `AUTH_JWT_SECRET`, mas só a TP-13 passa estas variáveis ao compose e ao CI. Se a TP-03 seguisse o texto à letra, o `container-smoke` e o `npm run dev` partiam já neste PR. Ficou decidido: `DATABASE_URL` obrigatório já, com o valor de dev no compose e no `dev.mjs`; o `AUTH_JWT_SECRET` passa a obrigatório na TP-06/TP-13, que trazem os segredos do CI e o do *environment* `development`. A produção (`deploy/prod/app.compose.yaml`) já passa as duas variáveis.

Testes primeiro: escreveram-se os 4 ficheiros de teste e criaram-se *stubs* só com as assinaturas (`loadConfig` devolvia valores vazios, `isConnectionError` devolvia `false`, `createPool` não tinha *timeouts*, `withTransaction` não abria transação, `index.ts` não lia a configuração).

- Pré-requisitos: `docker compose up -d --wait postgres`; `TEST_DATABASE_URL=postgres://metro_core:metro_core_dev@127.0.0.1:55432/metro_core`.
- Comando inicial: `npm test --workspace backend/core-api`
  Resultado: exit 1; 18 testes, **6 pass e 12 fail, todos por `AssertionError`** (nenhum erro de import ou de ambiente). Incluído o teste do arranque: o processo arrancou o servidor e foi morto ao fim de 10 s, sem exit 1. Dos 6 que passaram, 3 são os testes já existentes (`app.test.ts` e `postgres.test.ts`). Os outros 3 são novos e passaram contra o *stub* porque este já tinha esse comportamento: o *autocommit* fazia o COMMIT, `isConnectionError` devolvia `false` para os erros que não são de ligação e o cliente era libertado. Ficam como proteção contra regressões.
- Comando final: o mesmo, exit 0: **18 testes, 18 pass**. Sem `TEST_DATABASE_URL`: 18 testes, 14 pass, 4 skipped (os de PostgreSQL), exit 0.
- Uma correção de teste: `src/index.test.ts` falhou no `typecheck` (`TS2339: Property 'DATABASE_URL' does not exist`). Causa: tipagem do teste, sem nenhuma asserção alterada. Corrigida com `const env: NodeJS.ProcessEnv`.
- `npm run lint`, `npm run typecheck`, `npm test` e `npm run build` (raiz): exit 0.
- Condição de conclusão: `node dist/index.js` sem `DATABASE_URL` → exit 1, com a mensagem "core-api: invalid configuration. Missing required environment variable(s): DATABASE_URL". Com `DATABASE_URL` definido, arranca e fica a escutar.
- Smoke em contentores (o mesmo que o job `container-smoke`): `docker compose --profile container build` → exit 0. A primeira tentativa de `up --wait` falhou porque outro processo local já ocupava a porta 8080; o `core-api` tinha ficado *healthy*. Repetiu-se com um *override* fora do repositório que publica o frontend na porta 18080 e com `SMOKE_BASE_URL=http://127.0.0.1:18080`: `up --wait` exit 0 e `node scripts/smoke.mjs` exit 0, com todos os *health checks* OK. Dentro do contentor, o `core-api` tem o `DATABASE_URL` do compose.
- `npm run migrate --workspace backend/core-api -- --help` → exit 0. `-- up` falha porque a pasta `migrations/` ainda não existe (`scandir`); é a TASK-TP-04 que a cria.

Escolhas que o revisor deve confirmar: os *timeouts* de 5 s nas instruções (o `design.md` §6 diz "configurado", sem valor) e a lista de erros que `isConnectionError` trata como ligação (o `statement_timeout`, SQLSTATE 57014, **não** conta como ligação, por isso não dá `503`). O `pool` ainda não é criado no `index.ts`: quem o liga às rotas é a TASK-TP-07.

### TASK-TP-04 — migração `001_ticketing.sql` (branch `feature/ticket-purchase-migration`, empilhado sobre o PR #42)

O que foi feito: as tabelas `ticket_types`, `ticket_purchases` e `tickets`, com as restrições de `design.md` §2 e do ciclo de vida da DV-01 (FD-09: `status` só `issued`/`active`/`exhausted`). Também o índice da carteira e o *seed* FD-03 (3 tipos, valores fictícios iguais aos da demo). A secção `Down` serve só para dev: em produção, o *rollback* nunca corre migrações `down` (ADR-0010).

Testes primeiro. O teste corre a migração com o *runner* do `node-pg-migrate` num *schema* novo (`tp04_<uuid>`) e apaga-o no fim, por isso não depende do estado da base de testes. O *stub* da migração tinha só as colunas, sem restrições nem *seed*.

- Pré-requisitos: `docker compose up -d --wait postgres`; `TEST_DATABASE_URL=postgres://metro_core:metro_core_dev@127.0.0.1:55432/metro_core`.
- Comando inicial: `npx tsx --conditions=development --test backend/core-api/test/integration/ticketing.migration.test.ts`
  Resultado: exit 1; 8 testes, **3 pass e 5 fail, todos por `AssertionError`** ("Missing expected rejection" no `unique_violation` e nos `check_violation`; *seed* vazio no teste do FD-03). Passaram, contra o *stub*, o teste das tabelas e os dois controlos positivos (inserções válidas), que servem para provar que as rejeições vêm das restrições e não de dados mal preparados.
- Primeira execução com a migração real: exit 1, 8 fail. Causa no **código**: `error: check constraint "tickets_journeys_used_check" already exists` (42710). O `CHECK` da coluna `journeys_used` recebe automaticamente esse nome, e uma restrição nomeada usava-o também. A restrição nomeada passou a `tickets_journeys_within_limit_check`. Essa execução deixou um *schema* `tp04_*` por apagar, porque o `after()` só limpava se o `before()` tivesse aberto o cliente. A limpeza passou a abrir um cliente próprio (sem mudar nenhuma asserção), e o *schema* foi apagado à mão.
- Comando final: o mesmo, exit 0, **8/8 pass**. No fim não ficou nenhum *schema* `tp04_*`.
- `npm run lint`, `npm run typecheck`, `npm test` e `npm run build` (raiz): exit 0. Com PostgreSQL: `core-api` 26/26 pass. Sem `TEST_DATABASE_URL`: 14 pass e 12 skipped.
- Condição de conclusão: `DATABASE_URL=postgres://metro_core:metro_core_dev@127.0.0.1:55432/metro_core npm run migrate --workspace backend/core-api -- up` → exit 0, "Migrations complete!". Criou `ticket_types`, `ticket_purchases` e `tickets`, e o `ticket_types` tem `single|200`, `day|550` e `monthly|3000`. A base local não estava totalmente vazia: tinha só a tabela `pgmigrations`, vazia, deixada pela tentativa da TP-03. Um segundo `up` responde "No migrations to run!"; `down` remove as 3 tabelas e um novo `up` volta a criá-las.
- Os critérios de `unique_violation` (mesmo `(passenger_id, idempotency_key)`) e de `check_violation` (`status = 'expired'`) estão cobertos pelos testes acima.

Acréscimos ao `design.md` §2 que o revisor deve confirmar: `NOT NULL` e valores por omissão (`on_sale = true`, `version = 1`, `status = 'issued'`, `journeys_used = 0`, `created_at`/`updated_at = now()`); `CHECK` de montante ≥ 0 em `ticket_purchases.amount_cents` e `tickets.price_paid_cents`; em `tickets`, o mesmo `CHECK` de `validity_kind`/`journeys`/`duration_minutes` de `ticket_types`; nomes explícitos nas restrições; os IDs fixos do *seed* são os mesmos dos exemplos do OpenAPI (`01938a52-7c00-7000-8000-00000000000{1,2,3}`). O `backend/Dockerfile` ainda não copia a pasta `migrations/`: isso é da TASK-TP-13 (`MIGRATE_ON_START`).

### Testes de aceitação (TASK-TP-05)

Branch `feature/ticket-purchase-acceptance-tests`, empilhado sobre o PR #43. Os testes foram propostos (um por AC, com o que cada um verifica) e **aprovados pelo Bruno antes de serem escritos** (2026-12-10), juntamente com três escolhas de infraestrutura de teste:

1. **`createApp({ pool })`** em `src/app.ts` é o ponto de entrada da app com as dependências. Na fase vermelha é um *stub* que ignora o *pool*; as TASK-TP-07 e TP-08 ligam-no às rotas.
2. **`signTestToken` local** em `test/support/auth.ts`, com a assinatura do `auth-token.md` §3, feito com `jose` (só emite tokens, nunca os valida). Fica até `@metro/shared/auth` existir.
3. **`AUTH_JWT_SECRET` aleatório** definido em `process.env` pelo teste, antes de carregar a app.

Utilitários: `test/support/database.ts` cria um *schema* novo por ficheiro de teste, corre todas as migrações nele e devolve um *pool* ligado a esse *schema* (`options=-c search_path=…`). `reset()` (antes de cada teste) faz `TRUNCATE` de `tickets` e `ticket_purchases` e repõe `on_sale = true`; `drop()` apaga o *schema*.

- Pré-requisitos: `docker compose up -d --wait postgres`; `TEST_DATABASE_URL=postgres://metro_core:metro_core_dev@127.0.0.1:55432/metro_core`.
- Comando inicial: `npx tsx --conditions=development --test backend/core-api/test/integration/ticket-purchase.acceptance.test.ts`
  Resultado: exit 1; 14 testes, **14 fail, todos por `AssertionError`**: as rotas ainda não existem e respondem `404` (por exemplo, "missing key: expected 400, got 404", "no token: expected 401, got 404", "staff token: expected 403, got 404", "unknown type: expected 422, got 404"). Nenhum erro de import nem de ambiente; no fim não ficou nenhum *schema* `tp05_*`.
- **Vermelho visível sem partir o pipeline:** com 14 testes a falhar, o `npm test` do CI falharia e o *ruleset* bloqueava o merge. Cada AC ficou com a opção `todo: 'pending TASK-TP-nn'` (mapa `pendingUntil` no ficheiro). O `node:test` continua a correr estes testes e a mostrar as falhas (14 `AssertionError` no *log*), mas não falha a *suite*. **Cada tarefa tira o `todo` dos AC que põe verdes; as asserções não mudam.** Mesmo comando depois desta alteração: exit 0, `tests 14`, `todo 14`, `fail 0`.
- Duas correções pedidas pelo lint, sem tocar em asserções: o parâmetro do *stub* `createApp` passou a `void dependencies`; o `body: any` das respostas ficou com um `eslint-disable-next-line` justificado (JSON sem tipo, verificado pelas asserções).
- `npm run lint`, `npm run typecheck`, `npm test` e `npm run build` (raiz): exit 0. `core-api` com PostgreSQL: 40 testes, 26 pass, 14 todo, 0 fail. Sem `TEST_DATABASE_URL`: 14 pass, 26 skipped.
- **Falha no CI do PR #44 (`source-checks`, run 48461231332):** os 8 testes da migração (TASK-TP-04) falharam com `Error: Another migration is already running. Advisory lock mode is set to 'fail'.` Causa no **teste**, introduzida por esta tarefa: o `node-pg-migrate` tem um *advisory lock* por base de dados, e com dois ficheiros de teste a migrar em paralelo (cada um no seu *schema*) o segundo falhava logo. Localmente não aconteceu em 6 execuções seguidas dos dois ficheiros (questão de tempos). Foi reproduzido segurando o *lock* (`pg_advisory_lock(7241865325823964)`) noutra sessão: o teste da TP-04 falhou com o mesmo erro (8 fail). Correção: `advisoryLockMode: 'wait'` no *runner* de `test/support/database.ts` e no de `ticketing.migration.test.ts`, sem tocar em asserções. Com o *lock* ocupado durante 5 s, o mesmo teste esperou e passou (8/8, 9 s). Depois: `npm run lint`, `typecheck`, `test` e `build` com exit 0 (`core-api`: 26 pass, 14 todo, 0 fail).
- Comando final (verde): por executar. Cada AC passa na tarefa indicada na tabela acima.

### TASK-TP-06 e TASK-TP-07 — autenticação e catálogo (sessão `S-20261210-47`, a partir de `main` `3218140`)

Worktree `claude/tp-auth-catalog-dd0cb4`, criada de `origin/main` depois do merge do PR #59 (`@metro/shared/auth` e `@metro/shared/problem`). Pré-requisitos: PostgreSQL local já a correr (`127.0.0.1:55432`, *healthy*); `TEST_DATABASE_URL=postgres://metro_core:metro_core_dev@127.0.0.1:55432/metro_core`; Node `v24.21.0`.

**TASK-TP-06, com os seguimentos de `accounts-access` (`tasks.md`, "Seguimentos"):** não se criou `requirePassenger` nem `src/infra/auth.ts`. A rota de compra usa `requireRole('passenger')` de `@metro/shared/auth`, dentro de um *router* `createRouter()` (ADR-0012), e `test/support/auth.ts` passou a reexportar `signTestToken` de `@metro/shared/auth` (o emissor local da TP-05 foi apagado). Os testes unitários que a TP-06 pedia (token ausente, inválido, expirado e com outro papel, `sub` UUID, `exp`) já existem no `@metro/shared` (`backend/shared/src/auth.test.ts`, AC-12 e AC-13 de `accounts-access`, PR #59), por isso não se duplicaram no `core-api`; aqui ficam o AC-08 e o AC-15 pela API.

- Alterações ao ficheiro de teste, **sem tocar em asserções**: (1) o `todo` do AC-08 e do AC-15 saiu do mapa `pendingUntil` (regra da TP-05: cada tarefa tira o `todo` dos AC que põe verdes); (2) o ficheiro chama `configureAuth({ jwtSecret: process.env.AUTH_JWT_SECRET })` logo a seguir a definir o segredo. Justificação: o `@metro/shared/auth` só valida tokens depois de `configureAuth` (fecha por omissão com `500`), e no arranque real quem o chama é o `index.ts` na TASK-ACC-05. Os testes constroem a app com `createApp`, sem passar pelo `index.ts`, por isso fazem eles a configuração.
- Vermelho: `npx tsx --conditions=development --test backend/core-api/test/integration/ticket-purchase.acceptance.test.ts` → exit 1; 14 testes, **2 fail, 12 todo**. As duas falhas são `AssertionError`: "no token: expected 401, got 404" (AC-08) e "staff token: expected 403, got 404" (AC-15).
- Implementação: `src/modules/tickets/tickets.routes.ts` com `POST /v1/ticket-purchases` protegido por `requireRole('passenger')`. **Atalho registado:** depois da autenticação, a rota responde `501` (Problem Details, `sendProblem`) até a TASK-TP-08 implementar a compra; o OpenAPI não prevê `501`, e o atalho tem de desaparecer na TP-08. `createApp({ pool })` passou a construir uma app nova com `/health` e o *router* de bilhetes; o `export const app` ficou só com `/health`, para os testes que não usam base de dados (`app.test.ts`, `observability.acceptance.test.ts`).
- Verde: o mesmo comando → exit 0; 14 testes, **2 pass (AC-08, AC-15), 12 todo, 0 fail**.

**TASK-TP-07 — catálogo:** `tickets.repository.ts` (`listTicketTypesOnSale`: só `on_sale`, ordenado por preço e código só para a resposta ser estável), `tickets.service.ts` (`listTicketTypes`, que converte a linha no `TicketType` do OpenAPI, com `validity` `{kind: 'journeys', journeys}` ou `{kind: 'duration', durationMinutes}`) e a rota pública `GET /v1/ticket-types` com `publicRoute()`. Uma falha de ligação à base (`isConnectionError`) responde `503` + `Retry-After: 5` em Problem Details (design §6); os outros erros seguem para o Express.

- Testes primeiro: o `todo` do AC-01 saiu do mapa (sem mudar asserções) e escreveu-se `src/modules/tickets/tickets.routes.test.ts` (o `503`, com um *pool* falso que rejeita com `ECONNREFUSED`).
- Vermelho: o comando da aceitação → exit 1; 14 testes, 2 pass, **1 fail (AC-01, `AssertionError` "404 !== 200")**, 11 todo. `npx tsx --conditions=development --test backend/core-api/src/modules/tickets/tickets.routes.test.ts` → exit 1, 1 fail, `AssertionError` "404 !== 503".
- Verde: os dois ficheiros juntos → exit 0; 15 testes, **4 pass (503, AC-01, AC-08, AC-15), 11 todo, 0 fail**.
- `index.ts`: cria o *pool* com `createPool({ connectionString: config.databaseUrl })` e arranca `createApp({ pool })`; no `SIGTERM`/`SIGINT` fecha o servidor e depois o *pool*. Verificação manual: `DATABASE_URL=… PORT=38101 npx tsx --conditions=development src/index.ts` (na base local, já migrada na TP-04) → `GET /v1/ticket-types` `200` com os 3 tipos do *seed* FD-03; `POST /v1/ticket-purchases` → `500` `internal-error` (Problem Details), porque o `index.ts` ainda não chama `configureAuth`. É o comportamento previsto do `@metro/shared/auth` (fecha por omissão) e fica resolvido na TASK-ACC-05.
- **Não feito, de propósito:** `configureAuth`/`configureProblem` no `index.ts`. A TASK-ACC-05 (`accounts-access/tasks.md`) é dona dessas chamadas, com `loadAuthConfig(env, {serviceToken: 'required'})` no `config.ts`; fazê-lo aqui colidiria com ela. Até lá, o `instance` dos erros sai sem o prefixo `/api`.
- Verificações da raiz, com `TEST_DATABASE_URL` definido: `npm run lint` → exit 0; `npm run typecheck` → exit 0; `npm test` → exit 0 (`@metro/shared` 12 pass; `core-api` 46 testes, 30 pass, 16 todo, 0 fail; `notification-service` e `validation-service` 2 pass e 4 todo cada); `npm run build` → exit 0.
- Não corrido: o *smoke* em contentores (`container-smoke`). No contentor ainda não há migrações (TASK-TP-13), por isso o `GET /v1/ticket-types` aí falharia com `500`; o *smoke* só verifica o `/health`.

### TASK-TP-16, TASK-TP-08 e TASK-TP-09 (sessão `S-20261210-49`, a partir de `main` `4630850`)

Worktree `claude/tp-purchase-8da35b`, criada de `origin/main` `4630850` depois do merge dos PR #59 a #63 (confirmado com `git fetch`: `HEAD` = `origin/main`). Pré-requisitos: PostgreSQL do compose já a correr (`127.0.0.1:55432`, *healthy*); `TEST_DATABASE_URL=postgres://metro_core:metro_core_dev@127.0.0.1:55432/metro_core`; `npm ci`. As tarefas foram feitas por esta ordem, uma de cada vez, cada uma com vermelho antes do código.

**TASK-TP-16 — `consumeForValidation`** (contrato `backend/contracts/tickets.md` §3). A assinatura é a do contrato: `ticketsService.consumeForValidation(tx: Tx, ticketId: string, at: Date): Promise<ConsumeResult>`, exportada de `src/modules/tickets/tickets.service.ts` (objeto `ticketsService`; o tipo `ConsumeResult` também é exportado). O repositório lê a linha com `SELECT … FOR UPDATE` (`lockTicket`) e grava com `updateTicketLifecycle`; as regras 1 a 7 estão no serviço, pela ordem do contrato. A função não faz `COMMIT` nem `ROLLBACK` e deixa passar os erros da base de dados.

- Testes primeiro: `test/integration/tickets.consume.integration.test.ts`, com 3 testes (AC-17; regras 5 e 7, que o contrato §5 pede e o AC-17 não cobre; AC-18). *Stub* com a assinatura do contrato, que devolvia sempre `ticket-not-found`.
- Vermelho: `npx tsx --conditions=development --test test/integration/tickets.consume.integration.test.ts` (em `backend/core-api`) → exit 1; 3 testes, **3 fail, todos `AssertionError`** (por exemplo, AC-18: `actual [ 'ticket-not-found', 'ticket-not-found' ]`, `expected [ 'accepted', 'ticket-exhausted' ]`).
- Verde: o mesmo comando → exit 0, 3/3 pass.
- **Correção do teste AC-18, antes de o dar por concluído (teste novo desta sessão, nenhuma asserção mudou):** como contraprova, tirou-se o `FOR UPDATE` do repositório e o AC-18 **continuou a passar** (5/5): sem coordenação, as duas transações corriam uma depois da outra e o teste não provava nada. O teste passou a forçar a sobreposição: a transação A consome o bilhete e só faz `COMMIT` quando a B está à espera de um *lock* (consulta a `pg_stat_activity`, sem `sleep` fixo, com prazo de 5 s). Com isto, **sem `FOR UPDATE` falha 5/5** (`actual [ 'accepted', 'accepted' ]`) e **com `FOR UPDATE` passa 20/20 seguidas** (`--test-name-pattern "AC-18"`, num ciclo de 20 processos). O `FOR UPDATE` foi reposto e verificado.
- Decisão do agente a confirmar: um `ticketId` que não é UUID devolve `ticket-not-found` (regra 1) sem ir à base de dados, porque o *cast* para `uuid` daria erro `22P02` e abortaria a transação de quem chama.

**TASK-TP-08 — compra idempotente** (design §4, ADR-0009). Substitui o `501`. `tickets.schemas.ts` (zod): `Idempotency-Key` de 8 a 128 `[A-Za-z0-9_-]` (FD-08) e corpo `strictObject({ ticketTypeId: uuid })`. `purchaseTicket` no serviço: *hash* SHA-256 do JSON canónico do corpo validado (`{"ticketTypeId":"…"}`); (1) procura `(passenger_id, idempotency_key)` antes das regras de negócio — mesmo *hash* → `201` com o `response_body` guardado e `Idempotency-Replayed: true`; outro *hash* → `409 idempotency-key-reused`; (2) senão, numa transação: tipo `WHERE id AND on_sale FOR SHARE` (sem tipo → `422 ticket-type-not-available`, *rollback*), `INSERT ticket_purchases … ON CONFLICT (passenger_id, idempotency_key) DO NOTHING`, e, se inseriu, `INSERT tickets` (cópia das condições, `issued`) e `UPDATE ticket_purchases SET response_body`. Se o `INSERT` não inseriu (pedido concorrente confirmou primeiro), volta a (1) uma vez. IDs UUID v7 (`uuid.v7`); `passengerId` só de `req.auth.accountId`; falha de ligação → `503` + `Retry-After: 5`. Log de uma linha com os IDs da aquisição e do bilhete, sem token nem dados pessoais (REQ-TP-10).

- Testes primeiro: o `todo` de AC-03, 04, 05, 06, 07, 09, 13 e 14 saiu do mapa `pendingUntil` (regra da TP-05), sem mudar asserções. O AC-02 ficou em `todo` até à TP-09 (precisa da carteira).
- Vermelho: `npx tsx --conditions=development --test test/integration/ticket-purchase.acceptance.test.ts` → exit 1; 14 testes, 3 pass (AC-01, 08, 15), **8 fail, todos `AssertionError`** (a rota respondia `501`: "missing key: expected 400, got 501", "unknown type: expected 422, got 501", `201` esperado), 3 todo.
- Verde: o mesmo comando → exit 0; 14 testes, **11 pass, 0 fail, 3 todo** (AC-02, 10, 16).
- AC-06 (condição da TP-10, corrida aqui só como verificação): 20/20 seguidas. Para saber se o ramo de conflito é mesmo exercitado, pôs-se temporariamente um `console.log` nesse ramo: apareceu em 4 de 5 execuções do AC-06. O `console.log` foi retirado. A TP-10 continua por fechar formalmente.
- **O SQL da transação precisa de revisão humana** (condição de conclusão da TP-08): `tickets.repository.ts`, funções `findPurchaseByKey`, `lockTicketTypeOnSale`, `insertPurchase`, `insertTicket` e `setPurchaseResponse`.

**TASK-TP-09 — carteira.** `GET /v1/me/tickets` (cursor opaco em base64url de `{"p": purchasedAt, "i": id}`, o formato do exemplo do OpenAPI; `limit` 1 a 100, por omissão 20; `400` se `limit` ou `cursor` forem inválidos) e `GET /v1/me/tickets/{ticketId}` (`400` se não for UUID; `404` se não existir ou for de outra conta, DD-02). As duas consultas calculam o estado efetivo em SQL (`CASE WHEN status = 'active' AND expires_at <= $now THEN 'expired'`), com a hora do Core, sem escrever (FD-09).

- Testes primeiro: o `todo` de AC-02, AC-10 e AC-16 saiu do mapa, sem mudar asserções. Acrescentou-se **um teste novo** (não é um AC; é a condição de conclusão da TP-09 em `tasks.md`): 25 compras → página de 20 com `nextCursor`, depois 5 com `null`, sem repetidos, por ordem `purchased_at DESC, id DESC`; e `400` para `limit=0`, `limit=101`, `limit=abc` e `cursor=not-a-cursor`.
- Vermelho: o mesmo comando → exit 1; 15 testes, 11 pass, **4 fail, todos `AssertionError` `404 !== 200`** (AC-02, AC-10, AC-16 e o da paginação).
- Verde: o mesmo comando → exit 0; **15 testes, 15 pass, 0 fail, 0 todo**.
- Atalho registado no código (`shortcut:`): o cursor guarda milissegundos; serve porque `purchased_at` é sempre escrito a partir de um `Date` de JS.

**Verificações finais (raiz, com `TEST_DATABASE_URL`):** `npm run lint` → exit 0; `npm run typecheck` → exit 0; `npm run build` → exit 0; `npm test` → exit 0 (`@metro/shared` 15 pass; `core-api` 81 testes, 76 pass, 0 fail, 5 todo, todos de `observability` TASK-OBS-04/06; `notification-service` e `validation-service` 2 pass e 4 todo cada).

**Smoke em contentores:** a porta `127.0.0.1:8080` estava ocupada por outro processo, e a `127.0.0.1:55432` pelo PostgreSQL partilhado (projeto Compose `metroisjustabus`). Correu-se com `FRONTEND_BIND_ADDRESS=127.0.0.2`, `AUTH_JWT_SECRET` e `SERVICE_TOKEN` gerados com `openssl rand -hex 32`, e um *override* fora do repositório que publica o PostgreSQL deste projeto em `55433`: `docker compose --profile container build` → exit 0; `up -d --no-build --wait` → exit 0; `SMOKE_BASE_URL=http://127.0.0.2:8080 node scripts/smoke.mjs` → exit 0 (frontend, `core-api` e `notification-service` OK); `down` → exit 0. O PostgreSQL partilhado continuou a correr. O *smoke* só verifica o `/health`; no contentor ainda não há migrações (TASK-TP-13).

**Não corrido:** CI (não houve *push*); AC-11 e AC-12 (TP-12, TP-11). A confirmação do João de que a assinatura serve à VAL-04 (condição da TP-16) está por obter.

### Revisão do PR #66 (Gonçalo e Miguel), na mesma sessão de coordenação `S-20261210-44`

Pedidos da revisão, analisados antes de corrigir; os três confirmaram-se com um teste que falhava:
- **Gonçalo (*changes requested*):** a primeira procura da chave acontece fora da transação. Se outro pedido confirmar a mesma chave depois dessa procura e o tipo sair de venda antes do `FOR SHARE`, o segundo pedido respondia `422` em vez de repetição (mesmo corpo) ou `409` (outro corpo), contra o AC-14 e o ADR-0009.
- **Miguel (sem bloqueio):** o *hash* usava o `ticketTypeId` tal como chegava; a mesma chave com o UUID em maiúsculas dava `409` em vez de repetição.

**Testes novos** em `ticket-purchase.acceptance.test.ts`, sem alterar asserções existentes: dois testes de concorrência, em que uma transação de teste segura o tipo com `FOR UPDATE`, espera (pela condição em `pg_stat_activity`, sem `sleep`) que o pedido B fique bloqueado no `FOR SHARE` depois da procura, e só então confirma a compra com `K1` e tira o tipo de venda; e um teste da repetição com o UUID em maiúsculas.
- Vermelho: `TEST_DATABASE_URL=… npx tsx --test --test-name-pattern "PR #66" test/integration/ticket-purchase.acceptance.test.ts` → 3 fail por asserção (`422` em vez de `201`; `expected 409, got 422`; `409` em vez de `201`).
- Correção em `purchaseTicket`: o `ticketTypeId` passa a minúsculas antes do *hash*; um `422` volta a consultar a chave e, se já estiver confirmada, devolve a repetição ou o `409`. Se o outro pedido ainda não confirmou, o `422` é o resultado de uma ordem em série com este pedido primeiro e não deixa rasto. Sem *locks* aplicacionais (design §4, ADR-0009).
- Verde: o mesmo comando → 3 pass, 0 fail. Os testes `PR #66`, AC-06 e AC-14 passaram em **20 execuções seguidas sem falhas**.

**Verificações (raiz, com `TEST_DATABASE_URL`):** `npm run lint`, `typecheck`, `build` → exit 0; `npm test` → exit 0 (`@metro/shared` 15 pass; `core-api` 84 testes, 79 pass, 0 fail, 5 todo de `observability`; `notification-service` e `validation-service` 2 pass e 4 todo cada). Smoke em contentores não corrido de novo (só mudou `tickets.service.ts` e testes).

### TASK-TP-10, TP-11 e TP-12 (sessão `S-20261211-23`, a partir de `main` `91724f0`)

Worktree `claude/tests-evidence-17921d`, em `origin/main` `91724f0` (merge do PR #69; `git fetch` + `git merge --ff-only origin/main` → "Already up to date"). Pré-requisitos: PostgreSQL do compose já a correr (`metroisjustabus-postgres-1`, `127.0.0.1:55432`); `TEST_DATABASE_URL=postgres://metro_core:metro_core_dev@127.0.0.1:55432/metro_core`; Windows 11, Git Bash. Os comandos correram na raiz da *worktree*.

**Só testes, nenhum código de produção mudou.** O código destes AC já existia (TP-08, TP-09 e o gestor de erros da ACC-09), por isso os testes novos **passaram à primeira**. Para mostrar que conseguem falhar por asserção, partiu-se o código de propósito (nunca o teste), correu-se, e repôs-se com `git checkout -- backend/core-api/src` (o `git status` final só mostra os ficheiros de teste).

**TASK-TP-10 — AC-06 em 20 execuções.** Teste sem alterações.
- Comando (Git Bash): `pass=0; fail=0; for i in $(seq 1 20); do out=$(npx tsx --conditions=development --test --test-name-pattern "AC-06" backend/core-api/test/integration/ticket-purchase.acceptance.test.ts 2>&1); if [ $? -eq 0 ] && grep -q "ℹ pass 1" <<<"$out" && grep -q "ℹ fail 0" <<<"$out"; then pass=$((pass+1)); else fail=$((fail+1)); fi; done; echo "pass=$pass fail=$fail"`
  Resultado: `pass=20 fail=0`. Cada execução é um processo novo, com o seu esquema `tp05_*`.
- **Defeito do agente, corrigido:** a primeira versão do ciclo procurava `^# pass 1` (formato TAP), mas o `node --test` num terminal usa o *reporter* `spec` (`ℹ pass 1`), e contou 20 falhas. Os 20 *logs* dessa execução tinham todos `ℹ pass 1`; repetiu-se o ciclo com a verificação certa (resultado acima).

**TASK-TP-11 — AC-12.** Teste novo `should answer 503 with Retry-After while the database is unreachable and then complete the purchase with K4 once (AC-12)`. A base "em baixo" é a mesma app com um *pool* para uma porta fechada (`127.0.0.1:1`), como o AC-22 de `accounts-access`; "depois de a base recuperar" é a app do teste, com o *pool* do esquema. Sem `sleep`: a recusa da ligação é imediata. O teste mede a duração do pedido falhado com `performance.now()` e exige menos de 5 s; verifica `503` em Problem Details, `Retry-After` ≥ 1, depois `201` sem `Idempotency-Replayed` e exatamente 1 bilhete de `P1`. O mapa `pendingUntil` ganhou `AC-11` e `AC-12` sem `todo`; o comentário do início do ficheiro passou a dizer que cobre AC-01 a AC-16; `call()` aceita um `url` opcional. Nenhuma asserção existente mudou.
- Comando: `npx tsx --conditions=development --test --test-name-pattern "AC-1[12]\b" backend/core-api/test/integration/ticket-purchase.acceptance.test.ts`
  Resultado: `tests 2, pass 2, fail 0`; o AC-12 demorou 47 ms no total.
- Contraprova: o `503` é dado em dois sítios (`unavailableOrThrow` em `tickets.routes.ts` e `handleError` em `app.ts`). Partindo só o primeiro, o teste continuou verde, porque o segundo apanha o erro. Partindo os dois (`if (true || !isConnectionError(error)) throw error;` e `if (false && isConnectionError(error))`): `fail 1`, `AssertionError [ERR_ASSERTION]: database unreachable: expected 503, got 500`. Código reposto.
- O critério "parar o contentor" de `tasks.md` não se usou: o PostgreSQL do compose é partilhado com outras sessões; a porta fechada é a primeira alternativa que a tarefa aceita.

**TASK-TP-12 — AC-11.** Teste novo `should keep version 1 and 200 cents on the bought ticket and charge 250 with version 2 after T_single changes (AC-11)`: compra com `K1`, `UPDATE ticket_types SET version = 2, price_cents = 250` (o AC diz que a mudança é feita na base), detalhe do bilhete com `ticketTypeVersion = 1` e `pricePaidCents = 200`, e compra nova com `K2` com versão 2 e 250 cêntimos. No fim repõe a versão 1 e os 200 cêntimos, porque o `reset()` só repõe `on_sale` e os outros testes esperam o *seed*.
- Resultado: no comando acima, pass.
- Contraprova: com `insertTicket` a gravar a versão fixa `1` em vez de `type.version` (`tickets.repository.ts`, linha 142): `fail 1`, `AssertionError … actual: 1, expected: 2`. Código reposto.

**Verificações (raiz, com `TEST_DATABASE_URL`).** A primeira execução falhou por **ambiente**: o `node_modules` desta *worktree* era anterior aos PR #68/#69 (`typecheck` e `build` com `TS2307: Cannot find module 'amqplib'`; `npm test` com `ERR_MODULE_NOT_FOUND` de `amqplib` e `ajv`). Depois de `npm ci`: `npm run lint` → exit 0; `npm run typecheck` → exit 0; `npm run build` → exit 0; `npm test` → exit 0 (`@metro/shared` 26 testes, 19 pass, 7 *skipped*; `core-api` 87 testes, 82 pass, 0 fail, 5 todo de `observability`; `validation-service` 2 pass e 4 todo; `notification-service` 57 testes, 27 pass, 26 *skipped*, 4 todo). Os *skipped* do `@metro/shared` e do `notification-service` precisam de `TEST_AMQP_URL` (RabbitMQ), que esta sessão não definiu; são de outras funcionalidades.

**Não corrido:** CI (não houve *push*); smoke em contentores (não mudou código de produção).

## Uso de IA e decisões humanas

- Ferramenta/modelo e instrução representativa: Claude Code (desktop) / Claude Opus 5.5, sessão `S-20261210-02`. Instrução: "diz-me qual é a próxima TASK-TP por fazer (respeitando as dependências) e o que bloqueia. Uma tarefa por PR, testes primeiro […], e regista os resultados reais no validation.md."
- Revisão humana e decisões: o Bruno decidiu que, por regra, o agente pára antes do commit (como o prompt 5 do guia); na TASK-TP-02 pediu depois ao agente que fizesse o commit e abrisse o PR #40. Na TASK-TP-03 decidiu o desvio do `AUTH_JWT_SECRET` descrito acima (sessão `S-20261210-03`). TASK-TP-04: sessão `S-20261210-04`, sem decisões novas. TASK-TP-05 (sessão `S-20261210-05`): o Bruno aprovou os 14 testes e as três escolhas de infraestrutura antes da escrita; decidiu também continuar as tarefas com PRs empilhados. Antes de escrever, o agente não tinha lido o guia `2026-12-05-fluxo-spec-agente.md` nem o *steering*; o Bruno perguntou se o tinha feito e o agente leu-os, o que corrigiu o nome do branch (`feature/…`) e o fluxo de commit.
- TASK-TP-06 e TP-07 (sessão `S-20261210-47`): instrução do Bruno, dada noutra sessão, para fazer a TP-06 com os seguimentos de `accounts-access` e depois a TP-07, e para não chamar `configureAuth`/`configureProblem` no `index.ts` se isso colidisse com a TASK-ACC-05. Colidia, por isso ficou de fora (ver acima). O atalho `501` na rota de compra é uma escolha do agente, a confirmar na revisão.
- TASK-TP-16, TP-08 e TP-09 (sessão `S-20261210-49`): instrução do Bruno, dada noutra sessão, para fazer as três por esta ordem, com testes primeiro e sem commit. Escolhas do agente a confirmar na revisão: `ticket-not-found` para um `ticketId` que não é UUID; a correção do teste AC-18 (descrita acima); o teste novo da paginação; a linha de log da compra.
- TASK-TP-10, TP-11, TP-12 e TP-15 (sessão `S-20261211-23`): instrução do Bruno, dada noutra sessão, para fechar os testes e a evidência por esta ordem, com testes primeiro, sem commit e sem mexer em `compose.yaml`, no *pipeline*, em `scripts/` nem em `frontend/`. Escolhas do agente a confirmar na revisão: a porta fechada em vez de parar o contentor (AC-12); repor a versão e o preço no fim do AC-11 dentro do próprio teste, em vez de mudar o `reset()`; as contraprovas por código partido, porque os testes passaram à primeira.
- Alterações aos artefactos do PL6: nenhuma.

## Limitações e reflexão

- O lint valida a estrutura e os exemplos contra os esquemas, mas não diz se o contrato está certo face ao `requirements.md`: isso é a revisão humana do PR.
- ~~**TASK-TP-06 em espera (decisão do Bruno, 2026-12-10):** não avança até existir a spec de `accounts-access` com o *middleware* partilhado (`requireRole` em `@metro/shared/auth`), que o Bruno vai escrever primeiro.~~ Desbloqueada com o PR #59 e feita na sessão `S-20261210-47`. O `tasks.md` desta spec ainda fala em `requirePassenger`; a mudança está registada nos "Seguimentos" de `accounts-access/tasks.md`.
- Bloqueios encontrados (fora de TASK-TP-02): a TASK-TP-06 (`requirePassenger` no `core-api`) contradiz o `conventions.md` e o `auth-token.md` §3, que exigem o *middleware* partilhado `@metro/shared/auth` (de `accounts-access`); a TASK-TP-08 precisa do ADR-0009 (idempotência) e do ADR-0007 (pagamento simulado), ainda "por escrever" em `Documentation/adr/README.md`.
- Os testes da TP-10 a TP-12 foram escritos depois do código que verificam; a fase vermelha da TP-05 já os previa como "pendentes", mas o AC-11 e o AC-12 não estavam no ficheiro. Por isso, a prova de que detetam regressões é a contraprova com o código partido, e não um vermelho antes da implementação. O AC-12 cobre a base inacessível desde o início do pedido; uma ligação que cai a meio da transação não é testada.
- Reflexão (PL7): os AC com dados concretos (`K4`, 200 → 250 cêntimos, versão 1 → 2) e o "como" das tarefas (porta fechada, sem `sleep`, prazo de 5 s) deram os testes quase escritos. Foi preciso julgamento para perceber que o `503` está em dois sítios, o que obrigou a partir os dois para a contraprova do AC-12.
