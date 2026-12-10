# Design preliminar — Perturbações da operação (`disruptions`)

**Requisitos do projeto cobertos:** FR-4, FR-6, FR-7, FR-8 · **Estado:** preliminar (PL6) · 2026-12-07; decisões da revisão (`review.md`, R-01 a R-16) aplicadas a 2026-12-09
Deriva de `requirements.md` desta pasta, de `.ai/steering/` e dos contratos em `backend/contracts/` (evento de perturbação, em `main` desde o PR #18). Decisões novas de desenho: **DD-xx**; as decisões funcionais **FD-xx** estão em `requirements.md` §5.2.

**Contratos de que depende:** `auth-token.md` (Bruno, aceite no PR #25, já em `main`) e `network-model.md` (David, PR #20, ainda não em `main`). Onde este design precisa do `network-model.md`, usa os nomes desse PR ou do plano da equipa e marca a dependência. Se esses contratos escolherem outros nomes, muda este design, não o contrato deles.

## 1. Mapeamento requisito → design

| Requisito | Elemento de design |
|---|---|
| REQ-DIS-01 | §4 `POST /v1/disruptions`; §3 `disruptions` + tabelas de alvos; §5.1 |
| REQ-DIS-02 | §4 erros `400`/`422`; §3 `CHECK`; DD-01; validação com `zod` + regras de rede (§2, `networkService`) |
| REQ-DIS-03 | §4 `PATCH /v1/disruptions/{id}`; DD-03 (versão otimista) |
| REQ-DIS-04 | §4 `POST /v1/disruptions/{id}/end`; §3 `ended_at` |
| REQ-DIS-05 | DD-04 (estado calculado com relógio injetado) |
| REQ-DIS-06 | §3 `disruption_operations`; DD-02 |
| REQ-DIS-07 | §2 `requireRole('staff')` / `optionalAuth()` (contrato `auth-token.md`) |
| REQ-DIS-08 | §5.1 transação única: perturbação + `audit.record` + `outbox.add`; DD-10 (teste de falha) |
| REQ-DIS-09 | §5.2 expansão dos alvos (DD-06); contrato `backend/contracts/events/` |
| REQ-DIS-10 | §3 `outbox_events`; §5.3 *relay*; DD-07, DD-08 |
| REQ-DIS-11 | §5.4 vista efetiva; DD-05; função `effectiveFor` chamada por `network-consultation` |
| REQ-DIS-12 | §4 `GET /v1/disruptions`, `GET /v1/disruptions/{id}` |
| REQ-DIS-13 | DD-11 (histórico pelo `audit_log`) |
| REQ-DIS-14 | §2 `frontend`, página "Perturbações" (pessoal) |
| REQ-DIS-15 | §2 `frontend`, página da viagem (de `network-consultation`) mostra o bloco `effective` |
| REQ-DIS-16 | §4.3 `effectiveFor()` chamado também pelas listas de viagens de uma linha e de uma paragem (David; proposta, OQ-5) |

Cada elemento serve um REQ ou uma DD; não há componentes novos fora do Core, da biblioteca partilhada de eventos e das páginas web.

## 2. Componentes e responsabilidades

| Componente | Responsabilidade nesta funcionalidade | Alteração |
|---|---|---|
| `core-api`, módulo `disruptions` | Registo, alteração, fim e consultas; idempotência; versão; estado calculado; vista efetiva; expansão dos alvos para o evento. | Novo |
| `core-api`, módulo `outbox` | `outbox.add(tx, event)` e o *relay* que publica no RabbitMQ (DD-07). Outras funcionalidades do Core podem reutilizá-lo. | Novo |
| `@metro/shared/events` | Tipos do envelope, `createEvent()`, ligação AMQP, `publish()` com *publisher confirms* e `consume()` com *ack* manual e *dead-letter* (o `consume` é usado por `notifications`). | Novo (P-F1 cria o workspace, PR #17) |
| `core-api`, módulo `network` (David) | Exporta funções de leitura da rede de que este módulo precisa (§4.3). Chama `disruptionsService.effectiveFor()` no endpoint da viagem e, se aceitar o REQ-DIS-16, nas listas de viagens de uma linha e de uma paragem. | Alterado por `network-consultation` (combinar, OQ-3) |
| `core-api`, plataforma (David) | `config.ts`, pool `pg`, `withTransaction`, `node-pg-migrate`, `http/problem.ts`. | Usada, não criada aqui |
| `@metro/shared/auth` e `audit` (Bruno) | `requireRole('staff')`, `optionalAuth()`, `signTestToken` (contrato `auth-token.md`, aceite no PR #25); `audit.record(tx, …)` e tabela `audit_log` (DV-10). | Usados, não criados aqui |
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
  consume.ts             # consume(queue, handler): ack manual; o handler devolve ack | retry(delayMs) | deadLetter(reason) (usado por notifications, R-04 de notifications)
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
  disruptions.acceptance.test.ts   # AC-01..AC-12, AC-20, AC-21, AC-24, AC-27..AC-33
  disruptions.effective.test.ts    # AC-13..AC-19, AC-34 (pela função exportada e pelo endpoint da viagem)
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

-- alvos e paragens não servidas (DD-01): substituídos numa alteração (R-09)
disruption_lines        (id uuid PK, disruption_id uuid FK → disruptions, line_id uuid FK → lines, created_at timestamptz NOT NULL, UNIQUE (disruption_id, line_id))
disruption_stops        (id uuid PK, disruption_id uuid FK → disruptions, stop_id uuid FK → stops, created_at timestamptz NOT NULL, UNIQUE (disruption_id, stop_id))
disruption_trips        (id uuid PK, disruption_id uuid FK → disruptions, schedule_id uuid NOT NULL,
                         schedule_version integer NOT NULL DEFAULT 1 CHECK (schedule_version = 1),
                         FOREIGN KEY (schedule_id, schedule_version) REFERENCES schedule_versions (schedule_id, version),  -- âncora na revisão 1 (ver nota)
                         created_at timestamptz NOT NULL, UNIQUE (disruption_id, schedule_id))
disruption_not_served_stops (id uuid PK, disruption_id uuid FK → disruptions, stop_id uuid FK → stops, created_at timestamptz NOT NULL, UNIQUE (disruption_id, stop_id))
INDEX em line_id, stop_id e schedule_id (procura da vista efetiva)

-- disruption_operations: idempotência por operação (DD-02); nunca apagada
-- a linha é inserida no INÍCIO da transação e serve de bloqueio da chave (R-01, §5.1)
id uuid PK, actor_id uuid NOT NULL, idempotency_key text NOT NULL,
operation text NOT NULL CHECK (operation IN ('register','update','end')),
disruption_id uuid NOT NULL,                  -- no registo, o UUID v7 é gerado antes do INSERT
request_hash char(64) NOT NULL,
response_status integer NULL, response_body jsonb NULL,   -- preenchidos antes do COMMIT
created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL,
UNIQUE (actor_id, idempotency_key),
FOREIGN KEY (disruption_id) REFERENCES disruptions DEFERRABLE INITIALLY DEFERRED,
CHECK ((response_status IS NULL) = (response_body IS NULL))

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

- As chaves estrangeiras para `lines`, `stops` e `schedule_versions` seguem o contrato `network-model.md` (PR #20). A migração só corre depois das migrações do modelo de rede.
- **Alvos de viagem = horários recorrentes.** Pela decisão do PR #20, os `tripIds` de uma perturbação (na API, no evento e em `targets`) são os UUIDs lógicos dos **horários recorrentes** (`schedule_versions.schedule_id`), não as viagens concretas da validação (`trips.id`). Nesta spec, "viagem" como alvo quer dizer horário recorrente; na base, a coluna chama-se `schedule_id`. Os nomes da API e do evento (`tripIds`) não mudam.
- **FK ancorada na revisão 1 (PR #20, `network-model.md` "Integridade do alvo recorrente", opção recomendada).** `schedule_id` repete-se por revisão e não serve, sozinho, de destino de uma FK, por isso a FK composta aponta para `schedule_versions (schedule_id, version)` com `schedule_version` fixo em 1. A revisão 1 só prova que o horário existe; o efeito usa o UUID lógico e o plano aplicável a cada data (§5.4). Regras:
  - **Validação no registo e na alteração:** na transação, `SELECT 1 FROM schedule_versions WHERE schedule_id = $1 AND version = 1 AND published_at IS NOT NULL FOR SHARE`. Sem linha (horário inexistente, ou revisão 1 ainda em rascunho) → `422`, como um alvo desconhecido (FD-01).
  - **Concorrência com a publicação inicial:** o `FOR SHARE` bloqueia um `UPDATE` concorrente da revisão 1 até ao `COMMIT` da perturbação, e espera pelo `COMMIT` de uma publicação em curso. Assim, ou a perturbação vê a revisão 1 publicada, ou é recusada. Nunca fica a apontar para um rascunho.
  - **Retenção:** a FK é sem cascata (`NO ACTION`, como as do modelo de rede), por isso a revisão 1 de um horário com perturbações não pode ser apagada (DV-12).
- **Tabelas de alvos e convenções (R-09):** têm `id` (UUID v7) e `created_at`, como pedem as convenções; não têm `updated_at`, porque nunca são atualizadas (só inseridas). Numa alteração, os alvos são **substituídos** (DELETE + INSERT). Isto não contraria a *soft deletion* das convenções ("*disruptions, validations*"): a perturbação nunca é apagada, e os alvos de cada versão ficam no `after` do `audit_log`, que é o corpo `Disruption` completo (DD-11, R-08). É uma interpretação da convenção registada aqui; se o revisor humano não a aceitar, passa a ADR.
- O `description` tem limite de 500 caracteres (FD-10 deixava o limite para o design). O mesmo limite entra no OpenAPI.

## 4. Interfaces e interações

| Interação | Tipo | Contrato | Falhas relevantes |
|---|---|---|---|
| `POST /v1/disruptions` | HTTP síncrono (web → Core) | `backend/contracts/openapi/core-api.yaml` (TASK-DIS-02) | `400`, `401`, `403`, `409`, `422`, `503` |
| `PATCH /v1/disruptions/{id}` | HTTP síncrono | idem | `400`, `401`, `403`, `404`, `409`, `422`, `503` |
| `POST /v1/disruptions/{id}/end` | HTTP síncrono | idem | `400`, `401`, `403`, `404`, `409`, `503` |
| `GET /v1/disruptions`, `GET /v1/disruptions/{id}` | HTTP síncrono, público com `optionalAuth()` | idem | `400`, `401` (token inválido), `404`, `503` |
| Vista efetiva da viagem | Interna ao Core (`network` → `disruptions.effectiveFor`) | §4.3; ADR-0006 | BD indisponível → `503` no endpoint da viagem |
| `disruption.registered/updated/ended` | Evento RabbitMQ (Core → `notification-service`), via *outbox* | `backend/contracts/events/` | *Broker* indisponível: o evento espera no *outbox* (AC-23) |

### 4.1. Pedidos e respostas

Caminhos como o browser os usa (`/api/v1/...`); o Core monta `/v1/...`.

```jsonc
// POST /api/v1/disruptions  — Authorization: Bearer <staff>, Idempotency-Key: <8–128 [A-Za-z0-9_-]>
{ "type": "delay", "lineIds": ["…"], "tripIds": [], "stopIds": [],
  "startsAt": "2026-12-09T07:00:00Z", "endsAt": "2026-12-09T10:00:00Z",
  "delayMinutes": 10, "description": "Trânsito condicionado por obras." }
// diversion: "notServedStopIds": ["…"] (pelo menos 1); cancellation/closure: sem campos de efeito
// listas omitidas = vazias; campos não previstos → 400 (zod strict)
// efeito validado por união discriminada em "type" (FD-12): atraso sem delayMinutes, cancelamento/encerramento
//   com campos de efeito, desvio sem notServedStopIds ou com [] → 400; delayMinutes inteiro ≥ 1, sem máximo
// endsAt ≤ agora (relógio do serviço) → 422 disruption-invalid-interval (FD-04, só no registo)

// 201 / 200 — Disruption
{ "id": "0193…", "version": 1, "type": "delay", "status": "active",
  "startsAt": "…Z", "endsAt": "…Z", "endedAt": null,
  "effect": { "delayMinutes": 10 },             // diversion: { "notServedStopIds": [...] }; outros: {}
  "description": "…",
  "targets": { "lineIds": ["…"], "stopIds": [], "tripIds": [] },
  "createdAt": "…Z", "updatedAt": "…Z" }

// PATCH /api/v1/disruptions/{id} — mesmos cabeçalhos
{ "expectedVersion": 1, "delayMinutes": 15, "endsAt": "…Z" }   // só os campos a mudar; "endsAt": null limpa; "type" → 400
// cada lista enviada (lineIds, stopIds, tripIds, notServedStopIds) substitui só essa lista; as omitidas ficam (FD-05)
// sem nenhum campo além de expectedVersion → 400 (zod refine), sem versão nova nem evento
// o resultado (alvos + intervalo + efeito) volta a passar pelas regras FD-01/FD-04 → 422

// POST /api/v1/disruptions/{id}/end — mesmos cabeçalhos
{ "expectedVersion": 2 }

// GET /api/v1/disruptions?lineId=&stopId=&tripId=&status=active,scheduled&cursor=&limit=
// { "items": [Disruption], "nextCursor": "…" | null }
//   status por omissão: active,scheduled; expired/ended só para staff — para os outros, esses valores
//   são ignorados sem erro (REQ-DIS-12, AC-20); optionalAuth: token inválido → 401
//   limit 1–100, por omissão 50; cursor opaco = (starts_at, id) do último item, ordem starts_at DESC, id DESC
```

Repetição com a mesma chave: mesmo código e corpo da resposta original, com `Idempotency-Replayed: true` (FD-07, como `ticket-purchase`).

### 4.2. Erros (Problem Details, `type` terminado em…)

| Código | `type` | Quando |
|---|---|---|
| `400` | `validation-error` | Corpo, cabeçalho ou query inválidos; `Idempotency-Key` em falta; `type` no `PATCH`; `PATCH` sem nenhum campo a mudar; efeito em falta ou incompatível com o tipo (FD-12) |
| `401` / `403` | (contrato `auth-token.md`) | Escritas: sem token ou token inválido / papel diferente de `staff`. Leituras: só token inválido ou expirado (`optionalAuth`) |
| `404` | `disruption-not-found` | `{id}` inexistente |
| `409` | `idempotency-key-reused` | Mesma chave com outro pedido (inclui outra operação ou outro `{id}`) |
| `409` | `disruption-version-conflict` | `expectedVersion` diferente da atual |
| `409` | `disruption-ended` | Alterar ou terminar uma perturbação terminada |
| `422` | `disruption-target-not-found` | Linha, paragem ou viagem inexistente |
| `422` | `disruption-invalid-target` | Combinação tipo × alvo fora da FD-01; paragem não servida fora da linha |
| `422` | `disruption-invalid-interval` | `endsAt ≤ startsAt` (incluindo depois de um `PATCH`); no registo, `endsAt ≤ agora` (FD-04) |
| `503` | `service-unavailable` + `Retry-After` | BD indisponível |

### 4.3. Interface interna com `network-consultation` (a combinar, OQ-3)

Proposta, para combinar com o David e fixar no ADR-0006 ou neste ficheiro. `db` é o cliente da transação em curso ou o *pool*.

```ts
// exportado por modules/network (David) — leitura apenas
networkService.findLines(db, ids)  → { id, code }[]
networkService.findStops(db, ids)  → { id, name }[]
// "horário" = horário recorrente; id = schedule_versions.schedule_id (PR #20)
// etiquetas e stopIds vêm da versão publicada em vigor no instante da operação (contrato do evento)
networkService.findTrips(db, scheduleIds) → { id, lineId, dayType, departureLocalTime, dayOffset, finalDestination, stopIds }[]
//   departureLocalTime 'HH:MM:SS' < 24:00:00 e dayOffset ≥ 0: da primeira passagem da versão (DV-11)
networkService.lineStopIds(db, lineId) → uuid[]                 // ordem da linha
networkService.tripsOfLine(db, lineId) → uuid[]                 // scheduleIds da linha
networkService.tripsServingStop(db, stopId) → { scheduleId, lineId }[]
networkService.occurrences(db, scheduleIds, from, to) → { scheduleId, serviceDate, departureAt }[]
//   partida em UTC (DV-11); só leituras: inclui planos não materializados, sem criar trips (network-model.md)

// exportado por modules/disruptions (Miguel) — chamado pelo endpoint da viagem
disruptionsService.effectiveFor(db, plans: { scheduleId, tripId: uuid | null, lineId, serviceDate, departureAt, stopIds }[])
  → Map<`${scheduleId}|${serviceDate}`, EffectiveView>
//   tripId = trips.id se o plano estiver materializado, null numa previsão; não entra no cálculo (FD-02 usa scheduleId)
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
  C->>C: requireRole('staff') → actorId; zod; id = uuidv7(); hash = sha256(operação + {id} do caminho + corpo canónico)
  C->>DB: BEGIN
  C->>DB: INSERT disruption_operations (actor_id, K, operação, id, hash) ON CONFLICT (actor_id, idempotency_key) DO NOTHING RETURNING id
  alt não inseriu (a chave já existe; se outro pedido a tem em curso, o INSERT espera pelo seu COMMIT)
    C->>DB: ROLLBACK; SELECT disruption_operations WHERE actor_id AND idempotency_key = K
    C-->>W: mesmo hash → resposta guardada + Idempotency-Replayed; senão 409 idempotency-key-reused
  else inseriu (este pedido é dono da chave)
    C->>N: findLines/findStops/findTrips, lineStopIds (validar FD-01, 422)
    C->>DB: INSERT disruptions + alvos (versão 1)
    C->>N: tripsOfLine / tripsServingStop / occurrences (expansão, DD-06)
    C->>DB: audit.record(tx, {actorId, action:'disruption.register', entity:'disruption', entityId, after: corpo Disruption})
    C->>DB: outbox.add(tx, disruption.registered)
    C->>DB: UPDATE disruption_operations SET response_status = 201, response_body = corpo
    C->>DB: COMMIT
    C-->>W: 201 Disruption
  end
```

- **Ordem (R-01):** a linha de `disruption_operations` é inserida **antes** de qualquer efeito, como em `ticket-purchase` (`design.md` §4, "Concorrência"). Um segundo pedido com a mesma chave fica bloqueado no `INSERT` até o primeiro confirmar; depois não insere, lê a resposta guardada e devolve a repetição. Se o primeiro abortar, a linha desaparece com ele e o segundo segue como novo. Um erro de regra (`422`, `404`, `409` de versão) aborta a transação e não deixa a chave gravada: repetir o mesmo pedido volta a dar o mesmo erro.
- **Alteração:** depois do `INSERT` da chave, `UPDATE disruptions SET …, version = version + 1 WHERE id = $1 AND version = $expected AND ended_at IS NULL RETURNING *`; 0 linhas → lê a perturbação e responde `404`, `409 disruption-ended` ou `409 disruption-version-conflict` (DD-03). As listas de alvos enviadas são substituídas (DELETE + INSERT) na mesma transação; as omitidas ficam (FD-05). O evento leva `previousAffected`, calculado antes da alteração.
- **Fim:** o mesmo esqueleto, com `ended_at = now`. O `affected` do evento é o da versão anterior, calculado sem `ended_at` (contrato do evento).
- **Auditoria (R-08):** o `after` de cada linha de `audit_log` é o corpo `Disruption` completo que a operação devolve (alvos, efeito, intervalo, versão). É isso que permite reconstruir cada versão (REQ-DIS-13, AC-24), já que os alvos são substituídos.
- A operação de idempotência é gravada **dentro** da transação, por isso uma resposta perdida depois do *commit* devolve a original na repetição (REQ-DIS-06).

### 5.2. Expansão dos alvos (DD-06)

Segue a tabela do contrato (`backend/contracts/events/README.md`). Para uma linha L com intervalo efetivo `[a, b)`:

- sem fim (`b` infinito) ou `b − a ≥ 8 dias`: `tripIds` = todas as viagens de L (todos os tipos de dia aparecem num intervalo assim);
- senão: `networkService.occurrences(viagens de L, a, b)` e ficam as viagens com pelo menos uma ocorrência.

O encerramento de uma paragem S usa `tripsServingStop(S)` com o mesmo critério. O cálculo corre dentro da transação, com o plano desse momento.

**Desvio (R-05):** às viagens obtidas acima só ficam as que servem pelo menos uma das `notServedStopIds` (pelos `stopIds` de `findTrips`). Os percursos de uma linha diferem por sentido e por variante (`line_stops.direction`, `pattern_no` no `network-model.md`). **Dependência:** o contrato do evento em `main` diz "desvio de uma linha → todas as viagens de L"; esta regra só se implementa depois do PR que muda o contrato (princípio 4; `requirements.md` OQ-6).

### 5.3. *Relay* do *outbox* (DD-07)

Ciclo no próprio processo do `core-api`, a cada `OUTBOX_POLL_MS` (por omissão 1000 ms):

1. `BEGIN; SELECT … FROM outbox_events WHERE published_at IS NULL ORDER BY created_at LIMIT 50 FOR UPDATE SKIP LOCKED`.
2. Para cada linha: `publish()` num *confirm channel* para `metro.events` com routing key = `event_type`, `persistent`, `messageId = id`; espera a confirmação do *broker*.
3. Confirmado → `published_at = now()`; falha → `attempts + 1`, `last_error`, e o ciclo pára (a ordem de criação mantém-se dentro do possível).
4. `COMMIT`.

Sem ligação ao RabbitMQ, o *relay* tenta religar com *backoff* exponencial limitado (1 s a 30 s) e não bloqueia os pedidos HTTP. Se o *broker* confirmar e o `COMMIT` falhar, o evento é publicado outra vez: é o "pelo menos uma vez" do contrato. Com duas instâncias do Core (*blue-green*), o `SKIP LOCKED` impede que publiquem a mesma linha ao mesmo tempo.

### 5.4. Vista efetiva (DD-05)

`effective-view.ts` é uma função pura `computeEffectiveView(occurrence, disruptions)`:

1. Filtra as perturbações que afetam a ocorrência (FD-02): alvo viagem = `scheduleId` (horário recorrente, §3), alvo linha = `lineId`, encerramento com paragem em `stopIds`; um desvio só se pelo menos uma das suas `notServedStopIds` estiver em `stopIds` (R-05); e `startsAt ≤ departureAt < min(endsAt, endedAt)`.
2. Estado = o de maior precedência: `cancellation` → `cancelled`; `diversion` ou `closure` → `diverted`; `delay` → `delayed`; nenhuma → `scheduled`.
3. `delayMinutes` = máximo dos atrasos, só se o estado for `delayed`; `notServedStopIds` = união das paragens não servidas dos desvios e das paragens encerradas, **limitada às que a viagem serve** (`stopIds`), só se o estado for `diverted`.
4. `applied` = todas as perturbações filtradas em 1, ordenadas por `startsAt`.

`effectiveFor()` faz uma única consulta para todas as ocorrências pedidas (perturbações cujos alvos tocam as viagens, linhas ou paragens e cujo intervalo efetivo intersecta `[min(departureAt), max(departureAt)]`) e aplica a função a cada uma.

## 6. Decisões, alternativas e questões

| ID | Decisão | Alternativas consideradas | Porquê |
|---|---|---|---|
| DD-01 | Uma tabela de associação por tipo de alvo (`disruption_lines`, `_stops`, `_trips`, `_not_served_stops`), com FK para a rede, `id` UUID v7 e `created_at` (R-09). | Uma tabela polimórfica `(kind, target_id)`; arrays `uuid[]` na própria linha | As convenções exigem FKs na BD; uma tabela polimórfica ou arrays não as permitem. |
| DD-02 | Idempotência em `disruption_operations`, âmbito `(actor_id, key)`, com a resposta original guardada; o *hash* inclui a operação e o `{id}`. A linha é inserida no **início** da transação e serve de bloqueio da chave (R-01). Implementa a D-08 / ADR-0009 (Bruno, por escrever). | Chave só por perturbação; reconstruir a resposta; gravar a chave no fim (versão anterior: dava `409` em pedidos concorrentes com a mesma chave) | Igual a `ticket-purchase` (DD-03 e §4 dessa spec): repetição idêntica, também em concorrência; a mesma chave noutra operação é conflito (D-08). |
| DD-03 | Concorrência otimista: `UPDATE … WHERE version = $expected`. | `SELECT … FOR UPDATE` + comparação; última escrita ganha | Uma instrução atómica; dá o `409` de AC-08 e AC-09 sem *locks* explícitos. |
| DD-04 | O estado é calculado no serviço com um relógio injetado (`Clock`), e nos filtros SQL com `now` passado como parâmetro. | Coluna `status` atualizada por um job | FD-06; testes determinísticos (AC-18, AC-20). |
| DD-05 | Vista efetiva como função pura + `effectiveFor()` exportado; o endpoint da viagem continua a ser do David. | Endpoint próprio que a web junta; escrever a alteração no plano | FD-09; D-05 (não alterar o plano); testável sem HTTP. |
| DD-06 | Expansão calculada na escrita, dentro da transação, só para o evento (não é guardada em tabelas); limiar de 8 dias. | Guardar a expansão; calcular no consumidor | O consumidor não chama o Core (contrato do evento); guardar duplicaria o plano. Com ≥ 8 dias todas as variantes de dia aparecem. |
| DD-07 | *Outbox* com *relay* em polling no processo do `core-api`, `FOR UPDATE SKIP LOCKED`, *publisher confirms*. | Processo de *relay* separado; `LISTEN/NOTIFY`; publicar depois do *commit* sem *outbox* | D-04, princípio 6; sem novo serviço para implantar. A decisão transversal fica no ADR-0005. |
| DD-08 | Biblioteca `@metro/shared/events` com o envelope, `publish` e `consume`; o produtor declara o *exchange* ao arrancar o *relay*; filas só pelos consumidores. | Código AMQP em cada serviço | Plano da equipa (mensageria partilhada); contrato do evento (transporte). |
| DD-09 | O produtor constrói os eventos com tipos TypeScript; um teste de contrato valida-os com `ajv` (só *devDependency*) contra os JSON Schema. Sem validação em *runtime* no produtor. | Validar em *runtime* com `ajv` (dependência de produção); gerar os schemas a partir de `zod` | `ajv` autorizado só para testes; o contrato continua a ser a fonte de verdade (princípio 4). |
| DD-10 | AC-21 força a falha com um *trigger* temporário no PostgreSQL de teste que rejeita `INSERT` em `outbox_events`. | Duplo do repositório do *outbox* | Usa a BD e a transação reais (PL7: não só *mocks*). |
| DD-11 | Histórico das versões pelo `audit_log`: o estado novo (`after`) é o corpo `Disruption` completo da resposta (R-08); os alvos são substituídos na alteração (justificação face às convenções em §3, R-09). | Tabela `disruption_versions`; *soft deletion* dos alvos (`removed_at`) | DV-10 já grava o estado novo; evita duplicar. Cumpre REQ-DIS-13 (AC-24). |
| DD-12 | Testes de integração com PostgreSQL e RabbitMQ reais (`TEST_DATABASE_URL`, `TEST_AMQP_URL`, PR #17). | Testcontainers; *mocks* | Igual a `ticket-purchase` DD-06; o CI já os fornece. |

Questões em aberto que afetam o desenho: OQ-2 (resolvida: contrato do evento em `main` desde o PR #18), OQ-3 (§4.3, combinar com o David), OQ-4 (ADR-0003, 0005, 0006, 0009), OQ-5 (listas por linha e paragem, REQ-DIS-16), OQ-6 (contrato do evento para o desvio, §5.2).

## 7. Falhas, segurança e consistência

| Situação | Comportamento | Requisito |
|---|---|---|
| Resposta perdida depois do *commit* | Repetição com a mesma chave devolve a resposta guardada. | REQ-DIS-06 |
| Dois pedidos com a mesma chave ao mesmo tempo (registo, alteração ou fim) | A chave é inserida no início da transação; o segundo `INSERT … ON CONFLICT DO NOTHING` espera pelo *commit* do primeiro, não insere e devolve a repetição (nunca `409` de versão). | REQ-DIS-06, AC-27, AC-28 (R-01) |
| Duas alterações concorrentes | Uma ganha; a outra recebe `409 disruption-version-conflict`. | REQ-DIS-03, AC-09 |
| Falha a meio (auditoria ou *outbox*), no registo, na alteração ou no fim | *Rollback* total, incluindo a linha da chave. | REQ-DIS-08, AC-21 |
| RabbitMQ indisponível | Os pedidos continuam a responder; os eventos esperam no *outbox*. | REQ-DIS-10, AC-23; NFR-1 |
| BD indisponível | `503` + `Retry-After` (mapeamento da plataforma do Core). | Convenções |
| Autorização | `requireRole('staff')` nas escritas; `optionalAuth()` nas leituras (sem token → anónimo; token inválido ou expirado → `401`, contrato `auth-token.md`); `actorId` só do token; `actorId` no corpo → `400`. | REQ-DIS-07, REQ-DIS-12; princípios 15, 16 (R-12) |
| Dados pessoais | Os eventos e as respostas da API não levam o autor. O autor (ID da conta do pessoal) fica só em colunas internas: `audit_log.actor_id`, `disruptions.created_by`/`updated_by` e `disruption_operations.actor_id`. | NFR-5 (R-16) |
| Rastreio | `correlationId` do evento = `traceId` do pedido; logs com `disruptionId`, `eventId`. | NFR-6 |

## 8. Estratégia de verificação

| AC | Tipo de teste | Onde |
|---|---|---|
| AC-01..AC-12, AC-20, AC-21, AC-24, AC-27..AC-33 | Integração HTTP com PostgreSQL real (Express na porta 0). AC-27 e AC-28: dois pedidos lançados com `Promise.all`, repetidos 20 vezes seguidas | `disruptions.acceptance.test.ts` |
| AC-13..AC-19, AC-34 | Unitário (função pura) **e** integração pela função `effectiveFor()` **e** pelo *endpoint* HTTP da viagem (AC-13, AC-19; TASK-DIS-12, alvo mínimo, R-02) | `effective-view.test.ts`, `disruptions.effective.test.ts` |
| AC-35 | Integração pelos *endpoints* das listas do David, se o REQ-DIS-16 for aceite | testes de `network-consultation` |
| AC-22, AC-23 | Integração com PostgreSQL e RabbitMQ reais. AC-23 (R-13): o *relay* usa sempre o **mesmo** `AMQP_URL`; o teste para e volta a arrancar o RabbitMQ de teste (ou um *proxy* TCP que o próprio teste controla, entre o *relay* e o *broker*), regista enquanto está parado e espera pela publicação com *timeout* explícito, sem `sleep` fixo | `outbox.relay.test.ts` |
| Contrato do evento | Os 3 eventos gerados validam com `ajv` contra `backend/contracts/events/*.schema.json`; os exemplos do contrato também | `disruption-events.contract.test.ts` |
| AC-25, AC-26 (web) | Sistema (`scripts/e2e/`, P-4) ou, se não houver tempo, verificação manual registada em `validation.md` | `scripts/e2e/disruptions.mjs` |
| OpenAPI | *Lint* do OpenAPI | `npx @redocly/cli lint` (como TASK-TP-02) |

Relógio: o serviço recebe um `Clock`; os testes de AC-18, AC-19 e AC-20 fixam "agora".

## 9. Impacto em configuração, CI e deployment

- Variáveis novas do `core-api`: `AMQP_URL` (obrigatória fora dos testes), `OUTBOX_RELAY_ENABLED` (por omissão `true`; os testes HTTP desligam-no e arrancam o *relay* à mão) e `OUTBOX_POLL_MS`.
- `compose.yaml` e `scripts/dev.mjs`: `AMQP_URL=amqp://…@rabbitmq:5672` para o `core-api` (credenciais de dev já existentes; sem segredos novos).
- CI: nada de novo além do PR #17 (`TEST_DATABASE_URL`, `TEST_AMQP_URL`).
- Dependências: `amqplib` (e `@types/amqplib`) em `@metro/shared`; `ajv` como *devDependency* do `core-api`. O `@types/amqplib` entra na lista de dependências permitidas do `AGENTS.md` no PR desta spec, e a aprovação do PR é a autorização da equipa (como o `@types/pg` no PR #17; R-16). `uuid`, `zod`, `pg` e `node-pg-migrate` vêm da plataforma do Core.
- Migrações: duas, com nome com *timestamp*, compatíveis com a versão anterior (só acrescentam tabelas).
