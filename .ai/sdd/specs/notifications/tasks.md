# Tarefas — Subscrições e notificações (`notifications`)

**Requisitos do projeto cobertos:** FR-19, FR-20, FR-21; NFR-1; NFR-3 (eventos) · **Estado:** PL6, 2026-12-07. Nada disto está implementado.
Referências: `requirements.md` (REQ-NOT, AC, FD, OQ) e `design.md` (DD) desta pasta; contrato do evento (`backend/contracts/events/`, PR #18); ADR-0003, ADR-0005, ADR-0008.

Regras para quem executa, humano ou agente (princípios 18 a 23): uma tarefa por *commit*/PR pequeno; Conventional Commits (`feat(notification-service): …`) e *trailer* `Agent-Session`; testes primeiro, com a falha inicial em `validation.md`; não alterar AC nem testes para "passar"; conclusão verificada por comando executado; nenhuma tarefa de código antes de TASK-NOT-01 e dos ADR aceites.

**Alvo mínimo:** AC-01, AC-06, AC-07, AC-09 e AC-14 (serviço) e AC-16 (teste "Notificação" da §9.1, em dev). Para isso: TASK-NOT-01 a TASK-NOT-06, TASK-NOT-08, TASK-NOT-09, TASK-NOT-11, TASK-NOT-13 e TASK-NOT-14.

## Cobertura

| Requisito | Tarefas de implementação | Tarefas de validação |
|---|---|---|
| REQ-NOT-01 | TASK-NOT-06 | TASK-NOT-05 (AC-01, AC-02) |
| REQ-NOT-02 | TASK-NOT-06 | TASK-NOT-05 (AC-03, AC-04) |
| REQ-NOT-03 | TASK-NOT-07 | TASK-NOT-05 (AC-12) |
| REQ-NOT-04 | TASK-NOT-06 | TASK-NOT-05 (AC-05) |
| REQ-NOT-05 | TASK-NOT-09 | TASK-NOT-05 (AC-06..AC-08, AC-11) |
| REQ-NOT-06 | TASK-NOT-09 | TASK-NOT-05 (AC-09, AC-10) |
| REQ-NOT-07 | TASK-NOT-08, TASK-NOT-09 | TASK-NOT-05 (AC-13, AC-14) |
| REQ-NOT-08 | TASK-NOT-10 | TASK-NOT-05 (AC-15) |
| REQ-NOT-09 | TASK-NOT-11 | TASK-NOT-13 (AC-16) |
| REQ-NOT-10 | TASK-NOT-12 | TASK-NOT-13 (AC-17) |

## Ordem e dependências

```
NOT-01 ─► NOT-02 ─► NOT-03 ─► NOT-04 ─► NOT-05 ─┬─► NOT-06 ─► NOT-07 ─► NOT-10 ─► NOT-12
                                                ├─► NOT-08 ─► NOT-09 ─────────────┘
                                                └─► NOT-11 ─► NOT-13
NOT-14 (contínua)      NOT-15 (Could)
```

## Lista

| ID | Tarefa | Requisitos / AC | Área | Depende de | Concluída quando… |
|---|---|---|---|---|---|
| TASK-NOT-01 | **Confirmar decisões (humano).** O Miguel confirma ou corrige FD-01 a FD-10 (OQ-1); o revisor (David) decide os findings e as DD-01 a DD-07 em `review.md`. | Todos | `.ai/sdd/specs/notifications/` | — | Cada FD, DD e finding tem decisão humana registada. |
| TASK-NOT-02 | **Contrato OpenAPI** dos 6 *endpoints* de `design.md` §4. | REQ-NOT-01..04, 08 | `backend/contracts/openapi/notification-service.yaml` | NOT-01 | `npx @redocly/cli lint` passa e um humano o reviu contra `requirements.md`. |
| TASK-NOT-03 | **Infraestrutura do serviço** (DD-01): `config.ts` que falha sem variáveis, pool com `withTransaction`, `node-pg-migrate`, Problem Details, `requireRole('passenger')`. Testes de integração ativados (como o PR #17 fez no Core). | REQ-NOT-04, 07 | `backend/notification-service` | NOT-01; PR #17; contrato `auth-token.md` | `npm run typecheck`, `lint` e `test --workspace backend/notification-service` passam; arrancar sem `DATABASE_URL` termina com mensagem clara. |
| TASK-NOT-04 | **Migração** `<timestamp>_notifications.sql` (design §3). | REQ-NOT-01..08 | `backend/notification-service/migrations/` | NOT-03 | Numa BD vazia cria as 4 tabelas; um teste confirma as duas restrições únicas. |
| TASK-NOT-05 | **Testes de aceitação primeiro (vermelho).** Um `test()` por AC (AC-01..AC-15), nome `should … when … (AC-xx)`, com PostgreSQL e RabbitMQ reais e os exemplos do contrato do evento. | AC-01..AC-15 | `backend/notification-service/test/integration/` | NOT-04 | Testes revistos por um humano e executados: falham por asserção, não por ambiente. Saída em `validation.md`. |
| TASK-NOT-06 | **Subscrições:** `POST`, `GET`, `DELETE` com `zod` *strict*, idempotência pela restrição única (DD-02), `404` para alheias. | REQ-NOT-01, 02, 04; AC-01..AC-05 | `modules/subscriptions` | NOT-05 | AC-01 a AC-05 passam (AC-04 completo depois de NOT-09). |
| TASK-NOT-07 | **Preferências:** `GET` (omissão = tudo ligado) e `PUT`. | REQ-NOT-03; AC-12 | `modules/preferences` | NOT-06 | A parte HTTP de AC-12 passa (a parte do evento depois de NOT-09). |
| TASK-NOT-08 | **Esquemas do evento em `zod`** (DD-03) e teste de contrato `zod` vs `ajv` com os exemplos e as variações inválidas do contrato. | REQ-NOT-07; AC-13 | `modules/disruption-events/event.schemas.ts` | NOT-05 | O teste de contrato passa; mudar um schema sem mudar o `zod` faz o teste falhar. |
| TASK-NOT-09 | **Consumidor:** topologia (fila, *binding*, *dead-letter*), *lock* por perturbação, deduplicação, versão, seleção dos destinatários (FD-06, FD-07), textos (DD-06), *nack* com atraso (DD-05). Usa `consume()` de `@metro/shared/events`. | REQ-NOT-05, 06, 07; AC-04, AC-06..AC-14 | `modules/disruption-events` | NOT-07, NOT-08; `disruptions` TASK-DIS-04; **ADR-0003, ADR-0005, ADR-0008** aceites | AC-06 a AC-14 passam; AC-09 e AC-10 passam em 20 execuções seguidas. |
| TASK-NOT-10 | **Caixa:** `GET /v1/notifications` com cursor. | REQ-NOT-08; AC-15 | `modules/notifications` | NOT-09 | AC-15 passa. |
| TASK-NOT-11 | **Configuração e deployment:** variáveis no `compose.yaml` e `scripts/dev.mjs`; migrações no `backend/Dockerfile`; consumidor a arrancar com o serviço. Pedir ao Gonçalo a rota Nginx P-5. | REQ-NOT-09 | `compose.yaml`, `scripts/`, `backend/Dockerfile` | NOT-09 | `npm run dev` arranca o serviço com o consumidor; `container-smoke` passa no PR. |
| TASK-NOT-12 | **Web:** página "Alertas" (subscrições com nomes obtidos da API da rede, preferências, caixa) e botão "Subscrever" nas páginas de linha, paragem e viagem. | REQ-NOT-10; AC-17 | `frontend/src` | NOT-10; login (`accounts-access`); P-5; páginas de `network-consultation` | AC-17 verificado (NOT-13). |
| TASK-NOT-13 | **Teste de sistema NFR-1** (`scripts/e2e/notifications-nfr1.mjs`, AC-16) e verificação de AC-17. | REQ-NOT-09, 10; AC-16, AC-17 | `scripts/e2e/` | NOT-11; `disruptions` (registo e *relay*); `ticket-validation` (validação); P-4 | O script passa em dev, com o comando e o resultado registados em `validation.md`. |
| TASK-NOT-14 | **Evidência (PL7):** `validation.md`. | Todos | `.ai/sdd/specs/notifications/validation.md` | Contínua | Todos os "Pass" correspondem a comandos executados. |
| TASK-NOT-15 | *(Could)* Marcar como lida; email (Mailpit). | DV-08 (extra) | — | NOT-10 | Só se sobrar tempo. |

## Tarefas bloqueadas ou condicionadas

- **TASK-NOT-01:** as FD foram escritas sem a confirmação do passo 1 (OQ-1); se o Miguel mudar FD-06 ou FD-07, muda a consulta de §5 e os AC-11 e AC-04.
- **TASK-NOT-03:** precisa do PR #17 e do contrato `auth-token.md` (Bruno).
- **TASK-NOT-09:** precisa de `@metro/shared/events` (`disruptions` TASK-DIS-04) e dos ADR-0003, 0005 e 0008 aceites (branch `docs/adr-messaging`).
- **TASK-NOT-12:** precisa do login web, da rota P-5 e das páginas de linha, paragem e viagem.
- **TASK-NOT-13:** precisa de `disruptions` (registo e *relay*) e de `ticket-validation` em dev, e do P-4 para correr no pipeline.
