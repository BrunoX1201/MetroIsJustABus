# Tarefas — Subscrições e notificações (`notifications`)

**Requisitos do projeto cobertos:** FR-19, FR-20, FR-21; NFR-1; NFR-3 (eventos) · **Estado:** PL6, 2026-12-07; decisões da revisão aplicadas a 2026-12-09 e decisões da equipa (FD-04, FD-06) a 2026-12-10. Nada disto está implementado.
Referências: `requirements.md` (REQ-NOT, AC, FD, OQ) e `design.md` (DD) desta pasta; contrato do evento (`backend/contracts/events/`, PR #18 e PR #35); ADR-0003, ADR-0005, ADR-0008 (aceites, PR #33).

Regras para quem executa, humano ou agente (princípios 18 a 23): uma tarefa por *commit*/PR pequeno; Conventional Commits (`feat(notification-service): …`) e *trailer* `Agent-Session`; testes primeiro, com a falha inicial em `validation.md`; não alterar AC nem testes para "passar"; conclusão verificada por comando executado; nenhuma tarefa de código antes de TASK-NOT-01 e dos ADR aceites.

**Alvo mínimo:** AC-01, AC-06, AC-07, AC-09, AC-14 e AC-15 (serviço) e AC-16 (teste "Notificação" da §9.1, em dev; conta as notificações pela caixa). Para isso: TASK-NOT-01 a TASK-NOT-06, TASK-NOT-08 a TASK-NOT-11, TASK-NOT-13 e TASK-NOT-14. TASK-NOT-07 (preferências, REQ-NOT-03 Should) fica fora: o consumidor lê a tabela `notification_preferences` criada pela migração e não precisa da rota HTTP (R-07).

## Cobertura

| Requisito | Tarefas de implementação | Tarefas de validação |
|---|---|---|
| REQ-NOT-01 | TASK-NOT-06 | TASK-NOT-05 (AC-01, AC-02, AC-18, AC-25, AC-26, AC-27) |
| REQ-NOT-02 | TASK-NOT-06 | TASK-NOT-05 (AC-03, AC-04, AC-24, AC-25, AC-27) |
| REQ-NOT-03 | TASK-NOT-07 | TASK-NOT-05 (AC-12, AC-23) |
| REQ-NOT-04 | TASK-NOT-03, TASK-NOT-06, TASK-NOT-07, TASK-NOT-10 | TASK-NOT-05 (AC-05, AC-26) |
| REQ-NOT-05 | TASK-NOT-09 | TASK-NOT-05 (AC-06..AC-08, AC-11, AC-19, AC-20) |
| REQ-NOT-06 | TASK-NOT-09 | TASK-NOT-05 (AC-09, AC-10, AC-20) |
| REQ-NOT-07 | TASK-NOT-08, TASK-NOT-09 | TASK-NOT-05 (AC-13, AC-14, AC-21, AC-22) |
| REQ-NOT-08 | TASK-NOT-10 | TASK-NOT-05 (AC-15, AC-23) |
| REQ-NOT-09 | TASK-NOT-11 | TASK-NOT-13 (AC-16) |
| REQ-NOT-10 | TASK-NOT-12 | TASK-NOT-13 (AC-17) |
| REQ-NOT-11 | TASK-NOT-16 | TASK-NOT-16 (AC-28, AC-29) |

## Ordem e dependências

```
NOT-01 ─► NOT-02 ─► NOT-03 ─► NOT-04 ─► NOT-05 ─┬─► NOT-06 ─► NOT-07
                                                └─► NOT-08 ─► NOT-09 ─┬─► NOT-10 ─► NOT-12 ─► NOT-13
                                                                      └─► NOT-11 ─────────────► NOT-13
NOT-14 (contínua)      NOT-15 (Could, depois de NOT-10)
```

NOT-12 depende também de NOT-06 e NOT-07 (as rotas que a página "Alertas" usa). NOT-09 não depende de NOT-07 (R-07).

## Lista

| ID | Tarefa | Requisitos / AC | Área | Depende de | Concluída quando… |
|---|---|---|---|---|---|
| TASK-NOT-01 | **Confirmar decisões (humano).** O Miguel confirma ou corrige FD-01 a FD-10 (OQ-1) e decide os findings; o revisor (Gonçalo) confirma as FD e decide as DD-01 a DD-07 em `review.md`; a equipa decide a FD-06 (OQ-5). | Todos | `.ai/sdd/specs/notifications/` | — | Cada FD, DD e finding tem decisão humana registada. **Concluída a 2026-12-10:** FD e findings decididos pelo Miguel (2026-12-09); FD-04 e FD-06 decididas pela equipa e FD/DD confirmadas pelo revisor na revisão do PR #34 (2026-12-10). |
| TASK-NOT-02 | **Contrato OpenAPI** dos 6 *endpoints* de `design.md` §4, incluindo o cabeçalho `Idempotency-Key` no `POST /subscriptions`, o `Idempotency-Replayed` na repetição e os dois `409` (`already-subscribed`, `idempotency-key-reused`). | REQ-NOT-01..04, 08 | `backend/contracts/openapi/notification-service.yaml` | NOT-01 | `npx @redocly/cli lint` passa e um humano o reviu contra `requirements.md`. |
| TASK-NOT-03 | **Infraestrutura do serviço** (DD-01): `config.ts` que falha sem variáveis, pool com `withTransaction`, `node-pg-migrate`, Problem Details, `requireRole('passenger')`. Testes de integração ativados (como o PR #17 fez no Core). | REQ-NOT-04, 07 | `backend/notification-service` | NOT-01; PR #17 e contrato `auth-token.md` (ambos em `main`) | `npm run typecheck`, `lint` e `test --workspace backend/notification-service` passam; arrancar sem `DATABASE_URL` termina com mensagem clara. |
| TASK-NOT-04 | **Migração** `<timestamp>_notifications.sql` (design §3). | REQ-NOT-01..08 | `backend/notification-service/migrations/` | NOT-03 | Numa BD vazia cria as 4 tabelas; um teste confirma as restrições únicas (`subscriptions`: chave de idempotência e alvo ativo; `notifications`: evento e passageiro). |
| TASK-NOT-05 | **Testes de aceitação primeiro (vermelho).** Um `test()` por AC (AC-01..AC-15 e AC-18..AC-27), nome `should … when … (AC-xx)`, com PostgreSQL e RabbitMQ reais e os exemplos do contrato do evento. | AC-01..AC-15, AC-18..AC-27 | `backend/notification-service/test/integration/` | NOT-04 | Testes revistos por um humano e executados: falham por asserção, não por ambiente. Saída em `validation.md`. |
| TASK-NOT-06 | **Subscrições:** `POST`, `GET`, `DELETE` com `zod` *strict*, `Idempotency-Key` com `request_hash` e `409 already-subscribed` para alvo já ativo (FD-04, DD-02), cancelamento por `cancelled_at` (FD-05), `404` para alheias ou já canceladas, `503` com `Retry-After`. | REQ-NOT-01, 02, 04; AC-01..AC-05, AC-18, AC-24..AC-27 | `modules/subscriptions` | NOT-05 | AC-01 a AC-05 e AC-24 a AC-27 passam (AC-04 e AC-18 completos depois de NOT-09). |
| TASK-NOT-07 | **Preferências:** `GET` (omissão = tudo ligado) e `PUT`. | REQ-NOT-03; AC-12, AC-23 | `modules/preferences` | NOT-06 | A parte HTTP de AC-12 e AC-23 passa (a parte do evento de AC-12 depois de NOT-09). |
| TASK-NOT-08 | **Esquemas do evento em `zod` não estrito** (DD-03) e teste de contrato `zod` vs cópia tolerante do schema (`ajv`) com os 5 exemplos (o `extra-field` é aceite) e as variações inválidas do contrato, exceto "campo a mais". | REQ-NOT-07; AC-13, AC-21 | `modules/disruption-events/event.schemas.ts` | NOT-05 | O teste de contrato passa; mudar um schema sem mudar o `zod` faz o teste falhar. |
| TASK-NOT-09 | **Consumidor:** topologia (fila, *binding*, *dead-letter* com `x-dead-letter-routing-key`, design §5), *lock* por perturbação, deduplicação, versão, seleção dos destinatários só por `affected` (FD-06, FD-07), textos (DD-06), classificação dos erros e tentativas (FD-10, DD-05). Usa `consume()` de `@metro/shared/events` (resultado `ack` / `retry(delayMs)` / `deadLetter(reason)`). Logs com `eventId`, `disruptionId` e `correlationId` (NFR-6). | REQ-NOT-05, 06, 07; NFR-6; AC-04, AC-06..AC-14, AC-18..AC-22 | `modules/disruption-events` | NOT-04, NOT-05, NOT-08; `disruptions` TASK-DIS-04; **ADR-0003, ADR-0005, ADR-0008** aceites | AC-06 a AC-14 e AC-18 a AC-22 passam; AC-09 e AC-10 passam em 20 execuções seguidas; os logs de um evento processado têm os três IDs (verificado e registado em `validation.md`). |
| TASK-NOT-10 | **Caixa:** `GET /v1/notifications` com cursor. **No alvo mínimo** (é o canal, DV-08, e AC-16 conta por ela). | REQ-NOT-08; AC-15, AC-23 | `modules/notifications` | NOT-09 | AC-15 e a parte da caixa de AC-23 passam. |
| TASK-NOT-11 | **Configuração e deployment:** variáveis no `compose.yaml` e `scripts/dev.mjs`; migrações no `backend/Dockerfile`; consumidor a arrancar com o serviço. Pedir ao Gonçalo a rota Nginx P-5. | REQ-NOT-09 | `compose.yaml`, `scripts/`, `backend/Dockerfile` | NOT-09 | `npm run dev` arranca o serviço com o consumidor; `container-smoke` passa no PR. |
| TASK-NOT-12 | **Web:** página "Alertas" (subscrições com nomes obtidos da API da rede, preferências, caixa) e botão "Subscrever" nas páginas de linha, paragem e viagem, que gera uma `Idempotency-Key` por clique e mostra "Já subscrito" no `409 already-subscribed`; com o serviço em baixo, a página e o botão mostram um erro e o resto da página funciona. | REQ-NOT-10; AC-16 (parte web), AC-17 | `frontend/src` | NOT-06, NOT-07, NOT-10; login (`accounts-access`); P-5; páginas de `network-consultation` | AC-17 verificado (NOT-13). |
| TASK-NOT-13 | **Teste de sistema NFR-1** (`scripts/e2e/notifications-nfr1.mjs`, AC-16, contando pela caixa) e verificação manual da parte web de AC-16 e de AC-17. | REQ-NOT-09, 10; AC-16, AC-17 | `scripts/e2e/` | NOT-10, NOT-11; `disruptions` (registo e *relay*); `ticket-validation` (validação); P-4 | O script passa em dev, com o comando e o resultado registados em `validation.md`. |
| TASK-NOT-14 | **Evidência (PL7):** `validation.md`. | Todos | `.ai/sdd/specs/notifications/validation.md` | Contínua | Todos os "Pass" correspondem a comandos executados. |
| TASK-NOT-15 | *(Could)* Marcar como lida; email (Mailpit); aviso "Já não é afetado" a quem só está em `previousAffected` numa alteração (FD-06; precisa de votação da equipa, princípio 22). | DV-08 (extra); FD-06 | — | NOT-10 | Só se sobrar tempo. |
| TASK-NOT-16 | **`/worker-health` e drenagem do consumidor** (ADR-0014): `isReady()`, rota no `createApp`, interrupção da espera de nova tentativa no `stop()` do `consume()`, limite de 30 s no `index.ts`. O bloqueio no Nginx e no *smoke* entra depois do #67. | REQ-NOT-11; AC-28, AC-29; DD-08 | `modules/disruption-events`, `app.ts`, `index.ts`, `@metro/shared/events` | NOT-09 | AC-28 e AC-29 passam; o *healthcheck* do `notification-worker` (#65) passa num ensaio. |

## Tarefas bloqueadas ou condicionadas

- **TASK-NOT-09:** precisa de `@metro/shared/events` com o `consume()` de resultado `ack` / `retry` / `deadLetter` (`disruptions` TASK-DIS-04). Os ADR-0003, 0005 e 0008 já estão aceites (PR #33).
- **TASK-NOT-12:** precisa do login web, da rota P-5 e das páginas de linha, paragem e viagem.
- **TASK-NOT-13:** precisa de `disruptions` (registo e *relay*) e de `ticket-validation` em dev, e do P-4 para correr no pipeline.
