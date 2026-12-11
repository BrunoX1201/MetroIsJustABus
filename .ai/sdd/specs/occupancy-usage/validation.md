# Validação — Ocupação e utilização (`occupancy-usage`)

**Estado:** parcial. Fase 1 (PR #105, sessão `S-20261211-B01`): contrato, parte unitária de `TASK-OCC-03` e configuração/função pura de `TASK-OCC-04`. Fase 2 (sessão `S-20261211-B02`, branch `feat/occ-read-endpoints` de `origin/main` em `00d1343`, §6 a §9): testes de integração `AC-03..AC-10` e parte local de `AC-12`, `GET /v1/trips/{id}/occupancy` (`TASK-OCC-04`) e `GET /v1/validations` + índice de leitura (`TASK-OCC-05`). **Não feitos:** `AC-01`/`AC-02` (precisam da escrita da `VAL-05`, `TASK-OCC-06`), teste de contrato `AC-13` com `ajv`, parte `X-Trace-Id` e de logs de `AC-12`, web (`AC-14`, `TASK-OCC-07`).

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

---

# Fase 2 — leituras (`S-20261211-B02`)

## 6. Desvio à spec aprovado: leituras em `modules/occupancy` (`DD-01`, `R-01`)

A spec põe as leituras de `trip_occupancy` e `ticket_validations` e a rota `GET /v1/validations` em `modules/validations/` (`DD-01`, `R-01`). Esse módulo está a ser escrito pelo João na `TASK-VAL-05`, noutro branch, e ainda não está em `main`. Para não colidir, nesta fase **nada foi criado nem editado em `modules/validations/`**: as leituras (`occupancy.repository.ts`, só leitura, nunca seleciona `request_hash` nem `response_body`), o esquema estrito da *query* e do cursor (`occupancy.schemas.ts`), o serviço e as duas rotas (`occupancy.routes.ts`) ficam em `modules/occupancy/`, montados em `app.ts` com uma linha. A existência da viagem usa o serviço já existente da rede, `createNetworkMaterialization(...).readPersistedPlan(tripId)` (`null` quando não existe), em vez de um `networkService.tripExists` que ainda não existe; nada foi criado em `modules/network/`.

**Aprovação humana:** Bruno Sampaio, 2026-12-11, nesta sessão, antes de escrever código. **Seguimento:** quando a `VAL-05` entrar em `main`, mover `findAcceptedValidations`/`findValidationsPage` para `validations.repository.ts` (o comentário `shortcut:` em `occupancy.repository.ts` assinala-o).

## 7. Âmbito desta fase

| Tarefa | Feito | Ficheiros |
|---|---|---|
| `TASK-OCC-03` (integração) | 10 testes sobre PostgreSQL real, um por AC (`AC-03` a `AC-10`, e `AC-12` em dois: `503` e `500`). As linhas de `ticket_validations`/`trip_occupancy` são inseridas diretamente no *setup* (sem a escrita da VAL); cada viagem é criada como a materialização a deixa (`trips` + `trip_versions` corrente + uma passagem). | `backend/core-api/test/integration/occupancy-usage.acceptance.test.ts` |
| `TASK-OCC-04` (rota) | `GET /v1/trips/{id}/occupancy`: `optionalAuth()`, `400 invalid-id` para não-UUID v7, `404 trip-not-found`, `0/low` sem linha (sem `INSERT`), `{ level }` para visitante/`passenger` e `{ acceptedValidations, capacity, level }` para `staff`; *query params* ignorados. | `src/modules/occupancy/occupancy.{repository,service,routes,schemas}.ts`, `src/app.ts` |
| `TASK-OCC-05` | `GET /v1/validations` (`requireRole('staff')`), `zod` estrito (vazios, repetidos, desconhecidos e `offset` → `400 invalid-request`), `limit` `1..100` omissão `20`, cursor `base64url` com `validated_at` em microssegundos (`to_char ... US`) e vinculado aos filtros; `LIMIT limit + 1`. Migração *expand-only* `idx_ticket_validations_validated_at`. | `src/modules/occupancy/*`, `migrations/1797019242265_ticket-validations-read-index.sql` |

## 8. Comandos e resultados (fase 2)

Ambiente: Windows 11, Node 24, `npm ci` no worktree, PostgreSQL 17 do `compose.yaml` (`docker compose up -d --wait postgres`), `TEST_DATABASE_URL=postgres://metro_core:…@127.0.0.1:55432/metro_core`.

### 8.1. Vermelho

```
npx tsx --test test/integration/occupancy-usage.acceptance.test.ts   (sem rotas)
→ tests 10 · pass 0 · fail 10
```

8 falharam por `AssertionError` (corpo HTML `Cannot GET ...` em vez do esperado). `AC-08` e `AC-10` falharam primeiro por erro dos **dados de teste** (`23505 uq_ticket_validations_accepted_trip`: o mesmo bilhete aceite duas vezes na mesma viagem, o que o anti-passback DV-01 proíbe). Corrigiram-se os dados (registos repetidos passam a `rejected`/`already-validated-on-trip`, sem mudar o AC) e o vermelho destes dois repetiu-se com a linha `app.use(occupancyRouter(...))` comentada: `AC-10` → `AssertionError` (`assert.ok(cursor)`); `AC-08` → primeiro `TypeError` (lia `items` de um corpo HTML), depois de acrescentar `assert.equal(status, 200)` ao *helper* → `AssertionError` (corpo `Cannot GET /v1/validations`).

### 8.2. Verde

```
npx tsx --test test/integration/occupancy-usage.acceptance.test.ts
→ tests 10 · pass 10 · fail 0

npm run lint       → exit 0
npm run typecheck  → exit 0
npm run build      → exit 0

TEST_DATABASE_URL=… npm test --workspace backend/core-api
→ tests 276 · pass 268 · fail 2 · skipped 5
```

As 2 falhas são de `src/index.test.ts` (processo filho), alheias a esta fase (`index.ts` não foi alterado): `AC-39` (SIGTERM, falha também isolado, Windows, como em §4) e `AC-19` *AUTH_JWT_SECRET is missing* (timeout de 10 s com a suíte toda em paralelo; isolado passa: `index.test.ts` → pass 6, fail 1 = só `AC-39`). Os 5 saltados não foram analisados.

Um defeito encontrado pelos testes durante a implementação: `readPersistedPlan` lança erro quando a viagem não tem passagens; os dados de teste passaram a criar uma passagem, como a materialização real faz.

## 9. Limitações da fase 2

- `AC-01`/`AC-02` (contagem através da escrita real da VAL e *replay* idempotente) não correram: dependem da `VAL-05` (`TASK-OCC-06`).
- `AC-13` (contrato com `ajv`) não foi feito: os esquemas JSON derivados de `core-api.yaml` continuam por preparar. A forma das respostas foi verificada só pelos `deepEqual` dos testes de aceitação.
- `AC-12`: só a parte local `503`/`500`. Não verificados: logs sem `Authorization`/JWT/emails e `X-Trace-Id`.
- `AC-04(d)` está coberto para os 6 tokens inválidos (estado `401` e `WWW-Authenticate: Bearer`), mas o corpo não é comparado com `auth-token.md` §4.
- A consulta usa `($n IS NULL OR coluna = $n)`; com muitos registos o planeador pode não escolher o índice certo. Não medido.
- O CI (Linux) não correu nesta sessão.
