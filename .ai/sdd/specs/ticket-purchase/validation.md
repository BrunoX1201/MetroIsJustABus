# Validação — Aquisição de bilhetes (`ticket-purchase`)

**Requisitos do projeto cobertos:** FR-9 (catálogo para o passageiro), FR-10, FR-11; NFR-3 (compra), NFR-7 · **Data:** 2026-12-10 (PL7)
**Estado:** em curso. TASK-TP-01 concluída a 7/12; TASK-TP-02 (contrato OpenAPI, PR #40) validada pelo lint, à espera de revisão humana. TASK-TP-03 (infraestrutura do `core-api`) implementada com testes, à espera de revisão. Ainda não há testes de aceitação.

## Âmbito e rastreabilidade

Cenário(s) completo(s) selecionado(s): o alvo mínimo de `tasks.md`, **AC-02, AC-03 e AC-06** com PostgreSQL real. A API emite um bilhete, mostra-o na carteira e devolve o mesmo resultado no retry; dois pedidos simultâneos com a mesma chave emitem um só bilhete.
Tarefas concluídas: TASK-TP-01. Em revisão: TASK-TP-02 e TASK-TP-03. Trabalho por fazer: TASK-TP-04 a TASK-TP-16.

| Requisito / cenário | Tarefa | Localização no código | Identificador do teste | Resultado final |
|---|---|---|---|---|
| REQ-TP-01…12 / contrato dos 4 endpoints | TASK-TP-02 | `backend/contracts/openapi/core-api.yaml` | lint OpenAPI (Redocly 2.89.0) | Pass (0 erros, 1 aviso justificado); revisão humana por fazer |
| REQ-TP-09; DD-04, DD-06 / infraestrutura | TASK-TP-03 | `backend/core-api/src/config.ts`, `src/infra/db.ts`, `src/index.ts` | `src/config.test.ts`, `src/infra/db.test.ts`, `src/index.test.ts`, `test/integration/db.integration.test.ts` (15 testes) | Pass (local, com PostgreSQL real) |
| REQ-TP-02, 03, 07, 10 / AC-02 | TASK-TP-08, TP-09 | — | — | Not run |
| REQ-TP-04 / AC-03 | TASK-TP-08 | — | — | Not run |
| REQ-TP-06 / AC-06 | TASK-TP-10 | — | — | Not run |

A tabela ganha uma linha por AC quando os testes de TASK-TP-05 forem escritos.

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

### Testes de aceitação (TASK-TP-05)

- Comando inicial: por executar (TASK-TP-05).
- Comando(s) final(is): por executar.

## Uso de IA e decisões humanas

- Ferramenta/modelo e instrução representativa: Claude Code (desktop) / Claude Opus 5.5, sessão `S-20261210-02`. Instrução: "diz-me qual é a próxima TASK-TP por fazer (respeitando as dependências) e o que bloqueia. Uma tarefa por PR, testes primeiro […], e regista os resultados reais no validation.md."
- Revisão humana e decisões: o Bruno decidiu que, por regra, o agente pára antes do commit (como o prompt 5 do guia); na TASK-TP-02 pediu depois ao agente que fizesse o commit e abrisse o PR #40. Na TASK-TP-03 decidiu o desvio do `AUTH_JWT_SECRET` descrito acima (sessão `S-20261210-03`). Antes de escrever, o agente não tinha lido o guia `2026-12-05-fluxo-spec-agente.md` nem o *steering*; o Bruno perguntou se o tinha feito e o agente leu-os, o que corrigiu o nome do branch (`feature/…`) e o fluxo de commit.
- Alterações aos artefactos do PL6: nenhuma.

## Limitações e reflexão

- O lint valida a estrutura e os exemplos contra os esquemas, mas não diz se o contrato está certo face ao `requirements.md`: isso é a revisão humana do PR.
- Bloqueios encontrados (fora de TASK-TP-02): a TASK-TP-06 (`requirePassenger` no `core-api`) contradiz o `conventions.md` e o `auth-token.md` §3, que exigem o *middleware* partilhado `@metro/shared/auth` (de `accounts-access`); a TASK-TP-08 precisa do ADR-0009 (idempotência) e do ADR-0007 (pagamento simulado), ainda "por escrever" em `Documentation/adr/README.md`.
