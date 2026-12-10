# Design preliminar — Validação de bilhetes (`ticket-validation`)

**Requisitos do projeto cobertos:** FR-12, FR-13, FR-14; NFR-2, NFR-4 (e transversalmente NFR-3, NFR-5, NFR-6, FR-22, FR-23 e escrita atómica do contador de FR-16) · **Estado:** revisto (PL6; findings R-01..R-12 e revisão PR #45 aplicados) · 2026-12-10
Deriva de `requirements.md` desta pasta (FD-01 a FD-09; OQ-1 proposta fechada pelo dono, a confirmar pelo par), de `.ai/steering/` (rev. 1.1), dos ADRs aceites (`ADR-0001`, `ADR-0003`, `ADR-0004`, `ADR-0010`, `ADR-0012`), de `.ai/sdd/specs/observability/design.md` (`DD-01` e `ADR-0011`) e dos contratos em `backend/contracts/` (`auth-token.md`, `tickets.md`, `network-model.md`). Decisões novas de desenho: **DD-01** a **DD-09**; decisões funcionais **FD-xx** estão em `requirements.md` §5.2.

## 1. Mapeamento requisito → design

| Requisito | Elemento de design (secção) |
|---|---|
| REQ-VAL-01 | §2 `validation-service` (`modules/validations`, `infra/core-client.ts`); §3 `validation_attempts` (`metro_validation`); §4 `POST /v1/validations` → `POST /v1/internal/validations`, geração sempre de novo `X-Trace-Id` na rota pública (`observability` DD-01, R-07) e `503` se `metro_validation` indisponível (R-09); §9 proxy `/api/validation/*` (FD-07, R-01) |
| REQ-VAL-02 | §4 `POST /v1/internal/validations` com `requireServiceToken()`; §9 bloqueio `404` em `/api/v1/internal` (com ou sem `/`) no Nginx (`auth-token.md` §5, R-01) |
| REQ-VAL-03 | §2 `requireRole('staff')` (`@metro/shared/auth`), `validations.schemas.ts` (`zod` *strict*, DD-07); §4 erros `400`, `401` (incl. `SERVICE_TOKEN` na rota pública, R-09), `403` Problem Details |
| REQ-VAL-04 | §2 `core-api` (`modules/validations/validations.service.ts` com relógio injetável `now()` e `consumeForValidation`, DD-09); §5 fluxo de avaliação pela ordem FD-03 |
| REQ-VAL-05 | §3 `ticket_validations` e `trip_occupancy` em `metro_core` (DD-05); §5 transação ACID única no Core (`ADR-0004`); §7 distinção `500` (erro interno de BD) vs `503` (indisponibilidade, R-08, R-09) |
| REQ-VAL-06 | §4 resposta `200 OK` com `validationId`, `outcome`, `reason`, `validatedAt`, `clientTime` normalizados (`toISOString()`) e `ticket` (`null` quando `rejected`, FD-01, R-08) |
| REQ-VAL-07 | §3 `UNIQUE (operation_id)` e `response_body jsonb` (DD-01); §5 replay idempotente com `Idempotency-Replayed: true` e `request_hash` canónico (R-08) |
| REQ-VAL-08 | §3 `request_hash char(64)` (SHA-256 canónico explícito de `{clientTime, staffAccountId, ticketId, tripId, validatorId}`, R-08); §5 conflito `409 idempotency-key-reused` (inclusive outro operador `staff` ou em `validation_attempts` após `404`, R-03) |
| REQ-VAL-09 | §3 `UNIQUE (operation_id)` + índice único parcial `(ticket_id, trip_id) WHERE outcome = 'accepted'`; §6 DD-02 (`pg_advisory_xact_lock(hashtextextended(...))` + `SELECT … FOR UPDATE` em `consumeForValidation`, R-04) |
| REQ-VAL-10 | §2 `infra/core-client.ts` (`fetch` nativo + `AbortSignal.timeout(CORE_TIMEOUT_MS)`, DD-04); §7 política `NFR-2` / `ADR-0001` (1 tentativa, 3 s, sem *retry*, sem *circuit breaker*, `503` + `Retry-After`) |
| REQ-VAL-11 | §3 retenção sem eliminação em `metro_core` e `metro_validation` (não-regressão de `status = 'completed'`, R-03), `staff_account_id` (FD-09); §7 logs estruturados com `traceId`/`operationId` sem tokens nem dados pessoais |
| REQ-VAL-12 | §4 contratos OpenAPI 3.1 (`validation-service.yaml`, `core-api.yaml`, incl. `500` e `X-Trace-Id`) + alinhamento prévio de `auth-token.md`/`conventions.md` (R-01); §8 testes de contrato com `ajv` + formatos manuais e esquemas JSON (DD-07, R-06) |
| REQ-VAL-13 | §2 `frontend` (página "Validador", FD-07, R-11); §8 verificação manual guiada contra stack real (`AC-19`) |

## 2. Componentes e responsabilidades

| Componente | Responsabilidade nesta funcionalidade | Alteração |
|---|---|---|
| `frontend` (React 19 SPA) | Página **Validador** (acessível apenas com sessão `staff`; bloqueada para visitantes/passageiros): consulta linhas e viagens por data (`materialized = true`), gera `Idempotency-Key` + `clientTime` UTC (reiniciando a chave ao alterar campos do formulário), chama `POST /api/validation/v1/validations`, apresenta decisão e permite **"Repetir mesma operação"** com a mesma chave e `clientTime` (inclusive após `503`/erro de rede, R-11). | Novo (página + chamadas em `api.ts`) |
| Nginx (`frontend/nginx.conf`, `frontend/Dockerfile`) e proxy Vite (`frontend/vite.config.ts`) | Encaminha `/api/validation/*` → `validation-service` (retirando `/api/validation`, FD-07) e bloqueia `/api/v1/internal` (com ou sem `/`) com `404` (`auth-token.md` §5, R-01). | Alterado (coordenação com plataforma, OQ-3) |
| `validation-service` (Express 5) | Fronteira pública `POST /v1/validations`: usa `createRouter()` e `requireRole('staff')` (`@metro/shared/auth`), erros via `configureProblem({ publicPathPrefix: '/api/validation' })` + `sendProblem` (`@metro/shared/problem`, `ADR-0012`), valida `Idempotency-Key` e corpo (`zod` *strict*), gera sempre um novo `X-Trace-Id` (`observability` DD-01, R-07), regista tentativa técnica em `metro_validation` (incluindo `core_error` em `500`, sem regressão de `completed`, R-03), faz 1 chamada síncrona ao `core-api` (prazo `CORE_TIMEOUT_MS=3000`, `SERVICE_TOKEN`, `X-Trace-Id`), devolve resposta + `X-Trace-Id` ou `503` + `Retry-After`, e fornece comando *one-shot* de migração (`ADR-0010`, R-02). Sem saldo autoritativo. | Novo (infra + módulo `validations` + `migrate-cli`) |
| `core-api` (Express 5), módulo `validations` | Fronteira interna `POST /v1/internal/validations` (`createRouter()` + `requireServiceToken()`, erros via `@metro/shared/problem`): executa a transação ACID de idempotência, verificação de `trips.id` através do serviço NET com `tx`, anti-passback por viagem, chamada a `ticketsService.consumeForValidation(tx, ticketId, coreNow)`, registo em `ticket_validations`, registo em `audit_log` via `audit.record(tx, ...)` (FD-09) e incremento em `trip_occupancy`. | Novo (módulo `validations` + migração) |
| `core-api`, módulo `network` | Encapsula a leitura de existência de `trips.id` através do serviço NET passando o cliente da transação `tx` (sem commit próprio), preservando a posse da tabela `trips`. | Consumido (alinhado com PR #46) |
| `core-api`, módulo `tickets` | Exporta `ticketsService.consumeForValidation(tx, ticketId, at)` (`backend/contracts/tickets.md` §3, DV-19). | Nenhuma (consumido; implementado em `ticket-purchase` TASK-TP-16) |
| `core-api`, módulo `audit` | Exporta `audit.record(tx, entry)` para gravar em `audit_log` na mesma transação ACID (`accounts-access` DD-07/DD-08). | Nenhuma (consumido; `accounts-access`) |
| `@metro/shared/auth` e `@metro/shared/problem` | `createRouter`, `requireRole('staff')`, `requireServiceToken()`, `signTestToken`, `configureProblem`, `sendProblem` (`backend/contracts/auth-token.md`, `ADR-0012`). | Nenhuma (consumido; implementado em `accounts-access` `TASK-ACC-04`) |
| PostgreSQL `metro_validation` | Tabela técnica `validation_attempts` (`operation_id` único). | Novo esquema |
| PostgreSQL `metro_core` | Tabelas `ticket_validations` e `trip_occupancy` (FK para `trips(id)` de `network-consultation`). | Novas tabelas (migração *expand-only*) |
| `notification-service`, RabbitMQ | Não participam (`DV-09`, `ADR-0008`). | Nenhuma |

Estrutura de ficheiros prevista (segundo `conventions.md`: routes → service → repository; só o repository acede à BD):

```
backend/contracts/openapi/
  validation-service.yaml                 # novo: POST /v1/validations
  core-api.yaml                           # acrescenta: POST /v1/internal/validations

backend/validation-service/
  migrations/
    <timestamp>_validation_attempts.sql
  src/
    app.ts                                # monta /v1 com router de validations + gestor de erros com sendProblem (@metro/shared/problem)
    index.ts                              # lê config, corre migrações se MIGRATE_ON_START=true (dev/CI), configureAuth, configureProblem({ publicPathPrefix: '/api/validation' }), arranca
    migrate-cli.ts                        # comando one-shot dedicado de migração para produção (ADR-0010, R-02)
    config.ts                             # PORT, HOST, DATABASE_URL, CORE_API_URL, CORE_TIMEOUT_MS, AUTH_JWT_SECRET, SERVICE_TOKEN, MIGRATE_ON_START
    infra/
      db.ts                               # Pool pg com timeouts, withTransaction, isConnectionError
      migrate.ts                          # wrapper node-pg-migrate
      core-client.ts                      # fetch nativo + AbortSignal.timeout(CORE_TIMEOUT_MS), 1 tentativa (DD-04)
    modules/validations/
      validations.schemas.ts              # zod strict: Idempotency-Key + body (FD-05, FD-06) + hash canónico (R-08)
      validations.repository.ts           # acesso exclusivo a validation_attempts (não-regressão de completed, core_error, R-03)
      validations.service.ts              # orquestra X-Trace-Id (DD-01 obs), registo técnico + chamada ao Core
      validations.routes.ts               # createRouter(), requireRole('staff'), validação, sendProblem + X-Trace-Id
      validations.test.ts                 # unit: schemas, hash canónico, mapeamento de timeout/erros
  test/integration/
    validation-service.acceptance.test.ts # AC-01, AC-06, AC-07, AC-10, AC-11, AC-14, AC-16, AC-21, AC-22
    validation-service.contract.test.ts   # AC-18 (ajv + formatos manuais contra esquemas JSON de validation-service.yaml, R-06)

backend/core-api/
  migrations/
    <timestamp>_ticket_validations_and_occupancy.sql
  src/
    app.ts                                # acrescenta app.use('/v1', validationsRouter)
    modules/validations/
      validations.schemas.ts              # zod strict: pedido interno + headers + hash canónico (R-08)
      validations.repository.ts           # acesso exclusivo a ticket_validations e trip_occupancy (sem SQL direto em trips ou audit_log)
      validations.service.ts              # transação ACID: idempotência, NET tripExists(tx, tripId), anti-passback, consumeForValidation, ocupação, audit.record(tx, ...)
      validations.routes.ts               # createRouter(), requireServiceToken(), validação, sendProblem + X-Trace-Id
      validations.test.ts                 # unit: hash canónico, relógio injetado, mapeamento de resultados
  test/integration/
    ticket-validation.acceptance.test.ts  # AC-01..07, AC-08a/08b, AC-09, AC-12, AC-13, AC-15 (interno), AC-17, AC-20
    ticket-validation.contract.test.ts    # AC-18 (ajv + formatos manuais contra esquemas JSON de core-api.yaml, R-06)

frontend/src/
  pages/ValidatorPage.tsx                 # página Validador (REQ-VAL-13, AC-19)
  api.ts                                  # submitValidation() -> POST /api/validation/v1/validations

scripts/demo/
  validation-nfr2.mjs                     # script de demo/falha NFR-2 (fora de scripts/e2e/ para não interferir com system_tests; try/finally repõe core-api, R-05)
```

## 3. Entidades e dados

Todas as tabelas seguem `conventions.md` (`id` UUID v7 gerado na aplicação com `uuid` `v7()`, `created_at` e `updated_at` em UTC, sem eliminação física por DV-12, migrações *expand-only* compatíveis com `ADR-0010`).

### 3.1. Base `metro_validation` (dono: `validation-service`)

```sql
CREATE TABLE validation_attempts (
  id uuid PRIMARY KEY,
  operation_id text NOT NULL UNIQUE,         -- Idempotency-Key (FD-05)
  request_hash char(64) NOT NULL,            -- SHA-256 canónico de {clientTime, staffAccountId, ticketId, tripId, validatorId}
  ticket_id uuid NOT NULL,
  trip_id uuid NOT NULL,
  validator_id text NOT NULL,
  staff_account_id uuid NOT NULL,            -- claim sub do JWT staff (DV-20)
  client_time timestamptz NOT NULL,
  attempt_count integer NOT NULL DEFAULT 1 CHECK (attempt_count >= 1),
  status text NOT NULL CHECK (status IN ('pending', 'completed', 'rejected_request', 'core_timeout', 'core_unavailable', 'core_error')),
  last_http_status integer NULL,
  last_validation_id uuid NULL,
  last_outcome text NULL CHECK (last_outcome IS NULL OR last_outcome IN ('accepted', 'rejected')),
  last_reason text NULL,
  last_trace_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);
```

- Não contém chaves estrangeiras para `metro_core` nem saldos de bilhetes (princípio 1, `ADR-0004`).
- **Regra de não-regressão e conflito em `validation_attempts` (DD-03, R-03):**
  - `operation_id` único regista tecnicamente a operação e incrementa `attempt_count` em repetições do cliente.
  - Uma vez atingido `status = 'completed'` (`200`), a linha **nunca regride** de estado: repetições (`200`), conflitos (`409`) ou falhas posteriores (`500` ou `503`) atualizam apenas `attempt_count = attempt_count + 1`, `last_trace_id` e `updated_at`, preservando `status`, `last_http_status`, `last_validation_id`, `last_outcome`, `last_reason`, `request_hash` e os dados originais.
  - Se o Core responder HTTP `500` (erro interno inesperado dentro do prazo de 3 s), `validation_attempts` grava `status = 'core_error'` e `last_http_status = 500` (se ainda não estiver `'completed'`) e devolve `500` Problem Details (`internal-error`) ao cliente sem registo em `ticket_validations`.
  - Mesmo após um `404` não persistido no Core (`status = 'rejected_request'`), `operation_id` mantém-se ligada ao `request_hash` original: se chegar um pedido com a mesma `operation_id` e `request_hash` diferente (ex.: outro `tripId`), o `validation-service` devolve `409 idempotency-key-reused` sem alterar os campos originais nem chamar o Core.

**Regra de canonicalização do `request_hash` (FD-05, R-08 — igual em `validation-service` e `core-api`):**
`SHA-256` (hex minúsculas, 64 carateres) sobre a serialização JSON determinística com chaves ordenadas alfabeticamente (incluindo `staffAccountId` autenticado — de `req.auth.accountId` no `validation-service` e do corpo validado no `core-api`):
`JSON.stringify({ clientTime: new Date(body.clientTime).toISOString(), staffAccountId: staffAccountId.toLowerCase(), ticketId: body.ticketId.toLowerCase(), tripId: body.tripId.toLowerCase(), validatorId: body.validatorId })`.

### 3.2. Base `metro_core` (dono do módulo `validations`: `core-api`)

```sql
CREATE TABLE ticket_validations (
  id uuid PRIMARY KEY,                       -- validationId (UUID v7)
  operation_id text NOT NULL UNIQUE,         -- Idempotency-Key (FD-05, D-08)
  request_hash char(64) NOT NULL,            -- SHA-256 canónico de {clientTime, staffAccountId, ticketId, tripId, validatorId}
  ticket_id uuid NOT NULL,                   -- sem FK rígida para tickets(id), para permitir guardar 'ticket-not-found' (FD-04, DV-12)
  trip_id uuid NOT NULL REFERENCES trips(id) ON DELETE NO ACTION ON UPDATE NO ACTION,
  validator_id text NOT NULL,
  staff_account_id uuid NOT NULL,            -- operador autenticado (FD-09, DV-20)
  client_time timestamptz NOT NULL,          -- apenas registado (DV-02)
  validated_at timestamptz NOT NULL,         -- relógio autoritativo do Core em UTC (DV-02)
  outcome text NOT NULL CHECK (outcome IN ('accepted', 'rejected')),
  reason text NULL CHECK (
    (outcome = 'accepted' AND reason IS NULL)
    OR (outcome = 'rejected' AND reason IN (
      'already-validated-on-trip',
      'ticket-not-found',
      'ticket-exhausted',
      'ticket-expired'
    ))
  ),
  response_body jsonb NOT NULL,              -- resposta original para replay exato (DD-01, FD-05)
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Invariante declarativo de anti-passback (DV-01, DD-02): no máximo 1 validação aceite por bilhete e viagem
CREATE UNIQUE INDEX uq_ticket_validations_accepted_trip
  ON ticket_validations (ticket_id, trip_id)
  WHERE outcome = 'accepted';

-- Índices de consulta para futuro FR-15 (`occupancy-usage`)
CREATE INDEX idx_ticket_validations_ticket_id ON ticket_validations (ticket_id, validated_at DESC, id DESC);
CREATE INDEX idx_ticket_validations_trip_id ON ticket_validations (trip_id, validated_at DESC, id DESC);

CREATE TABLE trip_occupancy (
  id uuid PRIMARY KEY,
  trip_id uuid NOT NULL UNIQUE REFERENCES trips(id) ON DELETE NO ACTION ON UPDATE NO ACTION,
  accepted_validations integer NOT NULL DEFAULT 0 CHECK (accepted_validations >= 0),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);
```

- `trips` é propriedade de `network-consultation` (`network-model.md`); `ticket-validation` referencia `trips(id)` por FK (`NO ACTION`) sem adicionar colunas às tabelas de rede (FD-08), e verifica a existência de `tripId` dentro da transação através do serviço NET passando `tx` (sem SQL direto sobre `trips` em `validations.repository.ts`).
- `tickets` é propriedade de `ticket-purchase` (`tickets.md`); `ticket-validation` nunca escreve nem lê diretamente em `tickets`, chamando apenas `ticketsService.consumeForValidation(tx, ticketId, coreNow)` (DV-19).
- `audit_log` é propriedade de `accounts-access` (`accounts_and_audit.sql`); em validações avaliadas e gravadas em `ticket_validations` (`accepted` ou `rejected`), o módulo `validations` chama `audit.record(tx, { actorId: staffAccountId, action: 'validation.record', entity: 'ticket_validation', entityId: validationId, after: ... })` na mesma transação `tx` (sem repetir em *replays* nem gravar em `404`/`409`/`500`; FK `actor_id -> accounts(id)` exige `createTestAccount` nos testes de integração, `accounts-access` DD-08).
- `trip_occupancy` é criada e atualizada por *upsert* atómico em `ticket-validation` (DD-05) e será lida por `occupancy-usage` (FR-16/FR-17).

## 4. Interfaces e interações

| Interação | Tipo | Contrato | Falhas relevantes |
|---|---|---|---|
| `POST /v1/validations` (web: `POST /api/validation/v1/validations`) | HTTP síncrono (web/cliente → `validation-service`) | `backend/contracts/openapi/validation-service.yaml` | `400` (input/chave inválidos), `401` (sem/inválido JWT ou `SERVICE_TOKEN`), `403` (papel ≠ `staff`), `404` (`trip-not-found`), `409` (`idempotency-key-reused`), `500` (erro interno de BD propagado do Core, R-08), `503` + `Retry-After` (Core indisponível/timeout > 3 s ou BD `metro_validation`/`metro_core` indisponível) |
| `POST /v1/internal/validations` | HTTP síncrono interno (`validation-service` → `core-api`, prazo 3 s, 1 tentativa) | `backend/contracts/openapi/core-api.yaml` | `400` (payload interno inválido), `401` (`SERVICE_TOKEN` inválido/em falta, JWT de utilizador, ou `staffAccountId` inexistente em `accounts` via `FD-12`/`audit.record`), `404` (`trip-not-found`), `409` (`idempotency-key-reused`), `500` (erro interno de BD durante transação, R-08), `503` + `Retry-After` (BD `metro_core` indisponível) |
| `ticketsService.consumeForValidation(tx, ticketId, at)` | Chamada interna de módulo no `core-api` (na mesma transação `tx`) | `backend/contracts/tickets.md` §3 | Devolve `accepted` ou `rejected` (`ticket-not-found`, `ticket-exhausted`, `ticket-expired`); erros de BD propagam-se e provocam `ROLLBACK` |
| Verificação de `trips.id` pelo serviço NET (`tx`) | Chamada interna de módulo no `core-api` (na mesma transação `tx`, sem gerir `COMMIT`) | Interface do serviço NET (`network-consultation` `design.md` §4; assinatura exata a fechar com o David) | `boolean`; `false` → `404 trip-not-found`; erros de BD provocam `ROLLBACK` |
| `audit.record(tx, entry)` | Chamada interna ao módulo `audit` no `core-api` (na mesma transação `tx`) | `accounts-access/design.md` §2/§3 (`DD-07`, `DD-08`) | `foreign_key_violation` em `actor_id` (conta inexistente) reverte transação e falha o pedido |
| `GET /api/v1/lines` e `GET /api/v1/lines/{id}/trips?date=` | HTTP síncrono (web Validador → `core-api`) | Contrato `network-model.md` / OpenAPI de `network-consultation` | `400` (`invalid-date`), `404`, `503`; a página Validador filtra apenas itens com `materialized = true` e obtém `trips.id` diretamente (confirmado no PR #45 que não precisa de endpoint adicional para resolver `scheduleId`/`serviceDate`) |

### Pedido e respostas principais

Pedido público (`POST /api/validation/v1/validations`):
- Cabeçalhos: `Authorization: Bearer <JWT staff>`, `Idempotency-Key: <8..128 [A-Za-z0-9_-]>`.
- Política de `X-Trace-Id` (`observability/design.md` `DD-01`, R-07): na fronteira pública, o `validation-service` **gera sempre um novo `X-Trace-Id`** (32 hex minúsculos não nulos), ignorando qualquer `X-Trace-Id` enviado pelo cliente externo, propaga-o na chamada interna autenticada com `SERVICE_TOKEN` e devolve-o no cabeçalho `X-Trace-Id` da resposta.
- Corpo:
```json
{
  "ticketId": "01a2591c-3d40-7b21-8f3a-6c1e2d4b5a69",
  "tripId": "01900000-0000-7000-8001-202607100100",
  "validatorId": "VAL-01",
  "clientTime": "2026-07-10T08:00:00Z"
}
```

Pedido interno (`POST /v1/internal/validations`):
- Cabeçalhos: `Authorization: Bearer <SERVICE_TOKEN>`, `Idempotency-Key: <mesma chave>`, `X-Trace-Id: <mesmo traceId>`.
- Corpo: os mesmos 4 campos + `"staffAccountId": "<req.auth.accountId>"` (exceção explícita documentada em `backend/contracts/auth-token.md` §§5–6: apenas o `validation-service` valida o JWT do staff e encaminha o identificador nesta rota interna protegida por `SERVICE_TOKEN`).

Resposta `200 OK` (aceite — devolve cabeçalho `X-Trace-Id` e, na repetição, `Idempotency-Replayed: true`; timestamps normalizados com `toISOString()`):
```json
{
  "validationId": "019b1234-5678-7abc-8def-0123456789ab",
  "outcome": "accepted",
  "reason": null,
  "ticketId": "01a2591c-3d40-7b21-8f3a-6c1e2d4b5a69",
  "tripId": "01900000-0000-7000-8001-202607100100",
  "validatorId": "VAL-01",
  "clientTime": "2026-07-10T08:00:00.000Z",
  "validatedAt": "2026-07-10T08:00:01.000Z",
  "ticket": {
    "id": "01a2591c-3d40-7b21-8f3a-6c1e2d4b5a69",
    "status": "active",
    "journeysUsed": 1,
    "activatedAt": "2026-07-10T08:00:01.000Z",
    "expiresAt": "2026-07-11T08:00:01.000Z"
  }
}
```

Resposta `200 OK` (recusada por regra de bilhética/anti-passback, FD-01):
```json
{
  "validationId": "019b1234-9999-7abc-8def-0123456789cd",
  "outcome": "rejected",
  "reason": "already-validated-on-trip",
  "ticketId": "01a2591c-3d40-7b21-8f3a-6c1e2d4b5a69",
  "tripId": "01900000-0000-7000-8001-202607100100",
  "validatorId": "VAL-01",
  "clientTime": "2026-07-10T08:02:00.000Z",
  "validatedAt": "2026-07-10T08:02:01.000Z",
  "ticket": null
}
```

Códigos `reason` estáveis: `"already-validated-on-trip"`, `"ticket-not-found"`, `"ticket-exhausted"`, `"ticket-expired"`. Em todas as respostas `200 OK` recusadas, `"ticket": null` (R-08).
Erros Problem Details (RFC 9457, `application/problem+json`): `400 invalid-request`, `401 unauthenticated` (`WWW-Authenticate: Bearer`), `403 forbidden`, `404 trip-not-found`, `409 idempotency-key-reused`, `500 internal-error` (erro interno de BD sem detalhes internos, `conventions.md`, R-08), `503 service-unavailable` (`Retry-After: 5`).

## 5. Fluxo principal

```mermaid
sequenceDiagram
  participant W as Web / Validador
  participant P as Nginx / Vite Proxy
  participant V as validation-service
  participant VDB as PostgreSQL metro_validation
  participant C as core-api
  participant NET as Modulo NET
  participant CDB as PostgreSQL metro_core

  W->>P: POST /api/validation/v1/validations (Bearer JWT staff, Idempotency-Key K, body)
  P->>V: POST /v1/validations
  V->>V: requireRole('staff') -> staffAccountId; zod strict; gera novo X-Trace-Id (DD-01 obs); requestHash canonico
  V->>VDB: INSERT validation_attempts (operation_id=K, request_hash, status='pending') ON CONFLICT DO UPDATE attempt_count+1, last_trace_id
  alt K ja existia em validation_attempts com request_hash diferente (ex. apos 404 ou completed)
    V-->>W: 409 idempotency-key-reused + X-Trace-Id (sem alterar estado terminal nem chamar Core)
  else request_hash coincide (ou K nova)
    V->>C: POST /v1/internal/validations (Bearer SERVICE_TOKEN, Idempotency-Key K, X-Trace-Id, AbortSignal.timeout(3000ms))
    alt Core sem resposta / timeout 3s / erro de rede ou 503
      V->>VDB: UPDATE validation_attempts SET status='core_timeout'|'core_unavailable', last_http_status=503 WHERE operation_id=K AND status <> 'completed'
      V-->>W: 503 Problem Details + Retry-After + X-Trace-Id (<= 3.5s, 0 aceitacoes locais)
    else Core responde 500 (erro interno inesperado)
      V->>VDB: UPDATE validation_attempts SET status='core_error', last_http_status=500 WHERE operation_id=K AND status <> 'completed'
      V-->>W: 500 Problem Details (sendProblem) + X-Trace-Id
    else Core responde (200 / 401 / 404 / 409)
      C->>C: requireServiceToken(); zod strict; requestHash canonico (incl. staffAccountId)
      C->>CDB: (1) SELECT request_hash, response_body FROM ticket_validations WHERE operation_id=K
      alt K ja existe
        alt mesmo requestHash
          C-->>V: 200 response_body + Idempotency-Replayed: true + X-Trace-Id
        else hash diferente
          C-->>V: 409 idempotency-key-reused + X-Trace-Id
        end
      else K nova
        C->>CDB: (2) BEGIN
        C->>NET: servico NET verifica trips.id usando cliente tx
        alt tripId inexistente
          C->>CDB: ROLLBACK
          C-->>V: 404 trip-not-found + X-Trace-Id
        else tripId existe
          C->>CDB: pg_advisory_xact_lock(hashtextextended(ticket_id::text || ':' || trip_id::text, 0))
          C->>CDB: (3) SELECT 1 FROM ticket_validations WHERE ticket_id=... AND trip_id=... AND outcome='accepted'
          alt ja validado nesta viagem (anti-passback)
            C->>CDB: INSERT ticket_validations (outcome='rejected', reason='already-validated-on-trip', response_body)
            C->>CDB: audit.record(tx, ...)
            C->>CDB: COMMIT
            C-->>V: 200 rejected (already-validated-on-trip, ticket=null) + X-Trace-Id
          else nao validado nesta viagem
            C->>CDB: (4) ticketsService.consumeForValidation(tx, ticketId, coreNow) [SELECT ... FOR UPDATE]
            alt outcome = accepted
              C->>CDB: INSERT ticket_validations (outcome='accepted', response_body)
              C->>CDB: UPSERT trip_occupancy (accepted_validations + 1)
              C->>CDB: audit.record(tx, ...)
              C->>CDB: COMMIT
              C-->>V: 200 accepted (+ ticket) + X-Trace-Id
            else outcome = rejected (not-found / exhausted / expired)
              C->>CDB: INSERT ticket_validations (outcome='rejected', reason, response_body)
              C->>CDB: audit.record(tx, ...) [401 se actor_id inexistente -> ROLLBACK]
              C->>CDB: COMMIT
              C-->>V: 200 rejected (+ reason, ticket=null) + X-Trace-Id
            end
          end
        end
      end
      V->>VDB: UPDATE validation_attempts SET status='completed'|'rejected_request', last_http_status, ... WHERE operation_id=K AND status <> 'completed'
      V-->>W: Propaga codigo (200 / 401 / 404 / 409), corpo, X-Trace-Id e Idempotency-Replayed (se presente)
    end
  end
```

*Nota sobre corrida na mesma `Idempotency-Key` (`AC-09`):* se dois pedidos simultâneos com a mesma chave `K` passarem ambos o passo `(1)` antes do primeiro confirmar, o segundo `INSERT INTO ticket_validations` sofre `unique_violation` em `operation_id`, faz `ROLLBACK` (revertendo também qualquer consumo em `tickets` e `trip_occupancy`) e volta a executar o passo `(1)`, devolvendo `200` com `Idempotency-Replayed: true` (mesmo *hash*) ou `409` (*hash* diferente).

## 6. Decisões, alternativas e questões

| ID | Decisão | Alternativas consideradas | Porquê |
|---|---|---|---|
| DD-01 | Guardar a resposta JSON original em `ticket_validations.response_body` (`jsonb`) para servir repetições idempotentes. | Reconstruir a resposta a partir de `ticket_validations` + `tickets`. | Em passes, `tickets.journeys_used` muda em validações futuras; guardar `response_body` garante devolução exata da decisão original (REQ-VAL-07, FD-05, alinhado com `ticket-purchase` DD-03). |
| DD-02 | Concorrência no Core garantida por 3 mecanismos combinados: (a) `UNIQUE (operation_id)` com *rollback* + releitura para a mesma chave; (b) `pg_advisory_xact_lock(hashtextextended(ticket_id::text || ':' || trip_id::text, 0))` (chave `bigint` válida em PostgreSQL, R-04) + índice único parcial `WHERE outcome = 'accepted'` (com tratamento defensivo de `unique_violation`) para anti-passback concorrente; (c) `SELECT … FOR UPDATE` sobre `tickets` dentro de `consumeForValidation` para concorrência entre viagens distintas no último direito. | Apenas verificação em aplicação; ou apenas `UNIQUE` sem *advisory lock* (chamaria `consumeForValidation` duas vezes num passe antes de colidir no `INSERT`). | Ordem fixa de bloqueios (`advisory(ticketId, tripId)` → `tickets(ticketId)` → `trip_occupancy(tripId)`) impede *deadlocks*, evita consumir `journeys_used` num passe em anti-passback concorrente e mantém os invariantes declarados na BD (`conventions.md`, REQ-VAL-09). |
| DD-03 | `validation_attempts` (`metro_validation`) usa `operation_id` único com *upsert* (`attempt_count + 1` em repetições), **não-regressão de `status = 'completed'`** (repetições, `409`, `500` `core_error` ou `503` nunca sobrescrevem o estado concluído, atualizando só `attempt_count`, `last_trace_id` e `updated_at`), conservação do `request_hash` original mesmo após `404` (reutilização da chave com outro `tripId` devolve `409`, R-03), e encaminha sempre repetições válidas para o `core-api` (sem cache autoritativa local). | Guardar uma linha por pedido HTTP sem unicidade; ou servir replays diretamente de `metro_validation` sem chamar o Core. | Cumpre `plano-equipa.md` (`operation_id` único), preserva integridade histórica (`DV-12`, `REQ-VAL-11`), mantém o Core como única autoridade (ADR-0004) e permite recuperar normalmente após um `503` em que o Core já tinha feito *commit* (AC-11). |
| DD-04 | Chamada `validation-service` → `core-api` com `fetch` nativo do Node 24 e `AbortSignal.timeout(CORE_TIMEOUT_MS)` (`3000` ms por omissão), exatamente 1 tentativa, sem *retry* e sem *circuit breaker*. | Instalar cliente HTTP terceiro (`axios`, `got`) ou usar *circuit breaker*. | Sem dependências fora da lista autorizada (`AGENTS.md`); implementa exatamente `NFR-2` e `ADR-0001`. |
| DD-05 | Tabela própria `trip_occupancy` em `metro_core` (`id`, `trip_id UNIQUE FK -> trips(id)`, `accepted_validations`), atualizada por *upsert* na mesma transação ACID da validação aceite. | Contar `ticket_validations` com `COUNT(*)` a cada leitura; ou alterar a tabela `trips` de `network-consultation`. | Respeita `network-model.md` (sem colunas de capacidade/ocupação na rede), cumpre `DV-04`/`ADR-0004` sem exigir pré-registo de ocupação na materialização de viagens e prepara `occupancy-usage` (FD-08). |
| DD-06 | Testes de integração contra PostgreSQL real: `core-api` usa `TEST_DATABASE_URL`; `validation-service` usa `TEST_VALIDATION_DATABASE_URL` com *fallback* para um *schema* PostgreSQL isolado (`validation_test`) em `TEST_DATABASE_URL` quando corre no CI `source-checks`. | Segundo *service container* PostgreSQL no CI; ou *mocks* de BD. | Mantém isolamento estrito entre serviços (princípio 1) sem duplicar contentores no CI nem recorrer a *mocks* que não testam transações (`tech-stack.md`). |
| DD-07 | Validação de entrada com `zod` em modo `.strict()` nos dois serviços e testes de contrato usando **apenas `ajv` (`devDependency` autorizada)**, sem adicionar `yaml`/`js-yaml` nem `ajv-formats`: os formatos `uuid` e `date-time` são registados manualmente em `ajv` e os testes validam contra esquemas JSON derivados dos ficheiros OpenAPI 3.1 (ou alinhados com a convenção de `ticket-purchase` `TASK-TP-02`, R-06). | Instalar `yaml` e `ajv-formats`; ou só testes HTTP sem validação contra o contrato. | Garante conformidade contínua entre código e contrato (princípio 4, `REQ-VAL-12`, `SYS-TEST-02`) sem violar a lista de dependências permitidas em `AGENTS.md`. |
| DD-08 | Migrações com `node-pg-migrate`, nomes com *timestamp* e estritamente *expand-only* (`ADR-0010`); `MIGRATE_ON_START=true` em dev/CI e `false` em produção *blue-green*, acompanhadas por um **comando *one-shot* dedicado de migração** (`npm run migrate` / `node backend/validation-service/dist/migrate-cli.js`, R-02) invocável por `scripts/deploy-production.sh`. | Migrações sempre no arranque em produção; ou omitir comando *one-shot*. | Cumpre integralmente `ADR-0010` (aceite), `ticket-purchase` DD-04 e `notifications` DD-01. |
| DD-09 | Injeção de `consumeForValidation` e do relógio `now()` na fábrica da app/módulo `validations` do `core-api` (por omissão usa o serviço real de `ticket-purchase` e `() => new Date()`). | Chamada direta a `new Date()` e acoplamento rígido. | Permite testar determinísticamente o relógio autoritativo do Core (`AC-05`, `DV-02`) e a simulação de falha transacional (`AC-17`) mantendo o caminho real em produção e nos testes de integração. |

Questões em aberto (`requirements.md` §9): `OQ-1` (proposta fechada pelo dono, a confirmar pelo par em `TASK-VAL-01` e sincronizar em `disruptions`, R-12); `OQ-2` (`ADR-0007` e `ADR-0009` do Bruno; `network-model.md` PR #20 já integrado em `main` `2a1a82d` faltando o OpenAPI NET; alinhamento `X-Trace-Id` com `observability/design.md` `DD-01` e eventual `ADR-0011`, R-07, R-10); `OQ-3` (atualização de `auth-token.md`/`conventions.md`, proxy, `compose.yaml`, `backend/Dockerfile`, `scripts/dev.mjs`, `scripts/smoke.mjs` e `pipeline.yml` registada em `TASK-VAL-02` e `TASK-VAL-10`, R-01, R-02).

## 7. Falhas, segurança e consistência

| Situação | Comportamento | Requisito / ADR |
|---|---|---|
| `core-api` parado, inacessível ou lento (> `CORE_TIMEOUT_MS`) | `AbortSignal.timeout(3000)` cancela a única tentativa; `validation-service` tenta gravar estado técnico (`core_timeout`/`core_unavailable`, sem regredir `completed`; se este `UPDATE` falhar, regista em log e devolve na mesma `503`, R-09) e devolve `503` Problem Details + `Retry-After: 5` em ≤ 3,5 s, com 0 aceitações locais. Sem *circuit breaker*: assim que o Core volta, o primeiro pedido novo segue imediatamente. | REQ-VAL-10; NFR-2; ADR-0001 |
| Resposta perdida após *commit* no Core | Cliente recebe `503` e repete com a mesma `Idempotency-Key` e mesmo corpo; `validation-service` encaminha para o Core, que devolve `200` com `response_body` original e `Idempotency-Replayed: true`, sem segundo consumo nem segundo incremento de ocupação. | REQ-VAL-07, 10; FR-14; NFR-2, 3 |
| Concorrência no último direito ou anti-passback (chaves distintas) | `pg_advisory_xact_lock(hashtextextended(ticket_id::text \|\| ':' \|\| trip_id::text, 0))` + `SELECT … FOR UPDATE` em `consumeForValidation` + índice único parcial de anti-passback garantem ≤ 1 aceitação e motivo determinístico (`ticket-exhausted` em viagens distintas; `already-validated-on-trip` na mesma viagem, inclusive em passes, R-04). | REQ-VAL-09; NFR-4; ADR-0004 |
| Concorrência com a mesma `Idempotency-Key` | `UNIQUE (operation_id)` arbitra em BD; o pedido concorrente faz `ROLLBACK` e relê a decisão confirmada (replay `200` ou `409`). | REQ-VAL-08, 09; D-08 |
| BD `metro_core` ou `metro_validation` indisponível vs erro interno em transação | Pool `pg` no Core configurado com `connectionTimeoutMillis: 1000` e `statement_timeout: 1500` (reduzidos para falhar mais cedo quando a BD está congestionada, **sem garantia matemática** de caber nos 3 s do NFR-2 porque uma transação executa várias *queries* sequenciais — o corte duro dos 3 s é imposto por `AbortSignal.timeout(CORE_TIMEOUT_MS)` no `validation-service`, devolvendo `503` recuperável por repetição idempotente); erros de ligação/indisponibilidade mapeados para `503` + `Retry-After: 5` (sem chamar o Core se `metro_validation` falhar, `AC-21`, R-09). Falhas internas de BD durante a transação fazem `ROLLBACK` total (incluindo `audit_log`) e devolvem `500` Problem Details genérico via `sendProblem` (`@metro/shared/problem`, sem *stack trace* nem nomes de tabelas); o `validation-service` regista `status = 'core_error'` e `last_http_status = 500` em `validation_attempts` (sem regredir `'completed'`) e propaga `500` (`AC-17`, R-08). | REQ-VAL-01, 05, 10; princípio 10; `conventions.md`; `ADR-0012` |
| Autenticação, autorização e `X-Trace-Id` | Público (`validation-service`): `requireRole('staff')` (`401` sem/inválido/expirado ou com `SERVICE_TOKEN`, `403` papel `passenger`); gera sempre novo `X-Trace-Id` ignorando cabeçalho externo e devolve-o na resposta (`observability` DD-01, R-07). Interno (`core-api`): `requireServiceToken()` com `crypto.timingSafeEqual` (`401` para qualquer JWT de utilizador ou token errado); `/api/v1/internal` (com ou sem `/`) bloqueado no Nginx (`404`, R-01). `staffAccountId` vem só do token (`zod` `.strict()` rejeita campo no corpo público). | REQ-VAL-01, 02, 03; DV-17, DV-20; NFR-5, 6; `auth-token.md` |
| Segredos e dados pessoais | `AUTH_JWT_SECRET`, `SERVICE_TOKEN` (obrigatoriamente distintos e ≥ 32 bytes) e `DATABASE_URL` vêm do ambiente sem valor por omissão; arranque falha se faltarem. Logs em JSON estruturado incluem `service`, `level`, `traceId`, `operationId`, `validationId`, `ticketId`, `outcome`/`reason`, mas **nunca** cabeçalhos `Authorization`, tokens ou dados pessoais (`AC-22`). | REQ-VAL-11; NFR-5, 6; princípio 17 |

## 8. Estratégia de verificação

| Camada | Ficheiros de teste | AC cobertos | Execução |
|---|---|---|---|
| Unitários (`node:test`) | `backend/core-api/src/modules/validations/validations.test.ts` e `backend/validation-service/src/modules/validations/validations.test.ts` | Lógica pura: *hash* canónico (R-08), validação `zod`, mapeamento de erros `500`/`503`/timeouts | `npm test` (sem BD) |
| Integração — `core-api` (PostgreSQL real `metro_core`) | `backend/core-api/test/integration/ticket-validation.acceptance.test.ts` | AC-01 a AC-07, AC-08a, AC-08b, AC-09, AC-12, AC-13, AC-15 (rota interna), AC-17, AC-20 (incluindo 20 execuções de AC-08a/08b/AC-09) | `TEST_DATABASE_URL=... npm test --workspace backend/core-api` |
| Integração — `validation-service` + `core-api` (PostgreSQL real `metro_validation` + `metro_core`, HTTP real em porta 0) | `backend/validation-service/test/integration/validation-service.acceptance.test.ts` | AC-01, AC-06, AC-07, AC-10 (timeout ≤ 3,5 s + recuperação sem reiniciar), AC-11 (resposta perdida pós-*commit*), AC-14 (`401`/`403`/token serviço), AC-16 (`400`), AC-21 (falha `metro_validation`), AC-22 (`X-Trace-Id`, logs, `metro_validation`) | `TEST_DATABASE_URL=... npm test --workspace backend/validation-service` |
| Contrato OpenAPI (`ajv` + formatos manuais sobre esquemas JSON, R-06) | `backend/validation-service/test/integration/validation-service.contract.test.ts` e `backend/core-api/test/integration/ticket-validation.contract.test.ts` | AC-18 (pedidos e respostas reais — incl. `500` — validados contra os esquemas de `validation-service.yaml` e `core-api.yaml`) | `npm test` |
| Sistema / Demo em contentores reais (fora de `scripts/e2e/` para não interferir com `system_tests`, R-05) | `scripts/demo/validation-nfr2.mjs` (com `try/finally` a repor `core-api`) | AC-10 (paragem/arranque `core-api`), AC-15 (Nginx `404` em `/api/v1/internal` e `/api/v1/internal/validations`) | `docker compose --profile container up -d --wait` + `node scripts/demo/validation-nfr2.mjs` |
| Verificação web (manual guiada, R-11) | Página `ValidatorPage.tsx` contra a stack real em contentores (Playwright ainda *Planned* em `tech-stack.md`) | AC-19 (acesso sem sessão/`passenger` bloqueado; seleção `materialized = true`; submissão; atualização da carteira; repetição pós-`200` e pós-`503`; reinício de chave ao alterar formulário; anti-passback) | Procedimento guiado com evidência (pedidos/respostas e capturas) registada em `validation.md` |

## 9. Impacto em configuração, CI e deployment

- **Alinhamento prévio de contratos e steering (R-01, princípio 4):**
  - Atualizar `backend/contracts/auth-token.md` (§7, §9; a exceção de `staffAccountId` em §§5–6 já fica registada no PR #45) e `.ai/steering/conventions.md` (*HTTP routes*) para documentar o prefixo de proxy `/api/validation/v1/...` (análogo a `/api/notifications/...`) antes da implementação (`TASK-VAL-02`), após o que `validation-service` usa `configureProblem({ publicPathPrefix: '/api/validation' })` (`ADR-0012`).
- **Dependências novas (todas autorizadas em `AGENTS.md`, R-06):**
  - `backend/validation-service/package.json`: adicionar `@metro/shared`, `pg`, `node-pg-migrate`, `zod`, `uuid` em `dependencies`, `@types/pg` e `ajv` em `devDependencies`; adicionar script `"migrate": "node dist/migrate-cli.js"` (`ADR-0010`, R-02); atualizar script `test` para `"tsx --conditions=development --test \"src/**/*.test.ts\" \"test/integration/**/*.test.ts\""` (e o mesmo glob `src/**/*.test.ts` em `backend/core-api/package.json`, acrescentando `ajv` em `devDependencies`). Sem `yaml`/`js-yaml` nem `ajv-formats` (DD-07).
- **Variáveis de ambiente:**
  - `validation-service`: `DATABASE_URL` (`metro_validation`), `CORE_API_URL` (ex.: `http://core-api:3001` no Compose; `http://127.0.0.1:3001` em dev), `CORE_TIMEOUT_MS` (omissão `3000`), `AUTH_JWT_SECRET` (obrigatório, sem valor por omissão), `SERVICE_TOKEN` (obrigatório, sem valor por omissão e diferente de `AUTH_JWT_SECRET`), `MIGRATE_ON_START` (`true` em dev/CI; `false` em produção, ADR-0010).
  - `core-api`: acrescentar `SERVICE_TOKEN` (obrigatório, igual ao do `validation-service`).
- **Proxy, Docker, dev e smoke (coordenação com Gonçalo, OQ-3, R-01, R-02):**
  - `frontend/nginx.conf`: acrescentar bloqueio explícito `404` **antes** das localizações gerais de proxy para `/api/validation/metrics` e `/api/validation/ready` (cobrindo todos os métodos HTTP, barra final, variações de maiúsculas e *query string*, conforme `backend/contracts/observability.md` § *Operational endpoints* e `conventions.md`), bem como `location /api/validation/ { proxy_pass http://${VALIDATION_UPSTREAM}/; ... }` e `location ~ ^/api/v1/internal(/|$) { return 404; }` (bloqueia com e sem `/`), acompanhados de teste de Nginx na `TASK-VAL-10`.
  - `frontend/Dockerfile`: acrescentar `VALIDATION_UPSTREAM=validation-service:3002` ao `ENV`.
  - `frontend/vite.config.ts`: acrescentar proxy `'/api/validation'` → `http://127.0.0.1:3002` com `rewrite` retirando `/api/validation`.
  - `compose.yaml`: em `validation-service`, adicionar `depends_on: postgres: service_healthy` (além de `core-api`), `DATABASE_URL`, `CORE_API_URL`, `CORE_TIMEOUT_MS=3000`, `MIGRATE_ON_START=true`, e passar `AUTH_JWT_SECRET` e `SERVICE_TOKEN` do ambiente (validados no arranque do serviço, P-1); em `core-api`, passar `SERVICE_TOKEN`; em `frontend`, adicionar `validation-service: condition: service_healthy` ao `depends_on` (R-01).
  - `scripts/smoke.mjs`: acrescentar `${frontendBaseUrl}/api/validation/health` em `proxyEndpoints` (R-01).
  - `backend/Dockerfile`: garantir cópia segura de `backend/${SERVICE}/migrations` para a imagem de runtime sem falhar o build em serviços ainda sem migrações (ex.: diretório preparado na etapa de build ou `.gitkeep` em cada serviço) e incluir `dist/migrate-cli.js` para execução *one-shot* em produção (`ADR-0010`, R-02).
  - `scripts/dev.mjs`: coordenar carregamento de `.env` local (ex.: `--env-file-if-exists=.env`, tarefa P-1) para que `npm run dev` continue a funcionar sem quebrar por falta de `AUTH_JWT_SECRET`/`SERVICE_TOKEN` (R-02).
- **CI (`.github/workflows/pipeline.yml`):**
  - Em `source-checks`, `TEST_DATABASE_URL` já existe; os testes de `validation-service` usam *schema* isolado se `TEST_VALIDATION_DATABASE_URL` não estiver definida (DD-06).
  - Em `container-smoke` e `verify-published-images`, gerar segredos efémeros distintos `AUTH_JWT_SECRET` e `SERVICE_TOKEN` (mascarados nos logs); em **`deploy_development`** e `deploy_production`, ler `AUTH_JWT_SECRET` e `SERVICE_TOKEN` dos segredos do respetivo *environment* (R-02).
  - O script destrutivo de falha NFR-2 fica em `scripts/demo/validation-nfr2.mjs` (fora de `scripts/e2e/`) para não interferir com `system_tests` (R-05).
  - Em `.env.example`, documentar `SERVICE_TOKEN`, `CORE_API_URL` e `CORE_TIMEOUT_MS`.
