# Design preliminar — Subscrições e notificações (`notifications`)

**Requisitos do projeto cobertos:** FR-19, FR-20, FR-21; NFR-1; NFR-3 (eventos) · **Estado:** preliminar (PL6) · 2026-12-07
Deriva de `requirements.md` desta pasta (FD-01 a FD-11 confirmadas; FD-04 e FD-06 decididas pela equipa a 2026-12-10), de `.ai/steering/`, do contrato do evento (`backend/contracts/events/`, PR #18 e PR #35) e dos ADR-0003, ADR-0005 e ADR-0008 (aceites, PR #33). DD-01 a DD-07 confirmadas pelo revisor a 2026-12-10 (`review.md`). Decisões novas de desenho: **DD-xx**.

## 1. Mapeamento requisito → design

| Requisito | Elemento de design |
|---|---|
| REQ-NOT-01, 02 | §4 `/v1/subscriptions` com `Idempotency-Key` (DD-02); §3 `subscriptions` |
| REQ-NOT-03 | §4 `/v1/preferences`; §3 `notification_preferences` |
| REQ-NOT-04 | §2 `requireRole('passenger')`; esquemas `zod` *strict* |
| REQ-NOT-05 | §5 consumidor: seleção dos destinatários; §3 `UNIQUE (event_id, passenger_id)` |
| REQ-NOT-06 | §5 `processed_events`; verificação de versão com *lock* por perturbação (DD-04) |
| REQ-NOT-07 | §5 validação tolerante do evento (DD-03), *dead-letter*, transação única, novas tentativas com atraso e limite (DD-05) |
| REQ-NOT-08 | §4 `GET /v1/notifications`; §6 textos (DD-06) |
| REQ-NOT-09 | ADR-0008; §8 teste de sistema |
| REQ-NOT-10 | §2 `frontend` (página "Alertas", botão "Subscrever") |

## 2. Componentes e responsabilidades

| Componente | Responsabilidade | Alteração |
|---|---|---|
| `notification-service`, módulos `subscriptions`, `preferences`, `notifications` | API do passageiro: subscrições, preferências, caixa. | Novo |
| `notification-service`, módulo `disruption-events` | Consumidor de `disruption.*`: valida, deduplica, verifica a versão, escolhe destinatários, escreve as notificações. | Novo |
| `notification-service`, `infra` | `config.ts`, pool `pg` com `withTransaction`, migrações `node-pg-migrate`, Problem Details, arranque do consumidor. | Novo (DD-01) |
| `@metro/shared/events` | `consume(queue, handler)` com *ack* manual: o *handler* devolve `ack`, `retry(delayMs)` ou `deadLetter(reason)` (criado em `disruptions` TASK-DIS-04). | Usado |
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
    event.schemas.ts          # zod não estrito a espelhar os JSON Schema v1 (DD-03)
    consumer.ts               # topologia + handler
    recipients.repository.ts  # SQL de seleção (§5)
    message-text.ts           # título e texto (DD-06), função pura
    message-text.test.ts
backend/notification-service/migrations/<timestamp>_notifications.sql
backend/notification-service/test/integration/
  subscriptions.acceptance.test.ts   # AC-01..AC-05, AC-12, AC-15, AC-18, AC-23..AC-27
  disruption-events.consumer.test.ts # AC-06..AC-11, AC-13, AC-14, AC-19..AC-22
  event-schemas.contract.test.ts     # zod vs cópia tolerante do JSON Schema (ajv) com os exemplos do contrato
backend/contracts/openapi/notification-service.yaml
scripts/e2e/notifications-nfr1.mjs   # AC-16
```

## 3. Entidades e dados (`metro_notifications`)

```sql
-- subscriptions (FD-02..FD-05): nunca apagada; cancelar preenche cancelled_at
id uuid PK, passenger_id uuid NOT NULL,
target_type text NOT NULL CHECK (target_type IN ('line','stop','trip')),
target_id uuid NOT NULL,
idempotency_key text NOT NULL, request_hash char(64) NOT NULL,   -- FD-04, DD-02
cancelled_at timestamptz NULL,
created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL,
UNIQUE (passenger_id, idempotency_key),
UNIQUE (passenger_id, target_type, target_id) WHERE cancelled_at IS NULL,
INDEX (target_type, target_id) WHERE cancelled_at IS NULL

-- notification_preferences (DV-08): ausência de linha = tudo ligado
id uuid PK, passenger_id uuid NOT NULL UNIQUE,
delay boolean NOT NULL, cancellation boolean NOT NULL, diversion boolean NOT NULL, closure boolean NOT NULL,
created_at, updated_at

-- processed_events (ADR-0005, princípio 8): nunca apagada
id uuid PK, event_id uuid NOT NULL UNIQUE, event_type text NOT NULL, disruption_id uuid NOT NULL, version integer NOT NULL,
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

Sem chaves estrangeiras para contas nem rede: essas tabelas estão noutras bases (princípio 1). `passenger_id` vem sempre do `sub` do token. `request_hash` é o SHA-256 do JSON canónico (chaves ordenadas) do corpo validado, como em `ticket-purchase`. A resposta original reconstrói-se a partir da própria linha (`id`, `targetType`, `targetId`, `createdAt`), por isso não é preciso guardar o corpo da resposta.

## 4. Interfaces e interações

| Interação | Tipo | Contrato | Falhas relevantes |
|---|---|---|---|
| `POST/GET /v1/subscriptions`, `DELETE /v1/subscriptions/{id}` (marca `cancelled_at`, FD-05) | HTTP síncrono (web → serviço) | `backend/contracts/openapi/notification-service.yaml` (TASK-NOT-02) | `400` (incluindo `Idempotency-Key` em falta ou inválida), `401`, `403`, `404`, `409 already-subscribed`, `409 idempotency-key-reused`, `503` com `Retry-After` |
| `GET/PUT /v1/preferences` | HTTP síncrono | idem | `400`, `401`, `403`, `503` |
| `GET /v1/notifications?limit=&cursor=` | HTTP síncrono | idem | `400`, `401`, `403`, `503` |
| `disruption.registered/updated/ended` v1 | Evento RabbitMQ (Core → serviço) | `backend/contracts/events/` | Duplicados, ordem trocada, evento inválido, BD indisponível |

```jsonc
// POST /api/notifications/v1/subscriptions  (Bearer passenger; Idempotency-Key: K1)
{ "targetType": "line", "targetId": "…" }
// 201; repetição com K1 e o mesmo corpo → 201 com o mesmo corpo + Idempotency-Replayed: true
{ "id": "0193…", "targetType": "line", "targetId": "…", "createdAt": "…Z" }
// K1 com outro corpo → 409 idempotency-key-reused
// chave nova, alvo já ativo para o passageiro → 409 already-subscribed (a web mostra "Já subscrito")
// sem Idempotency-Key, ou chave fora de 8–128 caracteres [A-Za-z0-9_-] → 400

// GET /api/notifications/v1/preferences  → 200
{ "delay": true, "cancellation": true, "diversion": true, "closure": true }
// PUT com os 4 campos obrigatórios → 200 com o mesmo corpo

// GET /api/notifications/v1/notifications?limit=20&cursor=…  → 200
{ "items": [ { "id": "…", "title": "Atualização: Atraso de 15 min na linha U1",
               "body": "…", "disruptionId": "…", "disruptionType": "delay",
               "eventType": "disruption.updated", "version": 2, "createdAt": "…Z" } ],
  "nextCursor": null }
```

Cursor opaco em base64url de `(created_at, id)`, `limit` 1–100 (20 por omissão), como em `ticket-purchase`. Subscrições sem paginação (um passageiro tem poucas), da mais antiga para a mais recente (`created_at`, `id`; decisão do Miguel, 10/12).

## 5. Fluxo do consumidor

```mermaid
sequenceDiagram
  participant R as RabbitMQ (fila do serviço)
  participant H as consumer.ts
  participant DB as PostgreSQL metro_notifications
  R->>H: mensagem (prefetch 1)
  H->>H: JSON + validação zod não estrita, eventType e schemaVersion conhecidos (DD-03)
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
  Note over H,R: erro → ROLLBACK; base indisponível → retry sem limite; outro erro → retry até 5 tentativas, depois dead-letter (DD-05)
```

Seleção dos destinatários (FD-06, FD-07), uma consulta:

```sql
SELECT DISTINCT s.passenger_id
FROM subscriptions s
LEFT JOIN notification_preferences p ON p.passenger_id = s.passenger_id
WHERE s.cancelled_at IS NULL
  AND ((s.target_type = 'line' AND s.target_id = ANY($lineIds))
    OR (s.target_type = 'stop' AND s.target_id = ANY($stopIds))
    OR (s.target_type = 'trip' AND s.target_id = ANY($tripIds)))
  AND COALESCE(<coluna da preferência do tipo>, true)
-- $lineIds/$stopIds/$tripIds = payload.affected; previousAffected não é usado (FD-06, DV-09)
```

A coluna da preferência é escolhida no código a partir de uma lista fechada (`delay`, `cancellation`, `diversion`, `closure`), nunca interpolada do evento sem validação.

Topologia, declarada pelo serviço ao arrancar o consumidor: fila durável `notification-service.disruption-events` ligada a `metro.events` com `disruption.*`, com `x-dead-letter-exchange = metro.dlx` (*direct*) e `x-dead-letter-routing-key = notification-service.disruption-events`; a fila durável `notification-service.disruption-events.dlq` está ligada a `metro.dlx` com essa mesma chave. Sem a `x-dead-letter-routing-key`, a mensagem rejeitada manteria a *routing key* original (`disruption.registered`, …) e não chegaria à DLQ (R-04).

Tratamento de erros (FD-10, DD-05): o *handler* classifica o resultado e devolve-o a `consume()`:

| Caso | Resultado do *handler* | O que `consume()` faz |
|---|---|---|
| Processado, repetido ou versão antiga | `ack` | *ack* |
| Evento inválido, `eventType` desconhecido, `schemaVersion` ≠ 1 | `deadLetter(reason)` | *nack* sem *requeue* (log com o motivo) |
| Base indisponível: erro de ligação do `pg` (`ECONNREFUSED`, `ECONNRESET`, `ETIMEDOUT`, falha ao obter ligação do *pool*) ou SQLSTATE da classe `08`, `57P01`/`57P02`/`57P03` ou `53300` (demasiadas ligações) | `retry(delayMs)`, sem limite | espera `delayMs` e faz *nack* com *requeue* |
| Outro erro, tentativa < 5 | `retry(delayMs)` | idem |
| Outro erro, 5.ª tentativa | `deadLetter(reason)` | *nack* sem *requeue* (log com o erro) |

As tentativas contam-se em memória, num mapa por `eventId` no processo do consumidor (o *requeue* só traz a *flag* `redelivered`). O mesmo contador dá a espera: 1, 2, 4, 8, 16 s, com máximo de 30 s. O limite de 5 é, por isso, um **limite operacional por execução do processo**, não uma garantia entre reinícios: um reinício do serviço repõe o contador a zero e a mensagem pode ser tentada mais vezes no total. Isto é aceitável porque o objetivo é não bloquear a fila com um erro determinista, não contar tentativas com exatidão. A entrada sai do mapa quando a mensagem é confirmada ou vai para a *dead-letter*.

## 6. Decisões, alternativas e questões

| ID | Decisão | Alternativas consideradas | Porquê |
|---|---|---|---|
| DD-01 | Infraestrutura própria e mínima no `notification-service` (config, pool, migrações, Problem Details), com o mesmo padrão da plataforma do Core; se o David a puser em `@metro/shared`, reutiliza-se. | Esperar pela plataforma do Core; copiar o código do Core | Não ficar bloqueado; cada serviço tem a sua base (princípio 1). |
| DD-02 | Subscrição com `Idempotency-Key` (FD-04), com o padrão de `ticket-purchase`, numa transação: (1) `SELECT` por (`passenger_id`, `idempotency_key`); se existe e o `request_hash` coincide → `201` com a resposta original (reconstruída da linha) e `Idempotency-Replayed: true`; se difere → `409 idempotency-key-reused`. (2) Se não existe, `INSERT … ON CONFLICT DO NOTHING RETURNING`; se não inseriu por causa do `UNIQUE` parcial do alvo ativo → `409 already-subscribed`; se não inseriu por causa do `UNIQUE (passenger_id, idempotency_key)` (pedido concorrente com a mesma chave) → volta a (1). A chave e o *hash* ficam como colunas de `subscriptions`, sem tabela à parte. | Chave natural (passageiro, tipo, alvo) sem `Idempotency-Key` e `200` na repetição (decisão de 2026-12-09, R-08); tabela própria para as chaves | Cumpre o princípio 7, as convenções e a D-08 sem exceção, por isso não precisa de ADR de exceção (princípio 21); um `POST` atrasado depois de um `DELETE` devolve a resposta original em vez de recriar a subscrição; um só padrão para o ADR-0009. Decisão da equipa a 2026-12-10 (PR #34). |
| DD-03 | Validação do evento em *runtime* com `zod` **não estrito** (descarta propriedades desconhecidas a todos os níveis), a espelhar o JSON Schema v1: campos obrigatórios, tipos, padrões e regras por tipo. `eventType` fora dos três conhecidos ou `schemaVersion` ≠ 1 → inválido. Um teste de contrato compara o `zod` com a **cópia tolerante** de cada schema (sem `additionalProperties: false`, `backend/contracts/events/README.md`, "Validação no consumidor") validada pelo `ajv`: os 5 exemplos são aceites pelos dois (incluindo `extra-field`) e as variações inválidas do contrato, exceto "campo a mais", são recusadas pelos dois. | `ajv` em *runtime* com a cópia tolerante, como o passo 1 do contrato descreve (só está autorizado como *devDependency*); `zod` estrito; não validar | O `ajv` não está autorizado em produção; o teste garante a equivalência com o contrato. O passo 1 de "Validação no consumidor" passa a admitir "um validador equivalente verificado no teste de contrato" (no PR ao contrato do evento). Decisão de 2026-12-09 (R-01). |
| DD-04 | Deduplicação por `processed_events` e verificação de versão com `pg_advisory_xact_lock` por `disruptionId`, tudo na transação que grava as notificações. | Tabela com a última versão por perturbação; confiar na ordem da fila | Duas mensagens da mesma perturbação nunca são avaliadas em paralelo, mesmo com duas instâncias; uma só fonte de verdade para "processado". |
| DD-05 | O consumidor só corre com `WORKERS=on` (ADR-0014). *Prefetch* 1. Base indisponível: *rollback*, espera com *backoff* (1 s a 30 s) e *nack* com *requeue*, sem limite. Outro erro num evento válido: o mesmo, até 5 tentativas contadas em memória por `eventId` (limite por execução do processo: um reinício recomeça a contagem, §5); depois *dead-letter* com o erro no log. Evento inválido: *nack* sem *requeue* → *dead-letter*. Ver a tabela de §5. | *Requeue* imediato; filas de *retry* com TTL; limite para todos os erros (uma falha longa da base mandaria eventos válidos para a *dead-letter*); fila *quorum* com `x-delivery-limit` (mesmo problema e muda a topologia) | Uma falha da base não perde eventos; um erro determinista não bloqueia a fila; sem filas extra. Decisão de 2026-12-09 (R-03). |
| DD-06 | Título e texto gerados por uma função pura (`message-text.ts`) a partir do evento, com os modelos da tabela abaixo; o mesmo texto para todos os destinatários do evento. | Gerar o texto na web a partir de campos estruturados | A caixa fica legível mesmo que a web mude; testável sem BD; os campos estruturados também são guardados. Modelos fixados a 2026-12-09 (R-10). |
| DD-07 | Testes de integração com PostgreSQL e RabbitMQ reais (`TEST_DATABASE_URL`, `TEST_AMQP_URL`); AC-14 e AC-22 forçam a falha com um *trigger* temporário em `notifications` (AC-14: `RAISE … USING ERRCODE = '57P03'`, tratado como base indisponível; AC-22: erro genérico, só para o `disruptionId` de `E_reg`). | *Mocks* | Igual a `disruptions` DD-10/DD-12; PL7 pede código real. |
| DD-08 | `/worker-health` (REQ-NOT-11) no `createApp`, a partir de `isReady()` do consumidor (`true` entre o registo do `consume` e a perda da ligação ou o `stop()`). Sem `WORKERS` → `503 {status:"workers_off"}`; não pronto → `503 {status:"not_ready"}`. O `consume()` partilhado passa a interromper a espera de nova tentativa no `stop()` e faz logo o *nack* com *requeue* (a espera de DD-05 só muda no fecho). No `SIGTERM`/`SIGINT` o `index.ts` pára o consumidor e o servidor, fecha o *pool* e sai; um temporizador de 25 s (abaixo dos 30 s do `docker stop -t 30`) força a saída com código 1. | RabbitMQ no `/ready` HTTP (rejeitada, revisão do #67); esperar até ao fim da espera (pode passar os 30 s do `docker stop`) | O *healthcheck* do `notification-worker` (#65) e o `docker stop -t 30` do *handoff* (ADR-0014). |

**Modelos de texto (DD-06).** Português europeu; datas e horas em hora de Lisboa, formato `dd/MM/yyyy HH:mm`.

| Parte | Modelo |
|---|---|
| Frase por tipo | `delay`: "Atraso de {delayMinutes} min {alvo}" · `cancellation`: "Cancelamento {alvo}" · `diversion`: "Desvio {alvo}" · `closure`: "Encerramento {alvo}" |
| `{alvo}` (etiquetas de `targets`) | linhas: "na linha U1" / "nas linhas U1, U2" (pelo `code`) · viagens: "na viagem das {hora de partida, HH:mm} para {finalDestination}" · paragens: "na paragem {name}" / "nas paragens A, B". Mais de 3 alvos: os 3 primeiros e "e mais N" (N conta todos os alvos, de todos os tipos). Várias viagens: "nas viagens das 08:15 para C, das 09:15 para D". Alvos de tipos diferentes: um grupo por tipo, pela ordem linhas, viagens, paragens, juntos com " e " ("na linha U1 e na viagem das 08:15 para C"); decidido a 2026-12-10 (revisão do PR #69). |
| Título | `registered`: "{frase}" · `updated`: "Atualização: {frase}" · `ended`: "Terminou: {frase}" |
| Texto | Intervalo: "De {startsAt} a {endsAt}." ou, sem `endsAt`, "A partir de {startsAt}."; em `ended`: "Terminou a {endedAt}." · Desvio: "Paragens não servidas: {nomes}." · Depois, a `description`. |

Exemplos com os exemplos do contrato: `E_reg` → "Atraso de 10 min na linha U1" / "De 09/12/2026 07:00 a 09/12/2026 10:00. Trânsito condicionado por obras."; `E_div` → "Desvio na viagem das 08:15 para Paragem Exemplo C" / "A partir de 09/12/2026 08:00. Paragens não servidas: Paragem Exemplo B. Rua cortada; a paragem Exemplo B não é servida."; `E_end` → "Terminou: Atraso de 15 min na linha U1" / "Terminou a 09/12/2026 09:30. Trânsito condicionado por obras."

## 7. Falhas, segurança e consistência

| Situação | Comportamento | Requisito |
|---|---|---|
| Subscrição repetida (resposta perdida, *retry*, `POST` atrasado depois de um `DELETE`) | Mesma `Idempotency-Key` e mesmo corpo → resposta original com `Idempotency-Replayed: true`, sem criar outra; outro corpo → `409 idempotency-key-reused`; chave nova para um alvo ativo → `409 already-subscribed`. | REQ-NOT-01, AC-02, AC-26, AC-27 |
| Mesmo evento entregue duas vezes | O segundo encontra o `eventId` em `processed_events`: *ack* sem efeitos. | REQ-NOT-06, AC-09 |
| Eventos fora de ordem | Versão ≤ última processada → registado como `stale`, *ack* sem notificações. | REQ-NOT-06, AC-10 |
| Evento inválido | *Dead-letter*, sem registo. | REQ-NOT-07, AC-13 |
| BD indisponível ou falha a meio | *Rollback*; a mensagem volta à fila com espera, sem limite; nenhuma notificação parcial. | REQ-NOT-07, AC-14 |
| Erro persistente num evento válido | Até 5 tentativas; depois *dead-letter* com o erro no log; a fila continua. | REQ-NOT-07, AC-22 |
| Evento com campos desconhecidos | Processado; os campos a mais são ignorados. | REQ-NOT-07, AC-21 |
| API com a BD indisponível | `503` com `Retry-After`. | AC-24 |
| Serviço parado | Os eventos acumulam na fila durável; o Core e a web (exceto a página "Alertas" e o botão "Subscrever", que mostram um erro) não são afetados. | REQ-NOT-09, ADR-0008, AC-16 |
| Autorização | `requireRole('passenger')` em todas as rotas exceto `/health`; `passengerId` só do token; subscrição alheia → `404`. | REQ-NOT-02, REQ-NOT-04 |
| Dados pessoais | Só `passenger_id`; nenhum email nem nome. | NFR-5 |
| Rastreio | Logs do consumidor com `eventId`, `disruptionId` e `correlationId`. | NFR-6 |

## 8. Estratégia de verificação

| AC | Tipo de teste | Onde |
|---|---|---|
| AC-01..AC-05, AC-12, AC-15, AC-18, AC-23..AC-27 | Integração HTTP com PostgreSQL real | `subscriptions.acceptance.test.ts` |
| AC-06..AC-11, AC-13, AC-14, AC-19..AC-22 | Integração com PostgreSQL e RabbitMQ reais: o teste publica em `metro.events` e espera pelo resultado com prazo | `disruption-events.consumer.test.ts` |
| Textos (DD-06) | Unitário | `message-text.test.ts` |
| Contrato do evento | `zod` vs cópia tolerante (`ajv`) com os exemplos e as variações inválidas | `event-schemas.contract.test.ts` |
| AC-16 | Sistema em dev (`scripts/e2e/`, P-4): para o serviço com `docker compose stop`, consulta, valida, regista, repõe e conta com `GET /api/notifications/v1/notifications` e o token de `P1`; a parte da web é verificação manual registada em `validation.md` | `scripts/e2e/notifications-nfr1.mjs` |
| NFR-6 | Verificação dos logs do consumidor (`eventId`, `disruptionId`, `correlationId`) num AC do consumidor, registada em `validation.md` | TASK-NOT-09 |
| AC-17 | Sistema (web) ou verificação manual registada em `validation.md` | idem |
| AC-28, AC-29 | AC-28: integração com PostgreSQL e RabbitMQ reais (consumidor) e HTTP pelo `createApp`; AC-29: `consume()` com RabbitMQ real (`@metro/shared`) | `worker-health.test.ts`, `events.integration.test.ts` |

## 9. Impacto em configuração, CI e deployment

- Variáveis do `notification-service`: `DATABASE_URL` (`metro_notifications`), `RABBITMQ_URL` (aceita `AMQP_URL` como alternativa), `AUTH_JWT_SECRET` (contrato `auth-token.md`), `WORKERS` (`on`|`off`, por omissão `on`; ADR-0014: em produção os contentores HTTP têm `off` e só os contentores de *worker* da cor ativa têm `on`). As migrações correm com `dist/migrate.js` como passo próprio, não no arranque (ADR-0010).
- `compose.yaml` e `scripts/dev.mjs`: as mesmas variáveis; dependência de `postgres` e `rabbitmq` saudáveis.
- `backend/Dockerfile`: copiar `backend/notification-service/migrations/`.
- Nginx e proxy Vite: rota `/api/notifications/` (P-5).
- Dependências: `pg`, `node-pg-migrate`, `zod`, `uuid`, `amqplib` (via `@metro/shared`); `ajv` só como *devDependency*.
