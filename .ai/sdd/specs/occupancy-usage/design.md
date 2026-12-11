# Design preliminar — Ocupação e utilização (`occupancy-usage`)

**Requisitos do projeto cobertos:** FR-15, FR-16, FR-17 (transversalmente NFR-1 estrutural, NFR-3, NFR-4, NFR-5, NFR-6 e FR-23) · **Estado:** revisto (PL6; findings `R-01..R-10` aplicados) · 2026-12-11
**Preparação inicial:** Gonçalo Silva (`S-20261210-G03`) · **Fecho PL6:** João Santos (dono) · **Revisor:** Bruno Sampaio.

Deriva de `requirements.md` desta pasta (`FD-01` a `FD-06`, `REQ-OCC-01` a `REQ-OCC-09`), de `.ai/steering/*.md`, dos contratos aceites (`backend/contracts/auth-token.md`, `backend/contracts/network-model.md`, `backend/contracts/observability.md`), dos ADRs aceites (`ADR-0004`, `ADR-0006`, `ADR-0010`, `ADR-0011`, `ADR-0012`) e do código atual de `backend/core-api` e `backend/shared` em `main` (PR #59). Decisões novas de desenho: **DD-01** a **DD-06**; decisões funcionais **FD-xx** estão em `requirements.md` §5.2.

## 1. Mapeamento requisito → design

| Requisito | Elemento de design (secção) |
|---|---|
| REQ-OCC-01 | §2 `modules/occupancy` + leitura de `trip_occupancy` via serviço de `modules/validations` (DD-01); §3 sem duplicação de tabela nem escrita em leitura |
| REQ-OCC-02 | §2 `config.ts` (`DEFAULT_TRIP_CAPACITY` `/^\d+$/` em `1..2147483647`, vazio → `50`, DD-04) + `occupancy.service.ts` (`computeOccupancyLevel` em aritmética inteira exata, sem arredondar nem *clamp*); §9 `compose.yaml` e `.env.example` (`R-04`) |
| REQ-OCC-03 | §2 chamada a `networkService.tripExists(db, tripId)` (`db: Db` de `modules/disruptions/network.ts`, assinatura a alinhar com David em NET `OQ-12`, `R-01`/`R-11`); §4 `200` com `0/50/low` sem linha em `trip_occupancy`, `404 trip-not-found`, `400 invalid-id` (UUID v7, `R-12`); §5 fluxo de ocupação |
| REQ-OCC-04 | §2/§4 `GET /v1/trips/{id}/occupancy` com `createRouter()` + `optionalAuth()` (`@metro/shared/auth`, `ADR-0012`); *query params* inesperados ignorados (`R-07`); filtragem `{ level }` vs `{ acceptedValidations, capacity, level }` no backend |
| REQ-OCC-05 | §2/§4 `GET /v1/validations` em `modules/validations` com `createRouter()` + `requireRole('staff')`; projeção de 10 campos (`reason` no domínio fechado de `VAL` `FD-01`, `R-06`) sem dados pessoais e sem escrita em `audit_log` (`R-05`) |
| REQ-OCC-06 | §3 índice de leitura `idx_ticket_validations_validated_at` (DD-03); §4 validação `zod` estrita (`ticketId`, `tripId`, `outcome`, `limit`, `cursor` `/^[A-Za-z0-9_-]+$/` + vinculação aos filtros ativos, DD-05, `R-02`/`R-06`) e paginação *keyset* com precisão de microssegundos via `to_char(..., 'US')` + `LIMIT (limit + 1)` (DD-02, `R-02`) |
| REQ-OCC-07 | §2/§7 `handleError` / `isConnectionError` → `503` + `Retry-After: 5` e `500` genérico via `sendProblem` (`@metro/shared/problem`, `R-03`); `X-Trace-Id` e logs estruturados (`ADR-0011`, `observability.md`, condicionados a `TASK-OBS-04`, `R-03`) |
| REQ-OCC-08 | §4 `backend/contracts/openapi/core-api.yaml` (incl. `500`, `InvalidId` / `invalid-request`, `reason`, `Forbidden` para `staff`, `R-03`/`R-06`/`R-12`); §8 testes de contrato com `ajv` sobre esquemas JSON derivados revistos (DD-06, `R-09`) |
| REQ-OCC-09 | §2 `frontend/src/api.ts` (via `apiFetch`, `accounts-access` `DD-10`), bloco de ocupação na página de viagem (só `materialized = true`, degradação graciosa em `503`) e página de validações para `staff` com datas em `Europe/Lisbon` (princípio 13) e reposição de lista/`nextCursor` ao mudar filtros (`R-10`) |

## 2. Componentes e responsabilidades

Não se acrescentam novos serviços, filas nem bases de dados: todas as operações de `occupancy-usage` são leituras síncronas no `core-api` sobre `metro_core` e apresentação na SPA React existente. `@metro/shared/auth` (`createRouter`, `optionalAuth`, `requireRole`, `signTestToken`) e `@metro/shared/problem` (`configureProblem`, `sendProblem`) já estão integrados em `main` (PR #59).

| Componente | Responsabilidade nesta funcionalidade | Alteração |
|---|---|---|
| `core-api`, `src/config.ts`, `src/index.ts`, `src/app.ts` | Ler e validar `DEFAULT_TRIP_CAPACITY` (`/^\d+$/` em `1..2147483647`, omissão `50` se ausente ou vazio/espaços, *fail-fast* com `ConfigError`, DD-04, `R-04`); injetar `defaultTripCapacity` em `AppDependencies` e montar `occupancyRouter` (e a rota de leitura de `validationsRouter`). Reutiliza `handleError` (`503` + `Retry-After: 5` e `500` genérico), `configureAuth` e `configureProblem({ publicPathPrefix: '/api' })` já em `main`. | Alterado |
| `core-api`, `modules/occupancy` | Expõe `GET /v1/trips/{id}/occupancy` (`createRouter()`, `optionalAuth()`, `sendProblem`): ignora *query params* inesperados (`R-07`), valida `:id` como UUID v7 (`InvalidId` / `400 invalid-id`, `R-12`), confirma existência de `trips.id` via `networkService.tripExists(pool, tripId)` (`R-01`/`R-11`), obtém `accepted_validations` via `validationsService.getTripAcceptedValidations` (`DD-01`), calcula o nível em aritmética inteira exata e devolve `{ level }` ou `{ acceptedValidations, capacity, level }` consoante `req.auth?.role === 'staff'`. | Novo |
| `core-api`, `modules/validations` *(pendente em código: `ticket-validation`)* | `TASK-OCC-04` acrescenta `findTripOccupancyCount` (`validations.repository.ts`) e `getTripAcceptedValidations` (`validations.service.ts`) (`R-01`); `TASK-OCC-05` acrescenta `GET /v1/validations` (`createRouter()`, `requireRole('staff')`, `sendProblem`), o esquema `zod` estrito de filtros/cursor vinculado aos filtros (`validations.schemas.ts`, `R-02`), `listValidations` (`validations.service.ts`) e `findValidationsPage` *read-only* com cursor de microssegundos (`validations.repository.ts`, DD-01/DD-02). | Alterado (sobre o módulo de `ticket-validation`) |
| `core-api`, `modules/network` *(pendente: `tripExists`)* | Fornece `networkService.tripExists(db, tripId)` aceitando `db: Db` (`Tx \| pg.Pool` de `backend/core-api/src/modules/disruptions/network.ts`, `R-11`; assinatura a alinhar com David em `network-consultation` `OQ-12`, reutilizando a mesma leitura usada por `ticket-validation` com `tx`, `R-01`). | Nenhuma (consumido) |
| `@metro/shared/auth` e `@metro/shared/problem` *(já em `main`, PR #59)* | `createRouter()`, `optionalAuth()`, `requireRole('staff')`, `signTestToken`, `sendProblem`. | Nenhuma (consumido) |
| PostgreSQL `metro_core` | Leitura de `trips`, `trip_occupancy` e `ticket_validations`; acrescenta apenas índice aditivo `idx_ticket_validations_validated_at` (DD-03). | Migração *expand-only* de índice |
| `frontend` (React 19 SPA) | `frontend/src/api.ts` (`getTripOccupancy`, `listValidations` usando `apiFetch` de `accounts-access` `DD-10`); bloco de ocupação no detalhe da viagem (invocado apenas quando `materialized === true`, com degradação graciosa em `503` sem bloquear o horário, princípio 9) com rótulos PT-PT ("Baixa", "Média", "Alta") e contagem/capacidade (incl. `> 100%`) apenas para `staff`; página `ValidationsHistoryPage.tsx` (área `staff`) com datas em `Europe/Lisbon` (princípio 13), filtros (repondo lista/`nextCursor` ao mudar filtros), estados vazio/`400` e paginação por cursor (`R-10`). | Novo / alterado |
| Nginx (`frontend/nginx.conf`), proxy Vite (`frontend/vite.config.ts`), `validation-service`, `notification-service`, RabbitMQ | Não participam. `/api/v1/*` já encaminha para `core-api` retirando `/api`; `POST /v1/validations` usa `/api/validation/*` (`VAL` `FD-07`), sem colisão com `GET /v1/validations`. | Nenhuma |

Estrutura de ficheiros prevista (segundo `conventions.md`: routes → service → repository; só o repository acede à BD):

```
backend/contracts/openapi/
  core-api.yaml                                  # acrescenta GET /v1/trips/{id}/occupancy e GET /v1/validations

backend/core-api/
  migrations/
    <timestamp>_ticket-validations-read-index.sql # índice expand-only (validated_at DESC, id DESC) (DD-03)
  src/
    config.ts                                    # acrescenta defaultTripCapacity (DEFAULT_TRIP_CAPACITY, DD-04, R-04)
    config.test.ts                               # atualiza teste de defaults (princípio 20, R-04) + testes unitários de AC-11
    index.ts                                     # passa defaultTripCapacity a createApp
    index.test.ts                                # acrescenta caso de processo filho para AC-11 (DEFAULT_TRIP_CAPACITY inválido, R-04)
    app.ts                                       # AppDependencies.defaultTripCapacity + monta occupancyRouter
    modules/occupancy/
      occupancy.schemas.ts                       # validador UUID v7 de :id (alinhado com NET, R-12)
      occupancy.service.ts                       # computeOccupancyLevel (aritmética inteira exata) + getTripOccupancy
      occupancy.routes.ts                        # createRouter(), optionalAuth(), sendProblem -> GET /v1/trips/:id/occupancy
      occupancy.test.ts                          # unit: fronteiras exatas (50 e 500: 0, 24/25, 42/43, 249/250, 425/426), > 100%, perfis, schemas
    modules/validations/                         # módulo criado em ticket-validation, estendido em TASK-OCC-04 e TASK-OCC-05 (DD-01, R-01)
      validations.schemas.ts                     # acrescenta listValidationsQuerySchema (zod strict + cursor base64url estrito vinculado aos filtros, R-02)
      validations.repository.ts                  # TASK-OCC-04: findTripOccupancyCount; TASK-OCC-05: findValidationsPage (keyset com to_char US)
      validations.service.ts                     # TASK-OCC-04: getTripAcceptedValidations; TASK-OCC-05: listValidations
      validations.routes.ts                      # TASK-OCC-05: GET /v1/validations com requireRole('staff')
  test/integration/
    occupancy-usage.acceptance.test.ts           # AC-01 a AC-10 e AC-12 sobre PostgreSQL real (createTestDatabase)
    occupancy-usage.contract.test.ts             # AC-13 (ajv contra esquemas JSON derivados de core-api.yaml)

frontend/src/
  api.ts                                         # getTripOccupancy(), listValidations()
  pages/ValidationsHistoryPage.tsx               # consulta de validações para staff (REQ-OCC-09, AC-14)
  (página de detalhe de viagem de NET)           # integra bloco de ocupação quando materialized === true
```

## 3. Entidades e dados

`occupancy-usage` **não cria novas tabelas** nem adiciona colunas às tabelas de `network-consultation` (`trips`, `network-model.md`) ou de `ticket-validation` (`trip_occupancy`, `ticket_validations`, `ticket-validation/design.md` §3.2). Toda a escrita continua exclusivamente na transação ACID de `ticket-validation` (`ADR-0004`, `DV-04`).

Tabelas lidas em `metro_core`:

| Tabela | Dono | Colunas lidas por `occupancy-usage` | Notas |
|---|---|---|---|
| `trips` | `network-consultation` | `id` (verificação de existência via serviço `network`) | Nunca acedida por SQL direto fora de `modules/network`. |
| `trip_occupancy` | `ticket-validation` | `trip_id`, `accepted_validations` | Ausência de linha para `trips.id` existente traduz-se em `0` na leitura, sem `INSERT` (`FD-03`). |
| `ticket_validations` | `ticket-validation` | `id`, `operation_id`, `ticket_id`, `trip_id`, `validator_id`, `staff_account_id`, `outcome`, `reason`, `client_time`, `validated_at` | `request_hash` e `response_body` nunca são selecionados nem expostos (`NFR-5`). |

Índice aditivo (*expand-only*, `ADR-0010`, `DD-03`):

```sql
-- ticket-validation já cria:
--   idx_ticket_validations_ticket_id (ticket_id, validated_at DESC, id DESC)
--   idx_ticket_validations_trip_id   (trip_id, validated_at DESC, id DESC)
-- Esta migração acrescenta apenas o índice para listagens sem filtro por ticketId/tripId:
CREATE INDEX IF NOT EXISTS idx_ticket_validations_validated_at
  ON ticket_validations (validated_at DESC, id DESC);
```

- Nenhuma consulta escreve em `trip_occupancy`, `ticket_validations` ou `audit_log` (`FD-03`, `FD-05`).
- Compatível com *blue-green* (`ADR-0010`): migração estritamente aditiva e idempotente (`IF NOT EXISTS`), segura perante *rollback* de imagem.

## 4. Interfaces e interações

| Interação | Tipo | Contrato | Falhas relevantes |
|---|---|---|---|
| `GET /v1/trips/{id}/occupancy` (web: `GET /api/v1/trips/{id}/occupancy`) | HTTP síncrono (público / autenticado opcional, `createRouter()` + `optionalAuth()`) | `backend/contracts/openapi/core-api.yaml` | `400` (`invalid-id`, UUID não-v7, `R-12`), `401` (esquema não-`Bearer`, token inválido/expirado/`alg: none`/`SERVICE_TOKEN`, + `WWW-Authenticate: Bearer`), `404` (`trip-not-found`), `500` (erro interno genérico), `503` (+ `Retry-After: 5`) |
| `GET /v1/validations` (web: `GET /api/v1/validations`) | HTTP síncrono (autenticado `staff`, `createRouter()` + `requireRole('staff')`) | `backend/contracts/openapi/core-api.yaml` | `400` (`invalid-request`, filtros/`limit`/`cursor` inválidos, vazios, repetidos, cursor com filtros alterados ou *query* desconhecida, incl. `offset`), `401` (sem/inválido token ou `SERVICE_TOKEN`, + `WWW-Authenticate: Bearer`), `403` (`forbidden`, papel `passenger`), `500` (erro interno genérico), `503` (+ `Retry-After: 5`) |
| `networkService.tripExists(db, tripId)` | Chamada interna de módulo no `core-api` (leitura, `db: Db` de `modules/disruptions/network.ts`, `R-11`) | Serviço exportado de `modules/network` (assinatura exata a alinhar com David em `network-consultation` `OQ-12`, `R-01`) | `false` → `DomainError('trip-not-found')` → `404`; erros de ligação → `503` |
| `validationsService.getTripAcceptedValidations(pool, tripId)` | Chamada interna de módulo no `core-api` (leitura, acrescentada em `TASK-OCC-04`, `R-01`) | Serviço exportado de `modules/validations` (DD-01) | Devolve `number` (`0` quando sem linha em `trip_occupancy`); erros de ligação → `503` |

### Pedidos e respostas principais

**1. `GET /v1/trips/{id}/occupancy`** (`optionalAuth()`):

- Visitante sem cabeçalho `Authorization` ou token `passenger` (`200 OK`, chaves exatas `["level"]`):
```json
{
  "level": "low"
}
```

- Token `staff` (`200 OK`, chaves exatas `["acceptedValidations", "capacity", "level"]`, sem campo de rácio e sem *clamp* acima de 100%):
```json
{
  "acceptedValidations": 55,
  "capacity": 50,
  "level": "high"
}
```

- Viagem inexistente em `trips` (`404 Not Found`, `application/problem+json` via `sendProblem`):
```json
{
  "type": "https://metroisjustabus.example/problems/trip-not-found",
  "title": "Trip not found",
  "status": 404,
  "detail": "Trip 01900000-0000-7000-8001-202607109999 was not found.",
  "instance": "/api/v1/trips/01900000-0000-7000-8001-202607109999/occupancy",
  "traceId": "4bf92f3577b34da6a3ce929d0e0e4736"
}
```

**2. `GET /v1/validations?ticketId=...&tripId=...&outcome=...&limit=20&cursor=...`** (`requireRole('staff')`):

- Resposta `200 OK` (sem `total`; `nextCursor` opaco em `base64url` ou `null`; timestamps em ISO 8601 UTC com `Z` via `toISOString()`):
```json
{
  "items": [
    {
      "validationId": "019b1234-5678-7abc-8def-0123456789ab",
      "operationId": "val-op-k01",
      "ticketId": "01a2591c-3d40-7b21-8f3a-6c1e2d4b5a69",
      "tripId": "01900000-0000-7000-8001-202607100100",
      "validatorId": "VAL-01",
      "staffAccountId": "019b1000-0000-7000-8000-000000000001",
      "outcome": "accepted",
      "reason": null,
      "clientTime": "2026-07-10T08:00:00.000Z",
      "validatedAt": "2026-07-10T08:00:01.000Z"
    }
  ],
  "nextCursor": "eyJ2IjoiMjAyNi0wNy0xMFQwODowMDowMS4wMDBaIiwiaSI6IjAxOWIxMjM0LTU2NzgtN2FiYy04ZGVmLTAxMjM0NTY3ODlhYiJ9"
}
```

- Erros Problem Details (`sendProblem` de `@metro/shared/problem`, `ADR-0012`): `400` (`https://metroisjustabus.example/problems/invalid-id` em `/v1/trips/{id}/occupancy`, reutilizando `InvalidId` de `core-api.yaml`, `R-12`; `https://metroisjustabus.example/problems/invalid-request` em `/v1/validations`, `R-06`), `401` (`unauthenticated` + `WWW-Authenticate: Bearer`, produzido por `@metro/shared/auth`), `403` (`forbidden`, produzido por `@metro/shared/auth`; ajustar descrição em `core-api.yaml` para cobrir papel `staff`, `R-06`), `404` (`trip-not-found`, coerente com `TripNotFound` em `core-api.yaml`, `R-06`), `500` (`about:blank`, genérico via `handleError`, `R-03`), `503` (`about:blank` + `Retry-After: 5`, via `handleError`). Em `GET /v1/validations`, `reason` segue o domínio fechado de `ticket-validation` `FD-01` (`null` quando `accepted`; `already-validated-on-trip` \| `ticket-not-found` \| `ticket-exhausted` \| `ticket-expired` quando `rejected`, `R-06`). Todas as respostas levam `X-Trace-Id` quando o *middleware* de observabilidade (`ADR-0011`, `TASK-OBS-04`) estiver integrado (`R-03`).

## 5. Fluxo principal

### 5.1. Consulta de ocupação (`GET /v1/trips/{id}/occupancy`)

```mermaid
sequenceDiagram
  participant W as "Web / Cliente"
  participant R as "core-api occupancy.routes"
  participant Auth as "@metro/shared/auth optionalAuth"
  participant S as "occupancy.service"
  participant NET as "networkService"
  participant VAL as "validationsService"
  participant DB as "PostgreSQL metro_core"

  W->>R: "GET /v1/trips/{id}/occupancy (Authorization opcional)"
  R->>Auth: "optionalAuth()"
  alt "Token presente mas invalido / expirado / SERVICE_TOKEN"
    Auth-->>W: "401 unauthenticated (WWW-Authenticate: Bearer)"
  else "Sem token (req.auth = null) ou JWT valido"
    R->>R: "zod valida :id (UUID)"
    alt "UUID invalido"
      R-->>W: "400 Problem Details"
    else "UUID valido"
      R->>S: "getTripOccupancy(pool, tripId, defaultTripCapacity, req.auth?.role)"
      S->>NET: "tripExists(pool, tripId)"
      NET->>DB: "SELECT 1 FROM trips WHERE id = $1"
      alt "Viagem nao existe"
        S-->>R: "DomainError('trip-not-found')"
        R-->>W: "404 trip-not-found (Problem Details)"
      else "Viagem concreta existe"
        S->>VAL: "getTripAcceptedValidations(pool, tripId)"
        VAL->>DB: "SELECT accepted_validations FROM trip_occupancy WHERE trip_id = $1"
        DB-->>VAL: "accepted_validations ou 0 (se sem linha)"
        S->>S: "computeOccupancyLevel(count, capacity) em aritmetica inteira"
        alt "role === 'staff'"
          R-->>W: "200 { acceptedValidations, capacity, level }"
        else "visitante ou role === 'passenger'"
          R-->>W: "200 { level }"
        end
      end
    end
  end
```

### 5.2. Consulta do histórico de validações (`GET /v1/validations`)

```mermaid
sequenceDiagram
  participant W as "Web (area staff) / Cliente"
  participant R as "core-api validations.routes"
  participant Auth as "@metro/shared/auth requireRole('staff')"
  participant S as "validations.service"
  participant Repo as "validations.repository"
  participant DB as "PostgreSQL metro_core"

  W->>R: "GET /v1/validations?ticketId=&tripId=&outcome=&limit=&cursor="
  R->>Auth: "requireRole('staff')"
  alt "Sem token ou token invalido"
    Auth-->>W: "401 unauthenticated (WWW-Authenticate: Bearer)"
  else "Papel diferente de staff (ex.: passenger)"
    Auth-->>W: "403 forbidden (Problem Details)"
  else "Token staff valido"
    R->>R: "zod strictObject valida filtros, limit (1..100, default 20) e cursor base64url estrito + vinculacao aos filtros"
    alt "Query invalida, cursor com filtros alterados ou parametro desconhecido (ex.: offset)"
      R-->>W: "400 invalid-request (Problem Details)"
    else "Query valida"
      R->>S: "listValidations(pool, filters, page)"
      S->>Repo: "findValidationsPage(pool, filters, limit + 1, after)"
      Repo->>DB: "SELECT 10 colunas + to_char(validated_at AT TIME ZONE 'UTC', '...US\"Z\"') FROM ticket_validations WHERE ... ORDER BY validated_at DESC, id DESC LIMIT limit + 1"
      DB-->>Repo: "rows"
      S->>S: "Se rows.length > limit -> nextCursor = base64url({ v, i, f }); senao null"
      R-->>W: "200 { items, nextCursor }"
    end
  end
```

## 6. Decisões, alternativas e questões

| ID | Decisão | Alternativas consideradas | Porquê |
|---|---|---|---|
| DD-01 | **Fronteira de módulos no `core-api`:** `modules/occupancy` (`schemas`, `service`, `routes`, `test`) implementa `GET /v1/trips/{id}/occupancy` e a regra pura de níveis sem repositório SQL próprio, consumindo `networkService.tripExists(db, tripId)` (`db: Db` de `modules/disruptions/network.ts`, `R-11`; assinatura a alinhar com David em NET `OQ-12`, `R-01`) e `validationsService.getTripAcceptedValidations` (leitura de `trip_occupancy`, acrescentada em `TASK-OCC-04`, `R-01`); `GET /v1/validations` fica no módulo `validations` sobre `validations.repository.ts` (`TASK-OCC-05`, coordenado com `TASK-OCC-04`). | Criar um repositório SQL paralelo em `modules/occupancy` que consulta diretamente `trips`, `trip_occupancy` e `ticket_validations`. | Cumpre `conventions.md` (um módulo não importa o repositório de outro nem acede diretamente às tabelas de outro domínio), reutiliza o tipo `Db` já existente em `main`, mantém `validations.repository.ts` como único dono SQL das duas tabelas e isola a lógica de ocupação/visibilidade em `modules/occupancy`. |
| DD-02 | **Paginação *keyset* com cursor `base64url` de microssegundos vinculado aos filtros (`{ v, i, f }`) e `LIMIT (limit + 1)` (`R-02`):** a consulta SQL projeta `to_char(validated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')` para preservar a precisão de microssegundos no cursor (mantendo `validatedAt` da resposta normalizado em ISO 8601 UTC com `Z`). O cursor opaco serializa `{ v: validatedAtMicrosUtc, i: id, f: { ticketId, tripId, outcome } }` (com chaves de filtro normalizadas ou omitidas) em JSON `base64url`. Na leitura, valida-se primeiro `/^[A-Za-z0-9_-]+$/` antes de `Buffer.from(..., 'base64url')`, valida-se com `z.strictObject` (`v` timestamp UTC com microssegundos, `i` `z.uuid()`, `f` filtros), verifica-se correspondência exata com os filtros ativos do pedido (divergência → `400 invalid-request`, sugestão de Bruno no PR #51), e aplica-se o predicado SQL `(validated_at, id) < ($cursorValidatedAt::timestamptz, $cursorId::uuid)` com `LIMIT (limit + 1)` sem `COUNT(*)`. | Paginação por `OFFSET` (proibida em `conventions.md`); `Date.toISOString()` no cursor (trunca microssegundos e omite registos no mesmo milissegundo); ou `LIMIT (limit)` gerando página final vazia. | Segue o padrão *keyset* de `tickets.schemas.ts`/`tickets.repository.ts` corrigindo a truncagem de microssegundos de `timestamptz`, rejeita cursores corrompidos ou reutilizados com filtros diferentes, garante estabilidade perante inserções concorrentes, desempata deterministicamente por `id DESC` (`AC-08`) e evita páginas finais vazias ou *queries* `COUNT(*)`. |
| DD-03 | **Sem tabelas novas; apenas índice aditivo `idx_ticket_validations_validated_at (validated_at DESC, id DESC)`:** migração *expand-only* (`CREATE INDEX IF NOT EXISTS`) sem duplicar `trip_occupancy` nem `ticket_validations` e sem alterar tabelas NET. | Não criar índice (ordenando toda a tabela em listagens sem `ticketId`/`tripId`); ou duplicar uma tabela de projeção de ocupação. | Reutiliza os índices por `ticket_id` e `trip_id` de `ticket-validation`, acelera o caso sem filtro ou filtrado só por `outcome`, evita uma segunda fonte de verdade (`NFR-4`) e mantém compatibilidade *blue-green* (`ADR-0010`). |
| DD-04 | **`DEFAULT_TRIP_CAPACITY` em `config.ts` + injeção em `AppDependencies` (`R-04`):** `loadConfig()` trata `undefined` ou string vazia/só espaços como `50` (coerente com `readPort`), exige `/^\d+$/` e intervalo `1..2147483647` (lançando `ConfigError` em qualquer outro valor — incl. `"0"`, `"-5"`, `"50.5"`, `"1e2"`, `"2147483648"`) e `createApp({ pool, defaultTripCapacity })` aceita `defaultTripCapacity` opcional (omissão `50`). Em `TASK-OCC-04`, atualiza-se justificadamente o teste de defaults em `config.test.ts` (princípio 20) e adiciona-se `DEFAULT_TRIP_CAPACITY: ${DEFAULT_TRIP_CAPACITY:-50}` a `compose.yaml`. | Ler `process.env.DEFAULT_TRIP_CAPACITY` diretamente no *handler* HTTP; aceitar `Number(...)` sem regex/limite superior. | Permite testar `AC-03` (`50` e `500` em paralelo via nova instância `createApp`) e `AC-11` (*fail-fast* no arranque, incluindo processo filho em `index.test.ts`), evita perda de precisão em `85 * capacity` e garante que `.env` funciona também em contentores Compose. |
| DD-05 | **Validação estrita e erros exclusivamente via `@metro/shared/problem` (`R-02`, `R-06`, `R-12`):** em `GET /v1/trips/{id}/occupancy`, `:id` é validado quanto à sintaxe, versão **7** e variante RFC (reutilizando a validação de `modules/network/network-catalog.routes.ts` ou `z.uuid({ version: 'v7' })`), devolvendo `400` com `type: 'https://metroisjustabus.example/problems/invalid-id'` (`R-12`). Em `GET /v1/validations`, `ticketId` e `tripId` são validados com `z.uuid()` (alinhado com `tickets.schemas.ts`), a *query* usa `z.strictObject` (recusando `offset`, parâmetros desconhecidos, valores vazios e parâmetros repetidos), `limit` usa `/^\d+$/` → inteiro `1..100` (omissão `20`, rejeitando `""`, `"50.5"`, `"1e2"` ou arrays), o cursor é validado com `/^[A-Za-z0-9_-]+$/` antes da descodificação `base64url` + verificação dos filtros ativos, e os erros `400` usam `type: 'https://metroisjustabus.example/problems/invalid-request'`. Falhas de infraestrutura usam `handleError` de `app.ts` (`ADR-0012`). | `z.coerce.number()` direto para `limit`, aceitar UUID v4 em `/v1/trips/{id}/occupancy`, ou `res.status(...).json(...)` ad hoc. | Evita coerções silenciosas do `zod` (`""` → `0`, `"1e2"` → `100`), garante consistência do recurso `/v1/trips/{id}` com `NET` (`R-12`), mantém `z.uuid()` nos filtros de `/validations` e cumpre `ADR-0012`. |
| DD-06 | **Testes de integração com PostgreSQL real (`createTestDatabase`) e de contrato com `ajv` (`R-08`, `R-09`):** reutiliza `backend/core-api/test/support/database.ts`, `createTestAccount` e `signTestToken` já em `main` (com limpeza/*seed* próprio para `trips`, `ticket_validations`, `trip_occupancy`, `audit_log` e `accounts`, pois `createTestDatabase().reset()` só trunca `tickets, ticket_purchases`), e valida respostas reais contra esquemas JSON derivados de `backend/contracts/openapi/core-api.yaml` e revistos por um humano contra o OpenAPI em `TASK-OCC-02`/`TASK-OCC-03`, usando apenas `ajv` (`devDependency` autorizada, formatos `uuid` e `date-time` manuais, sem `yaml` nem `ajv-formats`). | *Mocks* de base de dados ou adicionar dependências não autorizadas (`yaml`, `ajv-formats`). | Alinhado com `ticket-validation` `DD-07`, `tech-stack.md` e a lista de dependências permitidas em `AGENTS.md`, mitigando deriva através de revisão humana explícita em `TASK-OCC-02`/`TASK-OCC-03`. |

Questões em aberto (`requirements.md` §9): `OQ-1` a `OQ-5` fechadas (`PR #51` + `TASK-OCC-01`); `OQ-6` (integração em `main` de `ticket-validation`, assinatura `networkService.tripExists(db, tripId)` e página de detalhe de viagem de `network-consultation`, `R-01`/`R-03`/`R-08`/`R-11`).

## 7. Falhas, segurança e consistência

| Situação | Comportamento | Requisito / ADR |
|---|---|---|
| Base de dados `metro_core` indisponível | `isConnectionError(error)` intercetado por `handleError` em `app.ts` devolve `503` Problem Details + cabeçalho `Retry-After: 5` (já implementado em `main`), sem efeitos parciais. | REQ-OCC-07; `ADR-0012` |
| Erro interno inesperado de BD | `handleError` em `app.ts` devolve `500` Problem Details genérico sem *stack trace*, SQL nem nomes de tabelas e regista apenas o código/tipo do erro. | `conventions.md`; `ADR-0012` |
| Consistência de leitura com `ticket-validation` | Ambas as consultas leem diretamente `trip_occupancy` e `ticket_validations` em `metro_core` (nível `READ COMMITTED` do PostgreSQL): apenas transações confirmadas de `ticket-validation` ficam visíveis; leituras nunca escrevem nem criam linhas em `trip_occupancy` ou `audit_log`. | REQ-OCC-01, 03, 05; `NFR-4`; `ADR-0004` |
| Autorização e visibilidade por perfil | Rotas registadas apenas com `createRouter()` (`ADR-0012`, regra ESLint). `GET /v1/trips/{id}/occupancy` usa `optionalAuth()`: visitante/`passenger` recebe só `{ level }`; token inválido/expirado/`SERVICE_TOKEN` → `401` (`WWW-Authenticate: Bearer`); `staff` recebe só `{ acceptedValidations, capacity, level }`. `GET /v1/validations` usa `requireRole('staff')`: `passenger` → `403`, sem/inválido token → `401`. | REQ-OCC-04, 05; `NFR-5`; `auth-token.md`; `ADR-0012` |
| Dados pessoais, segredos e `X-Trace-Id` | `GET /v1/validations` projeta apenas os 10 campos definidos em `FD-05` (nunca email, nome, password, `request_hash` ou `response_body`). Nenhum segredo novo é introduzido (`DEFAULT_TRIP_CAPACITY` é parâmetro operacional não sensível). `sendProblem` inclui `traceId` a partir de `response.locals.traceId` quando o *middleware* de `observability` (`ADR-0011`, `TASK-OBS-04`) está montado; logs nunca incluem `Authorization`, tokens nem emails. | REQ-OCC-05, 07; `NFR-5`, `NFR-6`; `ADR-0011`; princípio 17 |
| Configuração inválida no arranque | `DEFAULT_TRIP_CAPACITY` fora de `/^\d+$/` ou fora de `1..2147483647` (vazio/espaços assume `50`) lança `ConfigError` em `loadConfig()`, fazendo `index.ts` terminar com código `1` antes de abrir a porta HTTP (verificado também por processo filho em `index.test.ts`, `R-04`). | REQ-OCC-02; `AC-11` |
| Independência de falhas (`NFR-1`) | Nenhuma leitura depende de `notification-service`, `validation-service` ou RabbitMQ; paragens nesses componentes não afetam `GET /v1/trips/{id}/occupancy` nem `GET /v1/validations`. | `NFR-1`; `ADR-0008` |

## 8. Estratégia de verificação

| Camada | Ficheiro de teste | AC cobertos | Execução |
|---|---|---|---|
| Unitários e processo (`node:test`) | `backend/core-api/src/config.test.ts`, `backend/core-api/src/index.test.ts` e `backend/core-api/src/modules/occupancy/occupancy.test.ts` | `AC-11` (`DEFAULT_TRIP_CAPACITY` inválido, vazio/omissão `50`, limite `2147483647` e processo filho `index.ts` saindo com código `1`, `R-04`); regra pura `computeOccupancyLevel` nas fronteiras de `50` e `500` (`0`, `49,8%`/`50,0%`/`85,0%`/`85,2%`), `> 100%` (`55/50`), validação de *schemas* `zod` (incl. cursor `base64url` estrito e filtros vinculados, `R-02`/`R-07`) | `npm test --workspace backend/core-api` (sem BD) |
| Integração — `core-api` (PostgreSQL real `metro_core`, `createTestDatabase` + limpeza/*seed* próprio para tabelas de rede/validações, `R-08`) | `backend/core-api/test/integration/occupancy-usage.acceptance.test.ts` | `AC-01` e `AC-02` (integrado com `ticket-validation`: aceitação, *retry* e recusa), `AC-03` (fronteiras `50` e `500`: `0`, `249`/`250`, `425`/`426` + nova instância `createApp`, `R-07`), `AC-04` (`55/50`, visitante/`?role=staff`, `Basic`/tokens inválidos `401`, `R-07`), `AC-05` (viagem sem linha em `trip_occupancy`), `AC-06` (`404 trip-not-found` incl. UUID v4, `400 invalid-request`, `R-06`), `AC-07` (filtros, ordenação, `reason` fechado, sem dados pessoais, `audit_log` intacto), `AC-08` (cursor com microssegundos, desempate `id DESC`, estabilidade com inserção, múltiplo exato de `limit`, paginação com filtro ativo, omissão `20`, `R-02`/`R-07`), `AC-09` (`401`/`403`), `AC-10` (`400 invalid-request`: parâmetros inválidos/vazios/`1e2`/`10.5`/repetidos/cursor corrompido/cursor com filtros alterados/desconhecidos, `R-02`/`R-07`), `AC-12` (local: `503` + `Retry-After`, `500` genérico, logs sem tokens/emails; condicionado a `TASK-OBS-04`: `X-Trace-Id`/`traceId`, `R-03`) | `TEST_DATABASE_URL=... npm test --workspace backend/core-api` |
| Contrato OpenAPI (`ajv`, formatos `uuid`/`date-time` manuais, esquemas JSON derivados revistos contra `core-api.yaml`, `R-09`) | `backend/core-api/test/integration/occupancy-usage.contract.test.ts` | `AC-13` (respostas reais `200`/`400`/`401`/`403`/`404`/`500`/`503` dos dois endpoints contra os esquemas de `core-api.yaml`; cabeçalho `X-Trace-Id` verificado quando `TASK-OBS-04` estiver em `main`, `R-03`) | `TEST_DATABASE_URL=... npm test --workspace backend/core-api` |
| Web (verificação manual guiada, `R-10`) | `frontend/src/` contra a stack real em contentores (Playwright continua *Planned* e não há *runner* de componentes no `frontend`) | `AC-14` (previsão `materialized = false` sem chamada a `/occupancy`; visitante/`passenger` vê só níveis PT-PT "Baixa"/"Média"/"Alta"; `staff` vê contagem/capacidade/nível incl. `> 100%`; degradação graciosa em `503`; consulta de validações com datas em `Europe/Lisbon`, filtros com reposição de lista/`nextCursor`, vazio/`400` e paginação) | Procedimento guiado com pedidos/respostas e capturas registados em `validation.md` |

## 9. Impacto em configuração, CI e deployment

- **Variável de ambiente nova (opcional):** `DEFAULT_TRIP_CAPACITY` no `core-api` (inteiro decimal estrito `1..2147483647`, omissão `50` se ausente ou vazia/espaços). Documentar em `.env.example` e encaminhar em `compose.yaml` (`DEFAULT_TRIP_CAPACITY: ${DEFAULT_TRIP_CAPACITY:-50}` no serviço `core-api`) para que `.env` funcione também em contentores (`R-04`); não requer *secrets* do CI nem de produção.
- **Dependências:** acrescentar `ajv` em `devDependencies` de `backend/core-api/package.json` (já autorizada em `AGENTS.md`, se ainda não adicionada por `ticket-validation` ou `ticket-purchase`). Nenhuma outra dependência nova (`zod`, `pg`, `node-pg-migrate`, `uuid` e `@metro/shared` já existem em `backend/core-api/package.json`).
- **Migrações (`ADR-0010`):** uma única migração *expand-only* para `idx_ticket_validations_validated_at`, executada no passo padrão de migração do `core-api` (`npm run migrate --workspace backend/core-api`).
- **Proxy e CI:** sem alterações necessárias a `frontend/nginx.conf`, `frontend/vite.config.ts`, `backend/Dockerfile` ou `.github/workflows/pipeline.yml` (o *job* `source-checks` já corre `TEST_DATABASE_URL` com PostgreSQL 17 e `/api/v1/*` já aponta para `core-api`). Em `TASK-OCC-04`, atualiza-se justificadamente o teste de defaults existente em `backend/core-api/src/config.test.ts` (princípio 20, `R-04`).
