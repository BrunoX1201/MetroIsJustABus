# Validação — Ocupação e utilização (`occupancy-usage`)

**Estado:** parcial. Fase 1, sem dependência de `ticket-validation`: `TASK-OCC-02` (contrato), a parte unitária e de processo de `TASK-OCC-03` e a parte de configuração e função pura de `TASK-OCC-04`. Sessão `S-20261211-B01`, branch `feat/occ-read-foundation` cortado de `origin/main` em `66a5016`. Os endpoints, a parte de `modules/validations`, os testes de integração e de contrato (`AC-01..AC-10`, `AC-12`, `AC-13`) e a web (`AC-14`) **não foram feitos nem executados** nesta fase.

## 1. Âmbito desta fase

| Tarefa | Feito | Ficheiros |
|---|---|---|
| `TASK-OCC-02` | `GET /v1/trips/{id}/occupancy` (tag `occupancy`, `optionalAuth`, `200` por perfil via `TripOccupancy` = `oneOf` de `PublicTripOccupancy`/`StaffTripOccupancy`, `400 InvalidId`, `401`, `404 TripNotFound`, `500`, `503`) e `GET /v1/validations` (tag `validations`, `bearerAuth` `staff`, filtros `ticketId`/`tripId`/`outcome`, `limit` `1..100` omissão `20`, `cursor` `^[A-Za-z0-9_-]+$`, `200` `ValidationPage` com `ValidationRecord` de 10 campos e `reason` fechado de `VAL` `FD-01`, `400 invalid-request`, `401`, `403`, `500`, `503`); descrições de `Forbidden` e `bearerAuth` alargadas ao papel `staff` destas leituras; frase de `auth-token.md` §1 alterada como decidido no PR #51 (`R-05`). | `backend/contracts/openapi/core-api.yaml`, `backend/contracts/auth-token.md` |
| `TASK-OCC-03` (parte unitária) | `AC-11` em `config.test.ts` (3 testes) e em `index.test.ts` (processo filho com `DEFAULT_TRIP_CAPACITY=0`); `computeOccupancyLevel` em `modules/occupancy/occupancy.test.ts` (fronteiras de `AC-03` a 50 e 500, `43/500`, `55/50` de `AC-04` e o limite `2147483647`). | `backend/core-api/src/config.test.ts`, `src/index.test.ts`, `src/modules/occupancy/occupancy.test.ts` |
| `TASK-OCC-04` (configuração + função pura) | `defaultTripCapacity` em `Config`/`loadConfig` (`/^\d+$/`, `1..2147483647`, vazio/espaços → `50`, `ConfigError`), `AppDependencies.defaultTripCapacity` (opcional, omissão `50`, ainda sem consumidor até à rota), passado em `index.ts`; `DEFAULT_TRIP_CAPACITY: ${DEFAULT_TRIP_CAPACITY:-50}` em `compose.yaml`; entrada comentada em `.env.example`; `computeOccupancyLevel` em `occupancy.service.ts`. | `backend/core-api/src/config.ts`, `src/app.ts`, `src/index.ts`, `src/modules/occupancy/occupancy.service.ts`, `compose.yaml`, `.env.example` |

Fica por fazer em `TASK-OCC-02`: os esquemas JSON derivados de `core-api.yaml` para o teste de contrato com `ajv` (`DD-06`, `R-09`). São consumidos pelo teste de contrato (`AC-13`), que pertence à fase 2.

## 2. Atualização justificada de um teste existente (princípio 20, `R-04`)

`config.test.ts`, teste `should return the configuration with defaults when DATABASE_URL is set`: o `deepEqual` passou a incluir `defaultTripCapacity: 50`. Justificação: `REQ-OCC-02`/`FD-01` acrescentam um campo novo a `Config` com omissão `50`; o teste compara o objeto inteiro e sem esta alteração falharia, sem mudança de comportamento dos campos que já verificava (`port`, `host`, `databaseUrl`). A `TASK-OCC-04` prevê esta alteração. **Aprovação humana:** aprovada por Bruno Sampaio a 2026-12-11 (sessão `S-20261211-B01`).

## 3. Comandos e resultados

Ambiente: Windows 11, Node 24, `npm ci` executado no worktree (antes disso os processos filho de `index.test.ts` resolviam `@metro/shared` a partir do `node_modules` do checkout principal, desatualizado, e falhavam com `ERR_PACKAGE_PATH_NOT_EXPORTED`: erro de ambiente, não contado como vermelho). Sem `TEST_DATABASE_URL`.

### 3.1. Contrato

```
npx @redocly/cli@2.89.0 lint backend/contracts/openapi/core-api.yaml
→ "Your API description is valid." · 6 warnings
```

Os 6 avisos são os mesmos do `core-api.yaml` de `origin/main` (mesmo comando sobre `git show origin/main:...`: 6 avisos, todos `operation-4xx-response` em `/metrics`, `/ready`, `/worker-health`, `/v1/ticket-types`, `/v1/lines` e `/v1/stops`). Um 7.º aviso introduzido nesta tarefa (`no-illogical-composition-keywords` em `ValidationRecord.oneOf`) foi corrigido com `required: [outcome, reason]` em cada ramo.

### 3.2. Vermelho (antes de implementar)

Para a falha ser por asserção e não por *import*, `occupancy.service.ts` começou como esboço que só declarava a assinatura e devolvia `undefined`.

```
npx tsx --conditions=development --test backend/core-api/src/config.test.ts backend/core-api/src/index.test.ts backend/core-api/src/modules/occupancy/occupancy.test.ts
→ tests 30 · pass 12 · fail 18 (exit 1)
```

As 17 falhas novas são todas `AssertionError [ERR_ASSERTION]`:

- `config.test.ts`: defaults (`deepEqual` sem `defaultTripCapacity`); omissão `50` (`DEFAULT_TRIP_CAPACITY=undefined`: `undefined !== 50`); leitura `500`/`1`/`2147483647`; `Missing expected exception (ConfigError): DEFAULT_TRIP_CAPACITY=0`;
- `index.test.ts` `AC-11`: `core-api must exit with code 1 instead of starting` (o processo escutou: `"Core API listening"`);
- `occupancy.test.ts`: os 12 testes, `Expected values to be strictly equal` (`undefined` vs nível esperado).

A 18.ª falha é o teste preexistente `AC-39` de `disruptions` (SIGTERM → código `0`), ver §4.

### 3.3. Verde

```
npx tsx --conditions=development --test backend/core-api/src/config.test.ts backend/core-api/src/index.test.ts backend/core-api/src/modules/occupancy/occupancy.test.ts
→ tests 30 · pass 29 · fail 1 (o preexistente AC-39, §4)

npm run lint       → exit 0
npm run typecheck  → exit 0 (todas as workspaces)

npm test --workspace backend/core-api
→ tests 247 · pass 87 · fail 2 · skipped 157 (sem TEST_DATABASE_URL)
```

As 2 falhas da suíte completa são preexistentes e alheias a esta alteração (§4). Os testes novos passaram todos também na suíte completa.

## 4. Limitações e falhas não relacionadas

- `index.test.ts` `AC-39` (`disruptions`, SIGTERM): falha neste Windows antes e depois da alteração. Em Windows, `child.kill('SIGTERM')` termina o processo sem passar pelo *handler*, por isso o código de saída não é `0`. Não verificado em Linux nesta sessão; o CI corre em Linux.
- `index.test.ts` `should exit with a clear message when DATABASE_URL is missing`: falhou na suíte completa por *timeout* de 10 s do processo filho (`null !== 1`) com todos os ficheiros de teste em paralelo; corrido isolado passa (`pass 1`). Sensível à carga da máquina, preexistente.
- Sem PostgreSQL: os 157 testes de integração foram saltados. `AC-01..AC-10`, `AC-12`, `AC-13` não correram (fase 2, dependem de `ticket_validations`/`trip_occupancy` do `ticket-validation` e de `networkService.tripExists`).
- `compose.yaml` não foi executado (`docker compose --profile container`); só foi editado.
- A coerência das respostas reais com o contrato só será verificada pelo teste de contrato `AC-13` (fase 2).

## 5. Uso de IA

Sessão `S-20261211-B01` (Claude Code, Claude Opus 5.5), a pedido do Bruno Sampaio. O agente escreveu o contrato, os testes e a implementação, correu os comandos acima e parou antes do *commit*. Decisões humanas: âmbito da fase 1 e corte às 21h00 (Bruno); aprovação da alteração de `config.test.ts` pendente (§2).
