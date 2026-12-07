# Design preliminar — Subscrições e notificações (`notifications`)

**Requisitos do projeto cobertos:** FR-19, FR-20, FR-21; NFR-1; NFR-3 (eventos) · **Estado:** preliminar (PL6) · 2026-12-07
Deriva de `requirements.md` desta pasta (FD-01 a FD-10 ainda **propostas**, OQ-1), de `.ai/steering/`, do contrato do evento (`backend/contracts/events/`, PR #18) e dos ADR-0003, ADR-0005 e ADR-0008 (branch `docs/adr-messaging`). Decisões novas de desenho: **DD-xx**.

## 1. Mapeamento requisito → design

| Requisito | Elemento de design |
|---|---|
| REQ-NOT-01, 02 | §4 `/v1/subscriptions`; §3 `subscriptions` |
| REQ-NOT-03 | §4 `/v1/preferences`; §3 `notification_preferences` |
| REQ-NOT-04 | §2 `requireRole('passenger')`; esquemas `zod` *strict* |
| REQ-NOT-05 | §5 consumidor: seleção dos destinatários; §3 `UNIQUE (event_id, passenger_id)` |
| REQ-NOT-06 | §5 `processed_events`; verificação de versão com *lock* por perturbação (DD-04) |
| REQ-NOT-07 | §5 validação do evento (DD-03), *dead-letter*, transação única, *nack* com atraso (DD-05) |
| REQ-NOT-08 | §4 `GET /v1/notifications`; §6 textos (DD-06) |
| REQ-NOT-09 | ADR-0008; §8 teste de sistema |
| REQ-NOT-10 | §2 `frontend` (página "Alertas", botão "Subscrever") |

## 2. Componentes e responsabilidades

| Componente | Responsabilidade | Alteração |
|---|---|---|
| `notification-service`, módulos `subscriptions`, `preferences`, `notifications` | API do passageiro: subscrições, preferências, caixa. | Novo |
| `notification-service`, módulo `disruption-events` | Consumidor de `disruption.*`: valida, deduplica, verifica a versão, escolhe destinatários, escreve as notificações. | Novo |
| `notification-service`, `infra` | `config.ts`, pool `pg` com `withTransaction`, migrações `node-pg-migrate`, Problem Details, arranque do consumidor. | Novo (DD-01) |
| `@metro/shared/events` | `consume()` com *ack* manual e *dead-letter* (criado em `disruptions` TASK-DIS-04). | Usado |
| `@metro/shared/auth` | `requireRole('passenger')`, `signTestToken` (contrato `auth-token.md`). | Usado |
| PostgreSQL `metro_notifications` | Tabelas de §3. | Novo esquema |
| RabbitMQ | Fila do serviço ligada a `metro.events` com `disruption.*`, e a sua *dead-letter*. | Nova fila |
| Nginx (`frontend/nginx.conf`) e proxy Vite | `/api/notifications/*` → `notification-service`, retirando o prefixo (plataforma P-5). | Alterado (Gonçalo) |
| `frontend` | Página "Alertas"; botão "Subscrever" nas páginas de linha, paragem e viagem (que são de `network-consultation`). | Novo / alterado |
| `core-api` | Nenhuma: não é chamado nem chama este serviço (ADR-0008). | Nenhuma |

Estrutura prevista:

```
backend/notification-service/src/
  app.ts, index.ts, config.ts
  infra/db.ts, infra/migrate.ts, http/problem.ts
  modules/subscriptions/{routes,service,repository,schemas}.ts
  modules/preferences/{routes,service,repository,schemas}.ts
  modules/notifications/{routes,service,repository,schemas}.ts
  modules/disruption-events/
    event.schemas.ts          # zod a espelhar os JSON Schema v1 (DD-03)
    consumer.ts               # topologia + handler
    recipients.repository.ts  # SQL de seleção (§5)
    message-text.ts           # título e texto (DD-06), função pura
    message-text.test.ts
backend/notification-service/migrations/<timestamp>_notifications.sql
backend/notification-service/test/integration/
  subscriptions.acceptance.test.ts   # AC-01..AC-05, AC-12, AC-15
  disruption-events.consumer.test.ts # AC-06..AC-11, AC-13, AC-14
  event-schemas.contract.test.ts     # zod vs JSON Schema (ajv) com os exemplos do contrato
backend/contracts/openapi/notification-service.yaml
scripts/e2e/notifications-nfr1.mjs   # AC-16
```

## 3. Entidades e dados (`metro_notifications`)

```sql
-- subscriptions (FD-02..FD-05)
id uuid PK, passenger_id uuid NOT NULL,
target_type text NOT NULL CHECK (target_type IN ('line','stop','trip')),
target_id uuid NOT NULL,
created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL,
UNIQUE (passenger_id, target_type, target_id),
INDEX (target_type, target_id)

-- notification_preferences (DV-08): ausência de linha = tudo ligado
id uuid PK, passenger_id uuid NOT NULL UNIQUE,
delay boolean NOT NULL, cancellation boolean NOT NULL, diversion boolean NOT NULL, closure boolean NOT NULL,
created_at, updated_at

-- processed_events (ADR-0005, princípio 8): nunca apagada
event_id uuid PK, event_type text NOT NULL, disruption_id uuid NOT NULL, version integer NOT NULL,
outcome text NOT NULL CHECK (outcome IN ('notified','stale')),
processed_at timestamptz NOT NULL, created_at, updated_at,
INDEX (disruption_id, version)

-- notifications (FR-21, DV-08): nunca apagada
id uuid PK, passenger_id uuid NOT NULL, event_id uuid NOT NULL,
disruption_id uuid NOT NULL, event_type text NOT NULL, disruption_type text NOT NULL, version integer NOT NULL,
title text NOT NULL, body text NOT NULL,
created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL,
UNIQUE (event_id, passenger_id),
INDEX (passenger_id, created_at DESC, id DESC)
```

Sem chaves estrangeiras para contas nem rede: essas tabelas estão noutras bases (princípio 1). `passenger_id` vem sempre do `sub` do token.

## 4. Interfaces e interações

| Interação | Tipo | Contrato | Falhas relevantes |
|---|---|---|---|
| `POST/GET /v1/subscriptions`, `DELETE /v1/subscriptions/{id}` | HTTP síncrono (web → serviço) | `backend/contracts/openapi/notification-service.yaml` (TASK-NOT-02) | `400`, `401`, `403`, `404`, `503` |
| `GET/PUT /v1/preferences` | HTTP síncrono | idem | `400`, `401`, `403`, `503` |
| `GET /v1/notifications?limit=&cursor=` | HTTP síncrono | idem | `400`, `401`, `403`, `503` |
| `disruption.registered/updated/ended` v1 | Evento RabbitMQ (Core → serviço) | `backend/contracts/events/` | Duplicados, ordem trocada, evento inválido, BD indisponível |

```jsonc
// POST /api/notifications/v1/subscriptions  (Bearer passenger)
{ "targetType": "line", "targetId": "…" }
// 201 (nova) ou 200 (já existia)
{ "id": "0193…", "targetType": "line", "targetId": "…", "createdAt": "…Z" }

// GET /api/notifications/v1/preferences  → 200
{ "delay": true, "cancellation": true, "diversion": true, "closure": true }
// PUT com os 4 campos obrigatórios → 200 com o mesmo corpo

// GET /api/notifications/v1/notifications?limit=20&cursor=…  → 200
{ "items": [ { "id": "…", "title": "Atraso de 15 min na linha U1",
               "body": "…", "disruptionId": "…", "disruptionType": "delay",
               "eventType": "disruption.updated", "version": 2, "createdAt": "…Z" } ],
  "nextCursor": null }
```

Cursor opaco em base64url de `(created_at, id)`, `limit` 1–100 (20 por omissão), como em `ticket-purchase`. Subscrições sem paginação (um passageiro tem poucas).

## 5. Fluxo do consumidor

```mermaid
sequenceDiagram
  participant R as RabbitMQ (fila do serviço)
  participant H as consumer.ts
  participant DB as PostgreSQL metro_notifications
  R->>H: mensagem (prefetch 1)
  H->>H: JSON + validação zod (DD-03)
  alt inválido
    H->>R: nack sem requeue → dead-letter
  else válido
    H->>DB: BEGIN; pg_advisory_xact_lock(hash(disruptionId))
    H->>DB: event_id já em processed_events?
    alt sim
      H->>DB: COMMIT
      H->>R: ack
    else não
      H->>DB: max(version) de processed_events para disruptionId
      alt version ≤ máximo
        H->>DB: INSERT processed_events (outcome 'stale'); COMMIT
        H->>R: ack
      else nova
        H->>DB: SELECT destinatários (abaixo)
        H->>DB: INSERT notifications … ON CONFLICT (event_id, passenger_id) DO NOTHING
        H->>DB: INSERT processed_events (outcome 'notified'); COMMIT
        H->>R: ack
      end
    end
  end
  Note over H,R: erro transitório → ROLLBACK, espera com backoff, nack com requeue (DD-05)
```

Seleção dos destinatários (FD-06, FD-07), uma consulta:

```sql
SELECT DISTINCT s.passenger_id
FROM subscriptions s
LEFT JOIN notification_preferences p ON p.passenger_id = s.passenger_id
WHERE ((s.target_type = 'line' AND s.target_id = ANY($lineIds))
    OR (s.target_type = 'stop' AND s.target_id = ANY($stopIds))
    OR (s.target_type = 'trip' AND s.target_id = ANY($tripIds)))
  AND COALESCE(<coluna da preferência do tipo>, true)
-- $lineIds/$stopIds/$tripIds = affected ∪ previousAffected (este só em updated)
```

A coluna da preferência é escolhida no código a partir de uma lista fechada (`delay`, `cancellation`, `diversion`, `closure`), nunca interpolada do evento sem validação.

Topologia, declarada pelo serviço ao arrancar o consumidor: fila durável `notification-service.disruption-events` ligada a `metro.events` com `disruption.*`, com `x-dead-letter-exchange = metro.dlx` (*direct*) e fila `notification-service.disruption-events.dlq`.

## 6. Decisões, alternativas e questões

| ID | Decisão | Alternativas consideradas | Porquê |
|---|---|---|---|
| DD-01 | Infraestrutura própria e mínima no `notification-service` (config, pool, migrações, Problem Details), com o mesmo padrão da plataforma do Core; se o David a puser em `@metro/shared`, reutiliza-se. | Esperar pela plataforma do Core; copiar o código do Core | Não ficar bloqueado; cada serviço tem a sua base (princípio 1). |
| DD-02 | Subscrição idempotente pela restrição única do alvo, sem `Idempotency-Key` (FD-04): `INSERT … ON CONFLICT DO NOTHING RETURNING` e, se não inseriu, lê a existente (`200`). | Exigir `Idempotency-Key` | A operação já é idempotente pelos dados; menos cabeçalhos para a web. |
| DD-03 | Validação do evento em *runtime* com `zod`, a espelhar o JSON Schema v1; um teste de contrato garante que o `zod` aceita os exemplos do contrato e recusa as mesmas variações inválidas que o `ajv` recusa. | `ajv` em *runtime* (só está autorizado como *devDependency*); não validar | O `ajv` não está autorizado em produção; o contrato continua a ser a fonte de verdade e o teste deteta divergências. |
| DD-04 | Deduplicação por `processed_events` e verificação de versão com `pg_advisory_xact_lock` por `disruptionId`, tudo na transação que grava as notificações. | Tabela com a última versão por perturbação; confiar na ordem da fila | Duas mensagens da mesma perturbação nunca são avaliadas em paralelo, mesmo com duas instâncias; uma só fonte de verdade para "processado". |
| DD-05 | Erro transitório: *rollback*, espera com *backoff* (1 s a 30 s) e *nack* com *requeue*; *prefetch* 1. Evento inválido: *nack* sem *requeue* → *dead-letter*. | *Requeue* imediato; filas de *retry* com TTL | Evita um ciclo rápido de reentregas sem acrescentar filas; suficiente para o volume do projeto. |
| DD-06 | Título e texto gerados por uma função pura (`message-text.ts`) a partir do evento: título por tipo e evento ("Atraso de 15 min na linha U1", "Atualização: …", "Terminou: …"); texto com o intervalo em hora de Lisboa, as paragens não servidas e a descrição; com mais de 3 alvos, "e mais N". | Gerar o texto na web a partir de campos estruturados | A caixa fica legível mesmo que a web mude; testável sem BD; os campos estruturados também são guardados. |
| DD-07 | Testes de integração com PostgreSQL e RabbitMQ reais (`TEST_DATABASE_URL`, `TEST_AMQP_URL`); AC-14 força a falha com um *trigger* temporário em `notifications`. | *Mocks* | Igual a `disruptions` DD-10/DD-12; PL7 pede código real. |

## 7. Falhas, segurança e consistência

| Situação | Comportamento | Requisito |
|---|---|---|
| Mesmo evento entregue duas vezes | O segundo encontra o `eventId` em `processed_events`: *ack* sem efeitos. | REQ-NOT-06, AC-09 |
| Eventos fora de ordem | Versão ≤ última processada → registado como `stale`, *ack* sem notificações. | REQ-NOT-06, AC-10 |
| Evento inválido | *Dead-letter*, sem registo. | REQ-NOT-07, AC-13 |
| BD indisponível ou falha a meio | *Rollback*; a mensagem volta à fila; nenhuma notificação parcial. | REQ-NOT-07, AC-14 |
| Serviço parado | Os eventos acumulam na fila durável; o Core e a web (exceto a página "Alertas") não são afetados. | REQ-NOT-09, ADR-0008 |
| Autorização | `requireRole('passenger')` em todas as rotas exceto `/health`; `passengerId` só do token; subscrição alheia → `404`. | REQ-NOT-02, REQ-NOT-04 |
| Dados pessoais | Só `passenger_id`; nenhum email nem nome. | NFR-5 |
| Rastreio | Logs do consumidor com `eventId`, `disruptionId` e `correlationId`. | NFR-6 |

## 8. Estratégia de verificação

| AC | Tipo de teste | Onde |
|---|---|---|
| AC-01..AC-05, AC-12, AC-15 | Integração HTTP com PostgreSQL real | `subscriptions.acceptance.test.ts` |
| AC-06..AC-11, AC-13, AC-14 | Integração com PostgreSQL e RabbitMQ reais: o teste publica em `metro.events` e espera pelo resultado com prazo | `disruption-events.consumer.test.ts` |
| Textos (DD-06) | Unitário | `message-text.test.ts` |
| Contrato do evento | `zod` vs `ajv` com os exemplos e as variações inválidas | `event-schemas.contract.test.ts` |
| AC-16 | Sistema em dev (`scripts/e2e/`, P-4): para o serviço com `docker compose stop`, consulta, valida, regista, repõe e conta | `scripts/e2e/notifications-nfr1.mjs` |
| AC-17 | Sistema (web) ou verificação manual registada em `validation.md` | idem |

## 9. Impacto em configuração, CI e deployment

- Variáveis do `notification-service`: `DATABASE_URL` (`metro_notifications`), `AMQP_URL`, `AUTH_JWT_SECRET` (contrato `auth-token.md`), `CONSUMER_ENABLED` (por omissão `true`; os testes HTTP desligam-no), `MIGRATE_ON_START` (como o Core).
- `compose.yaml` e `scripts/dev.mjs`: as mesmas variáveis; dependência de `postgres` e `rabbitmq` saudáveis.
- `backend/Dockerfile`: copiar `backend/notification-service/migrations/`.
- Nginx e proxy Vite: rota `/api/notifications/` (P-5).
- Dependências: `pg`, `node-pg-migrate`, `zod`, `uuid`, `amqplib` (via `@metro/shared`); `ajv` só como *devDependency*.
