# Design preliminar — Perturbações da operação (`disruptions`)

**Requisitos do projeto cobertos:** FR-4, FR-6, FR-7, FR-8 · **Estado:** preliminar (PL6) · 2026-12-07
Deriva de `requirements.md` desta pasta, de `.ai/steering/` e dos contratos em `backend/contracts/` (evento de perturbação, PR #18). Decisões novas de desenho: **DD-xx**; as decisões funcionais **FD-xx** estão em `requirements.md` §5.2.

**Contratos de que depende e que ainda não existem:** `auth-token.md` (Bruno), `network-model.md` (David). Onde este design precisa deles, usa os nomes do plano da equipa e marca a dependência. Se esses contratos escolherem outros nomes, muda este design, não o contrato deles.

## 1. Mapeamento requisito → design

| Requisito | Elemento de design |
|---|---|
| REQ-DIS-01 | §4 `POST /v1/disruptions`; §3 `disruptions` + tabelas de alvos; §5.1 |
| REQ-DIS-02 | §4 erros `400`/`422`; §3 `CHECK`; DD-01; validação com `zod` + regras de rede (§2, `networkService`) |
| REQ-DIS-03 | §4 `PATCH /v1/disruptions/{id}`; DD-03 (versão otimista) |
| REQ-DIS-04 | §4 `POST /v1/disruptions/{id}/end`; §3 `ended_at` |
| REQ-DIS-05 | DD-04 (estado calculado com relógio injetado) |
| REQ-DIS-06 | §3 `disruption_operations`; DD-02 |
| REQ-DIS-07 | §2 `requireRole('staff')` / `public()` (contrato `auth-token.md`) |
| REQ-DIS-08 | §5.1 transação única: perturbação + `audit.record` + `outbox.add`; DD-10 (teste de falha) |
| REQ-DIS-09 | §5.2 expansão dos alvos (DD-06); contrato `backend/contracts/events/` |
| REQ-DIS-10 | §3 `outbox_events`; §5.3 *relay*; DD-07, DD-08 |
| REQ-DIS-11 | §5.4 vista efetiva; DD-05; função `effectiveFor` chamada por `network-consultation` |
| REQ-DIS-12 | §4 `GET /v1/disruptions`, `GET /v1/disruptions/{id}` |
| REQ-DIS-13 | DD-11 (histórico pelo `audit_log`) |
| REQ-DIS-14 | §2 `frontend`, página "Perturbações" (pessoal) |
| REQ-DIS-15 | §2 `frontend`, página da viagem (de `network-consultation`) mostra o bloco `effective` |

Cada elemento serve um REQ ou uma DD; não há componentes novos fora do Core, da biblioteca partilhada de eventos e das páginas web.

## 2. Componentes e responsabilidades

| Componente | Responsabilidade nesta funcionalidade | Alteração |
|---|---|---|
| `core-api`, módulo `disruptions` | Registo, alteração, fim e consultas; idempotência; versão; estado calculado; vista efetiva; expansão dos alvos para o evento. | Novo |
| `core-api`, módulo `outbox` | `outbox.add(tx, event)` e o *relay* que publica no RabbitMQ (DD-07). Outras funcionalidades do Core podem reutilizá-lo. | Novo |
| `@metro/shared/events` | Tipos do envelope, `createEvent()`, ligação AMQP, `publish()` com *publisher confirms* e `consume()` com *ack* manual e *dead-letter* (o `consume` é usado por `notifications`). | Novo (P-F1 cria o workspace, PR #17) |
| `core-api`, módulo `network` (David) | Exporta funções de leitura da rede de que este módulo precisa (§4.3). Chama `disruptionsService.effectiveFor()` no endpoint da viagem. | Alterado por `network-consultation` (combinar, OQ-3) |
| `core-api`, plataforma (David) | `config.ts`, pool `pg`, `withTransaction`, `node-pg-migrate`, `http/problem.ts`. | Usada, não criada aqui |
| `@metro/shared/auth` e `audit` (Bruno) | `requireRole('staff')`, `public()`, `signTestToken`; `audit.record(tx, …)` e tabela `audit_log` (DV-10). | Usados, não criados aqui |
| PostgreSQL `metro_core` | Tabelas de §3. | Novas tabelas |
| RabbitMQ | *Exchange* `metro.events` (*topic*). | Passa a ser usado |
| `frontend` | Página "Perturbações" do pessoal (REQ-DIS-14); bloco da alteração na página da viagem (REQ-DIS-15). | Novo / alterado |
| `validation-service`, `notification-service` | Não participam nesta funcionalidade (o consumidor é de `notifications`). | Nenhuma |

Estrutura prevista (convenções: routes → service → repository; só o repository acede à BD; um módulo não importa o *repository* de outro):

```
backend/shared/src/events/
  envelope.ts            # tipos EventEnvelope<T>, createEvent() (uuid v7, occurredAt UTC)
  amqp.ts                # connect(url), assertTopology(): exchange metro.events
  publish.ts             # publish(confirmChannel, event) → espera confirmação do broker
  consume.ts             # consume(queue, handler): ack manual, nack sem requeue → dead-letter (usado por notifications)
backend/core-api/src/modules/disruptions/
  disruptions.routes.ts
  disruptions.service.ts       # regras FD-01..FD-08, idempotência, versão, estado, effectiveFor()
  disruptions.repository.ts
  disruptions.schemas.ts       # zod (strict): corpos, cabeçalhos, query
  effective-view.ts            # função pura: precedência DV-03 / FD-03
  affected.ts                  # expansão dos alvos (DD-06), usa networkService
  disruption-events.ts         # constrói os 3 eventos (tipos do contrato)
  effective-view.test.ts       # unitários da função pura
backend/core-api/src/modules/outbox/
  outbox.repository.ts         # add(tx, event); claimBatch(); markPublished()
  outbox.relay.ts              # ciclo de publicação (DD-07)
backend/core-api/migrations/
  <timestamp>_disruptions.sql  # tabelas de §3 (nome com timestamp, plano da equipa)
  <timestamp>_outbox.sql
backend/core-api/test/integration/
  disruptions.acceptance.test.ts   # AC-01..AC-12, AC-20, AC-21, AC-24
  disruptions.effective.test.ts    # AC-13..AC-19 (pela função exportada e, depois, pelo endpoint da viagem)
  outbox.relay.test.ts             # AC-22, AC-23
  disruption-events.contract.test.ts # eventos gerados validam contra backend/contracts/events (ajv)
backend/contracts/openapi/core-api.yaml  # paths de §4 (contract-first)
```

## 3. Entidades e dados (`metro_core`)

```sql
-- disruptions: uma linha por perturbação; nunca apagada (DV-12)
id uuid PK,                                   -- UUID v7
type text NOT NULL CHECK (type IN ('delay','cancellation','diversion','closure')),
starts_at timestamptz NOT NULL,
ends_at timestamptz NULL,
ended_at timestamptz NULL,                    -- só pelo "Terminar" (FD-06)
delay_minutes integer NULL CHECK (delay_minutes IS NULL OR delay_minutes >= 1),
description text NULL CHECK (description IS NULL OR char_length(description) BETWEEN 1 AND 500),
version integer NOT NULL CHECK (version >= 1),
created_by uuid NOT NULL, updated_by uuid NOT NULL,
created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL,
CHECK (ends_at IS NULL OR ends_at > starts_at),
CHECK ((type = 'delay') = (delay_minutes IS NOT NULL))
INDEX (starts_at), INDEX (ended_at)

-- alvos e paragens não servidas (DD-01): substituídos numa alteração
disruption_lines        (disruption_id uuid FK → disruptions, line_id uuid FK → lines, PK (disruption_id, line_id))
disruption_stops        (disruption_id uuid FK → disruptions, stop_id uuid FK → stops, PK (disruption_id, stop_id))
disruption_trips        (disruption_id uuid FK → disruptions, trip_id uuid FK → trips, PK (disruption_id, trip_id))
disruption_not_served_stops (disruption_id uuid FK → disruptions, stop_id uuid FK → stops, PK (disruption_id, stop_id))
INDEX em line_id, stop_id e trip_id (procura da vista efetiva)

-- disruption_operations: idempotência por operação (DD-02); nunca apagada
id uuid PK, actor_id uuid NOT NULL, idempotency_key text NOT NULL,
operation text NOT NULL CHECK (operation IN ('register','update','end')),
disruption_id uuid NOT NULL FK → disruptions,
request_hash char(64) NOT NULL,
response_status integer NOT NULL, response_body jsonb NOT NULL,
created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL,
UNIQUE (actor_id, idempotency_key)

-- outbox_events (DD-07); partilhada por qualquer produtor do Core
id uuid PK,                                   -- = eventId
event_type text NOT NULL,
envelope jsonb NOT NULL,                      -- evento completo, tal como é publicado
occurred_at timestamptz NOT NULL,
published_at timestamptz NULL,
attempts integer NOT NULL DEFAULT 0, last_error text NULL,
created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL
INDEX parcial (created_at) WHERE published_at IS NULL
```

- As chaves estrangeiras para `lines`, `stops` e `trips` dependem do contrato `network-model.md` (nomes das tabelas e das chaves). A migração só corre depois das migrações do modelo de rede.
- As tabelas de alvos não seguem a convenção "`id`, `created_at`, `updated_at` em todas as tabelas": são tabelas de associação com chave composta, e a história fica no `audit_log` (DD-11). Fica registado aqui para a revisão confirmar.
- O `description` tem limite de 500 caracteres (FD-10 deixava o limite para o design). O mesmo limite entra no OpenAPI.

## 4. Interfaces e interações

| Interação | Tipo | Contrato | Falhas relevantes |
|---|---|---|---|
| `POST /v1/disruptions` | HTTP síncrono (web → Core) | `backend/contracts/openapi/core-api.yaml` (TASK-DIS-02) | `400`, `401`, `403`, `409`, `422`, `503` |
| `PATCH /v1/disruptions/{id}` | HTTP síncrono | idem | `400`, `401`, `403`, `404`, `409`, `422`, `503` |
| `POST /v1/disruptions/{id}/end` | HTTP síncrono | idem | `400`, `401`, `403`, `404`, `409`, `503` |
| `GET /v1/disruptions`, `GET /v1/disruptions/{id}` | HTTP síncrono, público | idem | `400`, `404`, `503` |
| Vista efetiva da viagem | Interna ao Core (`network` → `disruptions.effectiveFor`) | §4.3; ADR-0006 | BD indisponível → `503` no endpoint da viagem |
| `disruption.registered/updated/ended` | Evento RabbitMQ (Core → `notification-service`), via *outbox* | `backend/contracts/events/` | *Broker* indisponível: o evento espera no *outbox* (AC-23) |

### 4.1. Pedidos e respostas

Caminhos como o browser os usa (`/api/v1/...`); o Core monta `/v1/...`.

```jsonc
// POST /api/v1/disruptions  — Authorization: Bearer <staff>, Idempotency-Key: <8–128 [A-Za-z0-9_-]>
{ "type": "delay", "lineIds": ["…"], "tripIds": [], "stopIds": [],
  "startsAt": "2026-12-09T07:00:00Z", "endsAt": "2026-12-09T10:00:00Z",
  "delayMinutes": 10, "description": "Trânsito condicionado por obras." }
// diversion: "notServedStopIds": ["…"]; cancellation/closure: sem campos de efeito
// listas omitidas = vazias; campos não previstos → 400 (zod strict)

// 201 / 200 — Disruption
{ "id": "0193…", "version": 1, "type": "delay", "status": "active",
  "startsAt": "…Z", "endsAt": "…Z", "endedAt": null,
  "effect": { "delayMinutes": 10 },             // diversion: { "notServedStopIds": [...] }; outros: {}
  "description": "…",
  "targets": { "lineIds": ["…"], "stopIds": [], "tripIds": [] },
  "createdAt": "…Z", "updatedAt": "…Z" }

// PATCH /api/v1/disruptions/{id} — mesmos cabeçalhos
{ "expectedVersion": 1, "delayMinutes": 15, "endsAt": "…Z" }   // só os campos a mudar; "endsAt": null limpa; "type" → 400

// POST /api/v1/disruptions/{id}/end — mesmos cabeçalhos
{ "expectedVersion": 2 }

// GET /api/v1/disruptions?lineId=&stopId=&tripId=&status=active,scheduled
// { "items": [Disruption], "nextCursor": null }   (status por omissão: active,scheduled;
//   expired/ended só para staff — pedidos sem staff ignoram esses valores, AC-20)
```

Repetição com a mesma chave: mesmo código e corpo da resposta original, com `Idempotency-Replayed: true` (FD-07, como `ticket-purchase`).

### 4.2. Erros (Problem Details, `type` terminado em…)

| Código | `type` | Quando |
|---|---|---|
| `400` | `validation-error` | Corpo, cabeçalho ou query inválidos; `Idempotency-Key` em falta; `type` no `PATCH` |
| `401` / `403` | (contrato `auth-token.md`) | Sem token / papel diferente de `staff` |
| `404` | `disruption-not-found` | `{id}` inexistente |
| `409` | `idempotency-key-reused` | Mesma chave com outro pedido (inclui outra operação ou outro `{id}`) |
| `409` | `disruption-version-conflict` | `expectedVersion` diferente da atual |
| `409` | `disruption-ended` | Alterar ou terminar uma perturbação terminada |
| `422` | `disruption-target-not-found` | Linha, paragem ou viagem inexistente |
| `422` | `disruption-invalid-target` | Combinação tipo × alvo fora da FD-01; paragem não servida fora da linha |
| `422` | `disruption-invalid-interval` | `endsAt ≤ startsAt` (incluindo depois de um `PATCH`) |
| `503` | `service-unavailable` + `Retry-After` | BD indisponível |

### 4.3. Interface interna com `network-consultation` (a combinar, OQ-3)

Proposta, para combinar com o David e fixar no ADR-0006 ou neste ficheiro. `db` é o cliente da transação em curso ou o *pool*.

```ts
// exportado por modules/network (David) — leitura apenas
networkService.findLines(db, ids)  → { id, code }[]
networkService.findStops(db, ids)  → { id, name }[]
networkService.findTrips(db, ids)  → { id, lineId, dayType, departureTime, finalDestination, stopIds }[]
networkService.lineStopIds(db, lineId) → uuid[]                 // ordem da linha
networkService.tripsOfLine(db, lineId) → uuid[]
networkService.tripsServingStop(db, stopId) → { tripId, lineId }[]
networkService.occurrences(db, tripIds, from, to) → { tripId, serviceDate, departureAt }[]  // partida em UTC (DV-11)

// exportado por modules/disruptions (Miguel) — chamado pelo endpoint da viagem
disruptionsService.effectiveFor(db, occurrences: { tripId, lineId, serviceDate, departureAt, stopIds }[])
  → Map<`${tripId}|${serviceDate}`, EffectiveView>
// EffectiveView = { status: 'scheduled'|'delayed'|'diverted'|'cancelled', delayMinutes: number|null,
//                   notServedStopIds: uuid[], applied: { id, type, version }[] }
```

Até a função real existir, o David usa uma versão que devolve sempre `{status:'scheduled', delayMinutes:null, notServedStopIds:[], applied:[]}` (FD-09). As horas previstas (planeada + atraso) calcula-as o endpoint da viagem a partir de `delayMinutes`.

## 5. Fluxos

### 5.1. Registo (alteração e fim seguem o mesmo esqueleto)

```mermaid
sequenceDiagram
  participant W as Web (pessoal)
  participant C as core-api /v1/disruptions
  participant N as networkService
  participant DB as PostgreSQL metro_core
  W->>C: POST (Bearer staff, Idempotency-Key K, corpo)
  C->>C: requireRole('staff') → actorId; zod; hash = sha256(operação + id + corpo canónico)
  C->>DB: SELECT disruption_operations WHERE actor_id AND idempotency_key = K
  alt já existe
    C-->>W: mesmo hash → resposta guardada + Idempotency-Replayed; senão 409 idempotency-key-reused
  else nova
    C->>DB: BEGIN
    C->>N: findLines/findStops/findTrips, lineStopIds (validar FD-01, 422)
    C->>DB: INSERT disruptions + alvos (versão 1)
    C->>N: tripsOfLine / tripsServingStop / occurrences (expansão, DD-06)
    C->>DB: audit.record(tx, {actorId, action:'disruption.register', entity:'disruption', entityId, after})
    C->>DB: outbox.add(tx, disruption.registered)
    C->>DB: INSERT disruption_operations ON CONFLICT (actor_id, idempotency_key) DO NOTHING
    alt inseriu
      C->>DB: COMMIT
      C-->>W: 201 Disruption
    else conflito (pedido concorrente com a mesma chave confirmou primeiro)
      C->>DB: ROLLBACK
      C->>C: voltar à leitura da chave
    end
  end
```

- **Alteração:** `UPDATE disruptions SET …, version = version + 1 WHERE id = $1 AND version = $expected AND ended_at IS NULL RETURNING *`; 0 linhas → lê a perturbação e responde `404`, `409 disruption-ended` ou `409 disruption-version-conflict` (DD-03). Os alvos são substituídos (DELETE + INSERT) na mesma transação. O evento leva `previousAffected`, calculado antes da alteração.
- **Fim:** o mesmo `UPDATE` com `ended_at = now`. O `affected` do evento é o da versão anterior, calculado sem `ended_at` (contrato do evento).
- A operação de idempotência é gravada **dentro** da transação, por isso uma resposta perdida depois do *commit* devolve a original na repetição (REQ-DIS-06).

### 5.2. Expansão dos alvos (DD-06)

Segue a tabela do contrato (`backend/contracts/events/README.md`). Para uma linha L com intervalo efetivo `[a, b)`:

- sem fim (`b` infinito) ou `b − a ≥ 8 dias`: `tripIds` = todas as viagens de L (todos os tipos de dia aparecem num intervalo assim);
- senão: `networkService.occurrences(viagens de L, a, b)` e ficam as viagens com pelo menos uma ocorrência.

O encerramento de uma paragem S usa `tripsServingStop(S)` com o mesmo critério. O cálculo corre dentro da transação, com o plano desse momento.

### 5.3. *Relay* do *outbox* (DD-07)

Ciclo no próprio processo do `core-api`, a cada `OUTBOX_POLL_MS` (por omissão 1000 ms):

1. `BEGIN; SELECT … FROM outbox_events WHERE published_at IS NULL ORDER BY created_at LIMIT 50 FOR UPDATE SKIP LOCKED`.
2. Para cada linha: `publish()` num *confirm channel* para `metro.events` com routing key = `event_type`, `persistent`, `messageId = id`; espera a confirmação do *broker*.
3. Confirmado → `published_at = now()`; falha → `attempts + 1`, `last_error`, e o ciclo pára (a ordem de criação mantém-se dentro do possível).
4. `COMMIT`.

Sem ligação ao RabbitMQ, o *relay* tenta religar com *backoff* exponencial limitado (1 s a 30 s) e não bloqueia os pedidos HTTP. Se o *broker* confirmar e o `COMMIT` falhar, o evento é publicado outra vez: é o "pelo menos uma vez" do contrato. Com duas instâncias do Core (*blue-green*), o `SKIP LOCKED` impede que publiquem a mesma linha ao mesmo tempo.

### 5.4. Vista efetiva (DD-05)

`effective-view.ts` é uma função pura `computeEffectiveView(occurrence, disruptions)`:

1. Filtra as perturbações que afetam a ocorrência (FD-02): alvo viagem = `tripId`, alvo linha = `lineId`, encerramento com paragem em `stopIds`; e `startsAt ≤ departureAt < min(endsAt, endedAt)`.
2. Estado = o de maior precedência: `cancellation` → `cancelled`; `diversion` ou `closure` → `diverted`; `delay` → `delayed`; nenhuma → `scheduled`.
3. `delayMinutes` = máximo dos atrasos, só se o estado for `delayed`; `notServedStopIds` = união das paragens não servidas dos desvios e das paragens encerradas que a viagem serve, só se o estado for `diverted`.
4. `applied` = todas as perturbações filtradas em 1, ordenadas por `startsAt`.

`effectiveFor()` faz uma única consulta para todas as ocorrências pedidas (perturbações cujos alvos tocam as viagens, linhas ou paragens e cujo intervalo efetivo intersecta `[min(departureAt), max(departureAt)]`) e aplica a função a cada uma.

## 6. Decisões, alternativas e questões

| ID | Decisão | Alternativas consideradas | Porquê |
|---|---|---|---|
| DD-01 | Uma tabela de associação por tipo de alvo (`disruption_lines`, `_stops`, `_trips`, `_not_served_stops`), com FK para a rede. | Uma tabela polimórfica `(kind, target_id)`; arrays `uuid[]` na própria linha | As convenções exigem FKs na BD; uma tabela polimórfica ou arrays não as permitem. |
| DD-02 | Idempotência em `disruption_operations`, âmbito `(actor_id, key)`, com a resposta original guardada; o *hash* inclui a operação e o `{id}`. | Chave só por perturbação; reconstruir a resposta | Igual a `ticket-purchase` (DD-03 dessa spec): repetição idêntica; a mesma chave noutra operação é conflito (D-08). |
| DD-03 | Concorrência otimista: `UPDATE … WHERE version = $expected`. | `SELECT … FOR UPDATE` + comparação; última escrita ganha | Uma instrução atómica; dá o `409` de AC-08 e AC-09 sem *locks* explícitos. |
| DD-04 | O estado é calculado no serviço com um relógio injetado (`Clock`), e nos filtros SQL com `now` passado como parâmetro. | Coluna `status` atualizada por um job | FD-06; testes determinísticos (AC-18, AC-20). |
| DD-05 | Vista efetiva como função pura + `effectiveFor()` exportado; o endpoint da viagem continua a ser do David. | Endpoint próprio que a web junta; escrever a alteração no plano | FD-09; D-05 (não alterar o plano); testável sem HTTP. |
| DD-06 | Expansão calculada na escrita, dentro da transação, só para o evento (não é guardada em tabelas); limiar de 8 dias. | Guardar a expansão; calcular no consumidor | O consumidor não chama o Core (contrato do evento); guardar duplicaria o plano. Com ≥ 8 dias todas as variantes de dia aparecem. |
| DD-07 | *Outbox* com *relay* em polling no processo do `core-api`, `FOR UPDATE SKIP LOCKED`, *publisher confirms*. | Processo de *relay* separado; `LISTEN/NOTIFY`; publicar depois do *commit* sem *outbox* | D-04, princípio 6; sem novo serviço para implantar. A decisão transversal fica no ADR-0005. |
| DD-08 | Biblioteca `@metro/shared/events` com o envelope, `publish` e `consume`; o produtor declara o *exchange* ao arrancar o *relay*; filas só pelos consumidores. | Código AMQP em cada serviço | Plano da equipa (mensageria partilhada); contrato do evento (transporte). |
| DD-09 | O produtor constrói os eventos com tipos TypeScript; um teste de contrato valida-os com `ajv` (só *devDependency*) contra os JSON Schema. Sem validação em *runtime* no produtor. | Validar em *runtime* com `ajv` (dependência de produção); gerar os schemas a partir de `zod` | `ajv` autorizado só para testes; o contrato continua a ser a fonte de verdade (princípio 4). |
| DD-10 | AC-21 força a falha com um *trigger* temporário no PostgreSQL de teste que rejeita `INSERT` em `outbox_events`. | Duplo do repositório do *outbox* | Usa a BD e a transação reais (PL7: não só *mocks*). |
| DD-11 | Histórico das versões pelo `audit_log` (estado novo em JSON por operação); os alvos são substituídos na alteração. | Tabela `disruption_versions` | DV-10 já grava o estado novo; evita duplicar. Cumpre REQ-DIS-13 (AC-24). |
| DD-12 | Testes de integração com PostgreSQL e RabbitMQ reais (`TEST_DATABASE_URL`, `TEST_AMQP_URL`, PR #17). | Testcontainers; *mocks* | Igual a `ticket-purchase` DD-06; o CI já os fornece. |

Questões em aberto que afetam o desenho: OQ-2 (resolvida pelo contrato do evento, PR #18), OQ-3 (§4.3, combinar com o David), OQ-4 (ADR-0003, 0005, 0006).

## 7. Falhas, segurança e consistência

| Situação | Comportamento | Requisito |
|---|---|---|
| Resposta perdida depois do *commit* | Repetição com a mesma chave devolve a resposta guardada. | REQ-DIS-06 |
| Dois pedidos com a mesma chave ao mesmo tempo | O segundo `INSERT … ON CONFLICT DO NOTHING` espera pelo primeiro e devolve a repetição. | REQ-DIS-06 |
| Duas alterações concorrentes | Uma ganha; a outra recebe `409 disruption-version-conflict`. | REQ-DIS-03, AC-09 |
| Falha a meio (auditoria ou *outbox*) | *Rollback* total. | REQ-DIS-08, AC-21 |
| RabbitMQ indisponível | Os pedidos continuam a responder; os eventos esperam no *outbox*. | REQ-DIS-10, AC-23; NFR-1 |
| BD indisponível | `503` + `Retry-After` (mapeamento da plataforma do Core). | Convenções |
| Autorização | `requireRole('staff')` nas escritas; `public()` nas leituras; `actorId` só do token; `actorId` no corpo → `400`. | REQ-DIS-07; princípios 15, 16 |
| Dados pessoais | Nenhum: os eventos e a resposta pública não levam o autor; o autor só fica no `audit_log`. | NFR-5 |
| Rastreio | `correlationId` do evento = `traceId` do pedido; logs com `disruptionId`, `eventId`. | NFR-6 |

## 8. Estratégia de verificação

| AC | Tipo de teste | Onde |
|---|---|---|
| AC-01..AC-12, AC-20, AC-21, AC-24 | Integração HTTP com PostgreSQL real (Express na porta 0) | `disruptions.acceptance.test.ts` |
| AC-13..AC-19 | Unitário (função pura) **e** integração pela função `effectiveFor()`; depois, pelo endpoint da viagem quando o David o tiver | `effective-view.test.ts`, `disruptions.effective.test.ts` |
| AC-22, AC-23 | Integração com PostgreSQL e RabbitMQ reais; AC-23 com o *relay* apontado primeiro para uma porta fechada e depois para o RabbitMQ real | `outbox.relay.test.ts` |
| Contrato do evento | Os 3 eventos gerados validam com `ajv` contra `backend/contracts/events/*.schema.json`; os exemplos do contrato também | `disruption-events.contract.test.ts` |
| AC-25, AC-26 (web) | Sistema (`scripts/e2e/`, P-4) ou, se não houver tempo, verificação manual registada em `validation.md` | `scripts/e2e/disruptions.mjs` |
| OpenAPI | *Lint* do OpenAPI | `npx @redocly/cli lint` (como TASK-TP-02) |

Relógio: o serviço recebe um `Clock`; os testes de AC-18, AC-19 e AC-20 fixam "agora".

## 9. Impacto em configuração, CI e deployment

- Variáveis novas do `core-api`: `AMQP_URL` (obrigatória fora dos testes), `OUTBOX_RELAY_ENABLED` (por omissão `true`; os testes HTTP desligam-no e arrancam o *relay* à mão) e `OUTBOX_POLL_MS`.
- `compose.yaml` e `scripts/dev.mjs`: `AMQP_URL=amqp://…@rabbitmq:5672` para o `core-api` (credenciais de dev já existentes; sem segredos novos).
- CI: nada de novo além do PR #17 (`TEST_DATABASE_URL`, `TEST_AMQP_URL`).
- Dependências: `amqplib` (e `@types/amqplib`) em `@metro/shared`; `ajv` como *devDependency* do `core-api`. `uuid`, `zod`, `pg` e `node-pg-migrate` vêm da plataforma do Core.
- Migrações: duas, com nome com *timestamp*, compatíveis com a versão anterior (só acrescentam tabelas).
