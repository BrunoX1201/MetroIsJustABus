# Validação — Contas e acesso (`accounts-access`)

**Requisitos do projeto cobertos:** FR-18; NFR-5; FR-22 (base) · **Data:** 2026-12-10 (PL7, em curso)

## Âmbito e rastreabilidade

Este ficheiro vai sendo preenchido tarefa a tarefa. **Tarefas concluídas:** TASK-ACC-16 (ADR-0012, PR #57), TASK-ACC-03 (testes do *middleware*, vermelho) e TASK-ACC-04 (`@metro/shared/auth` e `@metro/shared/problem`). **Por fazer:** ACC-01 (confirmação das FD/DD pelo João), ACC-02, ACC-05 a ACC-15 e ACC-17 (ADR-0013). A parte do AC-19 que arranca o processo do `core-api` é da TASK-ACC-05; aqui só se testa `loadAuthConfig`.

| Requisito / cenário | Tarefa | Localização no código | Identificador do teste | Resultado final |
|---|---|---|---|---|
| REQ-ACC-05 / AC-12 | TASK-ACC-03, ACC-04 | `backend/shared/src/auth.ts` (`requireRole`, `verify`) | `should answer 401 with the contract body when the token is missing or invalid (AC-12)` | Pass |
| REQ-ACC-05 / AC-13 | TASK-ACC-03, ACC-04 | `auth.ts` (`requireRole`) | `should answer 403 for a passenger and pass a staff token when the route requires staff (AC-13)` | Pass |
| REQ-ACC-05 / AC-14 | TASK-ACC-03, ACC-04 | `auth.ts` (`optionalAuth`, `publicRoute`) | `should treat optional and public routes as the contract says when called with and without tokens (AC-14)` | Pass |
| REQ-ACC-05 / AC-15 | TASK-ACC-03, ACC-04 | `auth.ts` (`requireServiceToken`) | `should accept only the service token when the route requires it (AC-15)` | Pass |
| REQ-ACC-05 / AC-16 | TASK-ACC-03, ACC-04 | `auth.ts` (`signTestToken`) | `should accept a signTestToken token when the route requires its role (AC-16)` | Pass |
| REQ-ACC-06 / AC-17 | TASK-ACC-03, ACC-04 | `auth.ts` (`createRouter`, `denyAll`) | `should deny every unmarked route when it is created with createRouter (AC-17)` | Pass |
| REQ-ACC-06 / DD-03 (`use`) | TASK-ACC-04 | `auth.ts` (`createRouter().use`) | `should throw at startup when router.use receives a plain function (DD-03)` | Pass |
| REQ-ACC-06 / DD-03 (ESLint) | TASK-ACC-04 | `eslint.config.mjs` | verificação manual com ficheiros temporários (abaixo) | Pass |
| REQ-ACC-09 / AC-19 (parte `loadAuthConfig`) | TASK-ACC-03, ACC-04 | `auth.ts` (`loadAuthConfig`) | `should reject a missing, short or reused secret without echoing it when loading the config (AC-19)` | Pass |
| REQ-ACC-09 / DD-04 (falha fechada) | TASK-ACC-04 | `auth.ts` (`configured`) | `should answer 500 and not run the handler when a marker is used before configureAuth (DD-04)` (`auth.unconfigured.test.ts`) | Pass |
| ADR-0012 / DD-06 | TASK-ACC-04 | `backend/shared/src/problem.ts` | `should send the public prefix plus the path without the query string as instance (ADR-0012)`, `should not add the public prefix when the path is internal (ADR-0012)`, `should include the trace ID when observability has set it (DD-06)` | Pass |
| REQ-ACC-09 / AC-19 (processo) | TASK-ACC-05 | — | — | Not run (ACC-05) |

## Evidência de execução

Diretório de trabalho: raiz do repositório, Windows 11, Node v24.21.0; sem base de dados (os testes do `@metro/shared` não a usam).

- **Comando inicial (TASK-ACC-03, vermelho):** `npm test --workspace @metro/shared`, com `auth.ts` e `problem.ts` só com *stubs* (marcadores e `sendProblem` respondem `501`, `loadAuthConfig` lança `not implemented`, `createRouter` devolve `express.Router()` sem recusa, `signTestToken` devolve uma *string* fixa).
  Resultado: `tests 12, pass 0, fail 12`; as 12 falhas são `AssertionError [ERR_ASSERTION]` (por exemplo, `actual: 501, expected: 401` no AC-12; `actual: 200, expected: 401` no AC-17; `actual: 'Error', expected: 'AuthConfigError'` no AC-19). Na primeira execução, o teste do `traceId` falhou com `SyntaxError` ao ler o corpo vazio do `501`; acrescentou-se `assert.equal(response.status, 409)` antes de ler o corpo, para falhar por asserção, e voltou-se a correr (resultado acima). Não foi uma alteração para "passar": o teste ficou mais estrito.
- **Comando final (TASK-ACC-04):** `npm test --workspace @metro/shared`
  Resultado: `tests 12, pass 12, fail 0`.
- **Raiz:** `npm run lint`, `npm run typecheck`, `npm run build` e `npm test` terminam com código 0. No `npm test`: `@metro/shared` 12/12; `@metro/core-api` 14 pass, 0 fail, 26 *skipped* (precisam de `TEST_DATABASE_URL`) e 5 `todo`; `validation-service` e `notification-service` 2 pass, 0 fail, 4 `todo` cada. Os testes de `/health` dos três serviços passam com a rota criada por `createRouter()` + `publicRoute()`.
- **Regra do ESLint (R-18, ADR-0012 "Verification"):** `npx eslint backend/core-api/src/zz-lint-bad.ts backend/core-api/src/zz-lint-good.ts`, com dois ficheiros temporários. O primeiro tinha `express.Router()`, `app.use('/x', (request, response) => …)`, `app.route('/x').get(…)` e `app.options('/x', …)`; o segundo, `app.use(express.json())` e um gestor de erros de quatro parâmetros.
  Resultado: 4 erros `no-restricted-syntax`, todos no primeiro ficheiro (linhas 3 a 6); nenhum no segundo. Os dois ficheiros foram apagados a seguir.
- **Contentores (como o job `container-smoke`):** `docker compose --profile container build`, depois `up -d --no-build --wait` e `node scripts/smoke.mjs`, com `FRONTEND_BIND_ADDRESS=127.0.0.2` e `SMOKE_BASE_URL=http://127.0.0.2:8080`, porque a porta `127.0.0.1:8080` estava ocupada por outro processo nesta máquina.
  Resultado: as 4 imagens construídas; os contentores ficam *healthy* (incluindo o `validation-service` e o `notification-service`, que passam a importar `@metro/shared/auth`); `smoke.mjs` termina com código 0 (`/health`, `/api/health`, `/api/notifications/health` e a página).

## Uso de IA e decisões humanas

- Claude Code (desktop) / Claude Opus 5.5, sessão `S-20261210-44`. Instrução representativa: "Começa a implementação das features […] accounts-access ACC-04", seguida de "Sim, avança" ao plano proposto (ACC-03 → ACC-04).
- **Decisão humana:** o Bruno decidiu avançar com a ACC-03 e a ACC-04 antes de o João confirmar as FD-01..12 e DD-01..10 em `review.md` (TASK-ACC-01), por causa do prazo da entrega (11/12). Se o João pedir uma mudança às DD-03..06, esta implementação muda com ela.
- **Escolhas de implementação que a spec não fixava:** `createRouter()` envolve só o `route()` do *router*, porque o `router` 2.x do Express encaminha `get`/`post`/…/`all` por `this.route(path)` (verificado em `node_modules/router/index.js`); o `traceId` lê-se de `res.locals.traceId` (a `observability` ainda não fixou onde o guarda: TASK-OBS-04); um marcador usado antes de `configureAuth` responde `500` com o tipo `internal-error`; `publicRoute()` não precisa de configuração, para o `/health` responder em qualquer caso; o `sub` tem de ser um UUID (qualquer versão).
- Alterações aos artefactos do PL6: nenhuma.

## Limitações e reflexão

O `401` sem conta (FD-12) e o login real ficam para a ACC-09; o AC-16 prova só que `signTestToken` é aceite. A regra do ESLint não apanha funções passadas por nome (`app.use(handler)`) nem aplicações Express com outro nome que não `app` (limites aceites no ADR-0012). A spec e o contrato deram os casos de teste quase prontos (oito casos do AC-12, quatro rotas do AC-17), por isso a fase vermelha saiu completa à primeira; foi preciso julgamento para o sítio do `traceId` e para a falha fechada sem configuração.
