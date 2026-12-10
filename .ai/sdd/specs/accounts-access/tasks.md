# Tarefas — Contas e acesso (`accounts-access`)

**Requisitos do projeto cobertos:** FR-18; NFR-5; FR-22 (base) · **Estado:** PL6, revisto · 2026-12-10. Os findings R-01 a R-17 de `review.md` foram aceites pelo dono e aplicados: nova ordem (R-06), TASK-ACC-16 e ACC-17 (ADR, R-03 e R-07). São para executar no PL7. **Nada disto foi implementado no PL6.**
Referências: `requirements.md` (REQ-ACC, AC, FD, OQ) e `design.md` (DD) desta pasta; contrato `backend/contracts/auth-token.md`.

Regras para quem executa, humano ou agente (princípios 18 a 23):

- uma tarefa por *commit*/PR pequeno, com Conventional Commits (`feat(shared): …`, `feat(core-api): …`) e, se for um agente, o *trailer* `Agent-Session`;
- testes primeiro: a falha inicial (por asserção) fica registada em `validation.md` antes de implementar;
- não alterar critérios de aceitação nem testes para "passar"; qualquer correção de teste fica justificada em `validation.md` e é aprovada por um humano (princípio 20);
- a conclusão é sempre verificada por um comando executado, e não pela afirmação do agente;
- o agente pára antes do *commit*: deixa o diff e o texto do PR prontos para o dono.

**Alvo mínimo do PL7:** **AC-01, AC-06, AC-09, AC-10, AC-12, AC-13 e AC-18** a passar com PostgreSQL real. Um visitante regista-se, entra, recebe um token que todos os serviços aceitam, consulta só os seus dados, e uma rota de pessoal recusa um passageiro; uma operação de pessoal consegue gravar auditoria na sua transação. Para isto: TASK-ACC-01 a ACC-11, ACC-16 e ACC-17. A ACC-08 (passwords) é precisa para a ACC-09, e a ACC-11 (script) para o `ST` do AC-09 (R-06 da revisão). O AC-11 (o teste do FR-18 em `Requirements.md`, com a carteira) junta-se ao alvo assim que a TASK-TP-09 entrar (TASK-ACC-12).

**Prioridade para a equipa:** duas cadeias curtas, em PRs próprios, primeiro que tudo.

- ACC-16 (ADR-0012) e ACC-03 → **ACC-04** (`@metro/shared/auth`): desbloqueia a TASK-TP-06, a DV-20 de `ticket-validation` e os testes de `disruptions` e `notifications`.
- ACC-06 (migração) → **ACC-10** (`audit.record`, com os seus próprios testes primeiro): desbloqueia a TASK-DIS-09/10. Já não depende dos testes de aceitação do registo nem da configuração do CI.

## Cobertura

| Requisito | Tarefas de implementação | Tarefas de validação |
|---|---|---|
| REQ-ACC-01 | ACC-06, ACC-09 | ACC-07 (AC-01..AC-04) |
| REQ-ACC-02 | ACC-08 | ACC-07 (AC-05, AC-20), ACC-08 (unitário) |
| REQ-ACC-03 | ACC-08, ACC-09 | ACC-07 (AC-06, AC-07), ACC-09 (unitário do *hash* fictício, FD-06) |
| REQ-ACC-04 | ACC-09 | ACC-07 (AC-09, AC-10), ACC-12 (AC-11) |
| REQ-ACC-05 | ACC-04 | ACC-03 (AC-12..AC-16) |
| REQ-ACC-06 | ACC-04, ACC-16 | ACC-03 (AC-17), ACC-04 (regra do ESLint) |
| REQ-ACC-07 | ACC-11 | ACC-11 (AC-08), ACC-07 (AC-03) |
| REQ-ACC-08 | ACC-06, ACC-10 | ACC-10 (AC-18, AC-24) |
| REQ-ACC-09 | ACC-04, ACC-05 | ACC-03 e ACC-05 (AC-19) |
| REQ-ACC-10 | ACC-09, ACC-05 | ACC-07 (AC-20), ACC-14 (AC-21) |
| REQ-ACC-11 | ACC-09 | ACC-07 (AC-22) |
| REQ-ACC-12 | ACC-13 | ACC-13 (AC-23) |

## Ordem e dependências

```
ACC-01 (humano)
├─► ACC-16 (ADR-0012) ─────────────────────────┐
├─► ACC-03 (testes do middleware, vermelho) ───┴─► ACC-04 (@metro/shared/auth) ─► ACC-05 (config, compose, CI) ◄── TP-03 (#42)
├─► ACC-02 (OpenAPI)
├─► ACC-06 (migração) ◄── TP-04 (#43) ─► ACC-10 (auditoria, testes primeiro)
└─► ACC-17 (ADR-0013)

ACC-04 + ACC-06            ─► ACC-08 (passwords e createTestAccount)
ACC-02 + ACC-05 + ACC-06   ─► ACC-07 (testes de aceitação, vermelho)
ACC-07 + ACC-08 + ACC-17   ─► ACC-09 (registo, login, /me) ─┬─► ACC-11 (create-staff)
                                                             ├─► ACC-13 (web)
                                                             └─► ACC-12 (AC-11) ◄── TP-08, TP-09
ACC-05 + ACC-11            ─► ACC-14 (NFR-5: repositório e imagens)
ACC-15 (evidência): contínua
```

## Lista

| ID | Tarefa | Requisitos / AC | Área | Depende de | Concluída quando… |
|---|---|---|---|---|---|
| TASK-ACC-01 | **Confirmar decisões (humano).** O dono decide os *findings* da revisão (feito a 10/12: R-01 a R-17 aceites; R-18 e R-19, da revisão humana do PR #49, e R-20 e R-21, da revisão do ADR-0012 no PR #57, aceites). O revisor (João) confirma as FD-01 a FD-12 e as DD-01 a DD-10 em `review.md`. O dono respondeu à OQ-5 (feito a 10/12: `401` confirmado). O Miguel aceita a mudança que a DD-08 pede à spec de `disruptions` (dados comuns e TASK-DIS-06 com `createTestAccount`), registada no `review.md` dessa spec (feito a 10/12: R-20 de `disruptions`, PR #41). | Todos | `.ai/sdd/specs/accounts-access/`, `.ai/sdd/specs/disruptions/review.md` | — | Cada FD/DD tem confirmação humana em `review.md`; a aceitação do Miguel está registada. |
| TASK-ACC-16 | **ADR-0012** (R-03): registo das rotas com recusa por omissão (`createRouter()`, regra do ESLint, DD-03) e formato de erro partilhado (`@metro/shared/problem`, DD-06), com o Prompt ADR de `Documentation/plans/2026-12-05-fluxo-spec-agente.md`. | REQ-ACC-05, 06; DD-03, DD-06 | `Documentation/adr/0012-*.md`, `Documentation/adr/README.md` | ACC-01 | ADR aceite (PR aprovado) e estado atualizado na tabela do README. |
| TASK-ACC-17 | **ADR-0013** (R-07): o registo de contas não usa `Idempotency-Key` (FD-03), exceção ao princípio 7. No mesmo PR, a frase com a referência ao ADR no princípio 7 e nas convenções (*HTTP routes*), como pede o README dos ADR. | REQ-ACC-01; FD-03 | `Documentation/adr/0013-*.md`, `Documentation/adr/README.md`, `.ai/steering/principles.md`, `.ai/steering/conventions.md` | ACC-01 | ADR aceite (PR aprovado), frases no *steering* e estado atualizado na tabela do README. |
| TASK-ACC-02 | **Contrato OpenAPI** (princípio 4): `POST /v1/auth/register`, `POST /v1/auth/login` e `GET /v1/me` no `core-api.yaml` partilhado, com a *tag* `accounts`, os esquemas de `design.md` §4 (`strict`: `additionalProperties: false`), as respostas `400` (incluindo JSON mal formado), `401 invalid-credentials`, `401`/`403` partilhadas (o `401` também para um token sem conta, FD-12), `409 email-already-registered` e `503` com `Retry-After`, e `security: []` no registo e no login. | REQ-ACC-01, 03, 04, 11; FD-04, 05, 06, 08, 11, 12 | `backend/contracts/openapi/core-api.yaml` | ACC-01 | `npx --yes @redocly/cli@2.89.0 lint backend/contracts/openapi/core-api.yaml` passa sem erros (o comando e a versão usados na TASK-TP-02) e o dono revê o diff contra `requirements.md`. |
| TASK-ACC-03 | **Testes do *middleware* primeiro (vermelho).** Script `test` no `@metro/shared`; `src/auth.test.ts` com uma app Express de teste na porta 0, um `test()` por AC (`should … when … (AC-xx)`): AC-12 (oito casos, incluindo as três *claims* inválidas) a AC-17 (três rotas sem marcador: `get`, `route()` e `all`) e os casos de `loadAuthConfig` do AC-19 (em falta, 31 bytes, iguais, mensagem sem o valor). `tA` e `tST` são tokens de `signTestToken` (exceção dos dados comuns, R-01). | AC-12..AC-17, AC-19 (parte) | `backend/shared/src/auth.test.ts`, `backend/shared/package.json` | ACC-01 | `npm test --workspace @metro/shared` corre e os testes falham por **asserção** (o módulo existe só com *stubs* que lançam `not implemented` ou respondem `501`), não por erro de import. Comando e saída em `validation.md`. |
| TASK-ACC-04 | **`@metro/shared/auth` e `@metro/shared/problem`**: `loadAuthConfig`, `configureAuth`, `requireRole`, `optionalAuth`, `publicRoute`, `requireServiceToken`, `signTestToken`, `createRouter` com `denyAll` (todos os métodos de `http.METHODS` e `all`, `route()` e *arrays* de *middleware*; `use` só com *routers*) (DD-03, DD-04, DD-05); `configureProblem` e `sendProblem` com o prefixo público por serviço e `instance` sem *query string* (DD-06); tipo `req.auth`; `exports` e dependências de `design.md` §9; regra `no-restricted-syntax` no `eslint.config.mjs` (incluindo `app.all`, `app.head`, `app.options`, `app.route` e `app.use` com funções); `/health` dos três backends passa a `createRouter()` + `publicRoute()`. | REQ-ACC-05, 06, 09; AC-12..AC-17, AC-19 (parte); FD-09 | `backend/shared/src`, `eslint.config.mjs`, `backend/*/src/app.ts` (só `/health`) | ACC-03, ACC-16 | AC-12 a AC-17 passam; `problem.test.ts` mostra que o `instance` é o prefixo configurado + o caminho, sem *query string* e sem prefixo em `/v1/internal/*`, com `Content-Type: application/problem+json` (ADR-0012); `npm run lint`, `npm run typecheck`, `npm test` e `npm run build` passam na raiz; ficheiros de teste temporários em `backend/core-api/src` com `express.Router()`, `app.use('/x', (req, res) => …)`, `app.route('/x').get(…)` e `app.options(…)`, são apontados pelo ESLint, e um terceiro com `app.use(express.json())` e um gestor de erros de quatro parâmetros não é apontado (R-18) (resultado em `validation.md`, ficheiros apagados a seguir). |
| TASK-ACC-05 | **Configuração do `core-api` e ambientes:** `config.ts` usa `loadAuthConfig(env, {serviceToken: 'required'})`; `index.ts` chama `configureAuth` e `configureProblem({publicPathPrefix: '/api'})` antes de escutar; `compose.yaml`, `scripts/dev.mjs`, `.env.example` e os jobs `source-checks`, `container-smoke` e `verify-published-images` do *pipeline* passam as duas variáveis (design §9). | REQ-ACC-09, 10; AC-19 | `backend/core-api/src`, `compose.yaml`, `scripts/dev.mjs`, `.env.example`, `.github/workflows/pipeline.yml` | ACC-04; TP-03 (#42) | AC-19 passa em `src/index.test.ts`; `docker compose --profile container up -d --no-build --wait` falha sem as variáveis e arranca com elas; `node scripts/smoke.mjs` passa; CI verde no PR. |
| TASK-ACC-06 | **Migração `<timestamp>_accounts_and_audit.sql`** (nome gerado por `node-pg-migrate create`, R-12): tabelas `accounts` e `audit_log` com as restrições, a FK e o *trigger* de `design.md` §3; o `audit_log` sem `updated_at` e sem índice de consulta (R-16). A FK só entra depois da aceitação do Miguel (ACC-01). | REQ-ACC-01, 08; FD-01, FD-10; DD-02, DD-07, DD-08 | `backend/core-api/migrations` | ACC-01; TP-04 (#43) | Numa base vazia, `npm run migrate --workspace backend/core-api -- up` aplica `001_ticketing` e esta. Testes de integração da migração: dois emails iguais → `unique_violation`; email com maiúsculas → `check_violation`; `audit_log` com `actor_id` inexistente → `foreign_key_violation`. |
| TASK-ACC-07 | **Testes de aceitação primeiro (vermelho).** `accounts.acceptance.test.ts` com AC-01 a AC-07, AC-09, AC-10, AC-20 e AC-22 (incluindo o JSON mal formado do AC-03 e do AC-20, o token sem conta do AC-09 e `GET /v1/me` no AC-22); esquema de teste por ficheiro, como na TASK-TP-05. As rotas ainda não existem. Os testes da auditoria são da ACC-10 e `createTestAccount` é da ACC-08 (R-06). | AC-01..AC-07, AC-09, AC-10, AC-20, AC-22 | `backend/core-api/test/integration` | ACC-02, ACC-05, ACC-06 | Testes revistos pelo dono (asserções contra os AC) e executados: falham por asserção (`404` nas rotas), não por erro de ambiente. Os que só passam numa tarefa posterior ficam marcados `todo` com o ID dessa tarefa, para o CI não ficar vermelho (como na TASK-TP-05). Comando e saída em `validation.md`. |
| TASK-ACC-08 | **Passwords e conta de teste:** `password.ts` com `hashPassword`, `verifyPassword` e `DUMMY_HASH` (DD-01), com testes unitários primeiro: formato `scrypt$…`, sal diferente em cada *hash*, verificação certa/errada, valor mal formado → `false`. Depois, `test/support/accounts.ts` com `createTestAccount(pool, {role})` (DD-08), que usa `hashPassword` e assina o token com a função de `@metro/shared/auth`. | REQ-ACC-02, 03; DD-01, DD-08; AC-05 | `backend/core-api/src/modules/accounts`, `backend/core-api/test/support` | ACC-04, ACC-06 | Os testes unitários passam; um teste de integração cria uma conta com `createTestAccount` e o token é aceite por `requireRole`; AC-05 passa depois da ACC-09. |
| TASK-ACC-09 | **Registo, login e `/v1/me`** (routes → service → repository, `zod` `strict`, `createRouter()`): `INSERT … ON CONFLICT (email) DO NOTHING` → `201`/`409`; login com *hash* fictício e `401` igual; token com a função de `signTestToken` (DD-05); `/v1/me` com `requireRole('passenger', 'staff')` e `401` para um `sub` sem conta (FD-12); `isConnectionError` → `503` + `Retry-After: 5`; gestor de erros do corpo JSON (`400` em Problem Details, sem a mensagem nem o `stack` no log, design §7); teste unitário `accounts.service.test.ts` do *hash* fictício (FD-06, R-13); montagem em `app.ts`. | REQ-ACC-01..04, 10, 11; FD-03, FD-06, FD-12; AC-01..AC-07, AC-09, AC-10, AC-20, AC-22 | `backend/core-api/src/modules/accounts`, `app.ts` | ACC-07, ACC-08, ACC-17 | Esses AC passam (sem `todo`); AC-04 passa em 20 execuções seguidas (`--test-name-pattern "AC-04"`), resultado em `validation.md`; o teste unitário do *hash* fictício passa; lint, typecheck, test e build passam. |
| TASK-ACC-10 | **Auditoria, com os testes primeiro:** `audit.integration.test.ts` com AC-18 e AC-24 (o `actor` é inserido diretamente em `accounts`), executado em vermelho contra um *stub*; depois `audit.record(tx, entry) → {id, at}` e o repositório (FD-10, DD-07), com `foreign_key_violation` em `actor_id` → erro `unauthenticated` (FD-12). | REQ-ACC-08; FD-10, FD-12; AC-18, AC-24 | `backend/core-api/src/modules/audit`, `backend/core-api/test/integration` | ACC-06 | Falha inicial por asserção registada em `validation.md`; AC-18 e AC-24 passam. O Miguel confirma que a assinatura e o erro `unauthenticated` servem à TASK-DIS-09 (comentário no PR). |
| TASK-ACC-11 | **Script `create-staff`** (FD-07, DD-09) e o teste AC-08 (processo filho com o ambiente de teste). | REQ-ACC-07; AC-08 | `backend/core-api/src/scripts`, `package.json`, `test/integration` | ACC-09 | AC-08 passa; a saída do script não contém o email nem a password (verificado no próprio teste). |
| TASK-ACC-12 | **FR-18 com a carteira:** AC-11 com tokens do login real contra `GET /v1/me/tickets` e o detalhe. | REQ-ACC-04; AC-11 | `backend/core-api/test/integration/accounts.wallet.acceptance.test.ts` | ACC-09; TP-08, TP-09 | AC-11 passa. Até lá, o teste fica `todo` com a referência à TASK-TP-09. |
| TASK-ACC-13 | **Web:** `AuthProvider`, `apiFetch`, páginas Entrar e Registar, Sair e aviso dos 15 minutos (DD-10); mensagens em português europeu. | REQ-ACC-12; AC-23 | `frontend/src/auth`, `frontend/src/App.tsx` | ACC-09 | `npm run lint`, `typecheck` e `build` passam; a demonstração do AC-23 (registar, entrar, ver o email, sair; e um token de `signTestToken` com `expiresInSeconds = -1`, guardado na sessão, que leva a Entrar) fica descrita passo a passo em `validation.md`. Desbloqueia TASK-TP-14, TASK-DIS-14 e TASK-NOT-12. |
| TASK-ACC-14 | **NFR-5: repositório e imagens** (AC-21): correr os comandos e os padrões de `design.md` §8 sobre o repositório e as três imagens construídas pelo `container-smoke`. | REQ-ACC-10; AC-21 | `validation.md` | ACC-05, ACC-11 | Comandos e saídas registados em `validation.md`, sem segredos encontrados; se aparecer algum, pára e reporta antes de corrigir. |
| TASK-ACC-15 | **Evidência (PL7):** `validation.md` com âmbito, rastreabilidade REQ/AC → tarefa → código → teste → resultado, comandos e resultados reais, uso de IA, decisões humanas e limitações (sem *rate limiting*, sem recuperação de password, FD-05). | Todos | `.ai/sdd/specs/accounts-access/validation.md` | Contínua | Segue o modelo do PL7 e todos os "Pass" correspondem a comandos executados. |

## Tarefas bloqueadas ou condicionadas

- ~~**TASK-ACC-04:** espera pelo ADR-0012 (TASK-ACC-16).~~ ADR-0012 aceite (PR #57); ACC-03 e ACC-04 feitas a 10/12, antes da confirmação do João (ACC-01), por decisão do Bruno (ver `validation.md`). **TASK-ACC-09:** espera pelo ADR-0013 (TASK-ACC-17). TASK-ACC-17 feita a 10/12 (sessão S-20261210-46): ADR-0013 escrito, frase no princípio 7 e nas convenções (*HTTP routes*) e estado "em PR" na tabela do README; fica concluída quando o PR for aprovado.
- ~~**TASK-ACC-05, ACC-06 e seguintes:** dependem da TASK-TP-03 (#42) e da TASK-TP-04 (#43).~~ Os dois estão em `main` desde 10/12 (`f6c14f0`, `ab006cf`): já não bloqueiam.
- ~~**TASK-ACC-06:** a FK de `audit_log.actor_id` só entra depois de o Miguel aceitar a mudança na spec de `disruptions` (TASK-ACC-01, DD-08).~~ Aceite pelo Miguel a 10/12 (R-20 de `disruptions/review.md`): a FK está na migração.
- **TASK-ACC-12:** bloqueada até a carteira existir (TASK-TP-08 e TP-09).
- **TASK-ACC-11 em ambientes reais:** o script e o teste não dependem da OQ-1, e a OQ-1 está fechada (R-19): `STAFF_EMAIL` e `STAFF_PASSWORD` são segredos do *environment* do GitHub; o script corre uma vez depois da migração da ACC na VM de desenvolvimento e, em produção, num passo operacional controlado; os valores não ficam no Compose dos serviços. Executar o script nas VMs e registar a evidência, sem os valores, é coordenado entre ACC e a plataforma (Gonçalo).
- **TASK-ACC-13:** o AC-23 é verificado por demonstração manual, não por teste automático, enquanto o Playwright estiver *Planned*.

## Seguimentos noutras funcionalidades (não são tarefas desta)

- **`ticket-purchase`:** a TASK-TP-06 passa a usar `requireRole('passenger')` de `@metro/shared/auth` em vez de criar `requirePassenger` (contrato §8); `test/support/auth.ts` passa a reexportar `signTestToken` de `@metro/shared/auth`; os erros passam a usar `sendProblem` (DD-06) em vez de `http/problem.ts`; a TASK-TP-13 deixa a parte do `AUTH_JWT_SECRET` à TASK-ACC-05; a FK de `tickets.passenger_id` para `accounts` fica para uma migração de `ticket-purchase`, depois de os testes da TP-05 criarem contas com `createTestAccount`.
- **`disruptions`:** a TASK-DIS-06 cria `ST1`/`ST2` com `createTestAccount` (e não só com `signTestToken`), porque `audit_log.actor_id` tem FK (DD-08); a mudança é aceite pelo Miguel e registada no `review.md` dessa spec antes da TASK-ACC-06. A camada HTTP mapeia o erro `unauthenticated` de `audit.record` para `401` (FD-12). O `at` da auditoria vem da base e não do `Clock` injetado (DD-07).
- **`notifications`:** o `notification-service` chama `loadAuthConfig(env, {serviceToken: 'none'})`, `configureAuth` e `configureProblem({publicPathPrefix: '/api/notifications'})` no arranque, cria as rotas com `createRouter()` e usa `sendProblem` em vez do `http/problem.ts` previsto no seu design (R-04). Fica com a sua parte do REQ-ACC-09 (R-11).
- **`disruptions` (ADR-0012):** a linha da plataforma do `core-api` em `design.md` §2 deixa de prever `http/problem.ts`; os erros usam `sendProblem` e as rotas `createRouter()` (R-21).
- **`network-consultation` (ADR-0012):** usa `sendProblem` em vez do `backend/core-api/src/http/problem.ts` previsto no seu design (PR #46), e cria as rotas com `createRouter()` (R-21).
- **`ticket-validation`:** o `validation-service` chama `loadAuthConfig(env, {serviceToken: 'required'})`, `configureAuth` e `configureProblem` no arranque e cria as rotas com `createRouter()`; usa `sendProblem` em vez do `problem.ts` previsto no seu design (PR #45, R-21); a spec dessa funcionalidade inclui a sua parte do REQ-ACC-09 (R-11).
- **`staff-management`:** o índice `(entity, entity_id, at)` do `audit_log`, para o `GET /v1/audit`, fica na migração dessa funcionalidade (R-16).
