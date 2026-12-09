# Tarefas — Aquisição de bilhetes (`ticket-purchase`)

**Estado:** PL6, 2026-11-24; atualizado a 2026-12-07 (TP-01 concluída; DV-01 em TP-04, TP-05 e TP-09) e a 2026-12-08 (TP-16, DV-19). São para executar no PL7. **Nada disto foi implementado no PL6.**
Referências: `requirements.md` (REQ-TP, AC, FD, OQ) e `design.md` (DD) desta pasta.

Regras para quem executa, humano ou agente (princípios 18 a 23):

- uma tarefa por *commit*/PR, com Conventional Commits (`feat(core-api): …`) e, se for um agente, o *trailer* `Agent-Session`;
- testes primeiro (TASK-TP-05) e falha registada em `validation.md` antes de implementar;
- não alterar critérios de aceitação nem testes para "passar"; qualquer correção de teste fica justificada em `validation.md`;
- a conclusão é sempre verificada por um comando executado, e não por uma afirmação do agente.

**Alvo mínimo do PL7:** completar **AC-02, AC-03 e AC-06** com PostgreSQL real. A API emite um bilhete, mostra-o na carteira do passageiro e devolve o mesmo resultado no retry. Dois pedidos simultâneos com a mesma chave emitem um só bilhete. Para demonstrar este fluxo, executar TP-01 a TP-08, a listagem de TP-09 e TP-10. Usar TP-13 para integrar o fluxo no pipeline e TP-15 para registar a evidência. O detalhe do bilhete, a verificação de paginação e os cenários TP-11 e TP-12 podem ser concluídos depois do mínimo. A integração web (TP-14) depende de FR-18.

## Ordem e dependências

```
TP-01 ─► TP-02 ─┐
  └────► TP-03 ─┴─► TP-04 ─► TP-05 ─┬─► TP-06 ─┐
                                    └─► TP-07 ─┴─► TP-08 ─┬─► TP-09 ─┐
                                                          ├─► TP-10 ─┴─► TP-13
                                                          ├─► TP-11
                                                          └─► TP-12
TP-14 (depende de TP-09 e FR-18)      TP-15 (contínua, fecha o PL7)
TP-16 (depende de TP-04 e TP-05; necessária para `ticket-validation`)
```

## Lista

| ID | Tarefa | Requisitos / AC | Área | Depende de | Concluída quando… |
|---|---|---|---|---|---|
| TASK-TP-01 | **Confirmar decisões (humano).** A equipa revê FD-01 a FD-08 e DD-01 a DD-07 e regista em `review.md` aceitar, rejeitar ou adiar. | Todos | `.ai/sdd/specs/ticket-purchase/` | — | Todas as FD/DD têm decisão humana registada em `review.md` §1. |
| TASK-TP-02 | **Contrato OpenAPI** (contract-first, princípio 4): os 4 endpoints de `design.md` §3, com esquemas, cabeçalhos (`Idempotency-Key`, `Idempotency-Replayed`, `Retry-After`) e respostas Problem Details, acrescentados ao OpenAPI partilhado do Core (`backend/contracts/README.md`). | REQ-TP-01…09 | `backend/contracts/openapi/core-api.yaml` | TP-01 | O ficheiro passa num *linter* OpenAPI (ex.: `npx @redocly/cli lint`) e foi revisto por um humano contra `requirements.md`. |
| TASK-TP-03 | **Infraestrutura do `core-api`**: dependências (`pg`, `node-pg-migrate`, `jose`, `uuid`, `zod`); `config.ts`, que falha se faltar uma variável; `infra/db.ts` com `withTransaction`, *timeouts* e `isConnectionError`; script `migrate`. Configurar o `test` para incluir `test/integration/**`. | REQ-TP-09; DD-04, DD-06 | `backend/core-api` | TP-01 | `npm run typecheck` e `npm run lint` passam; `node dist/index.js` sem `DATABASE_URL` termina com uma mensagem clara. |
| TASK-TP-04 | **Migração `001_ticketing.sql`** com as 3 tabelas, as restrições de `design.md` §2 (incluindo as colunas e as restrições do ciclo de vida da DV-01) e o *seed* FD-03. | REQ-TP-01, 03, 04, 10, 12; FD-03, FD-09 | `backend/core-api/migrations` | TP-02, TP-03 | Numa BD vazia (`docker compose up -d postgres`), `npm run migrate --workspace backend/core-api -- up` cria as tabelas e 3 tipos. Inserir duas aquisições com o mesmo `(passenger_id, idempotency_key)` falha com `unique_violation` (verificado por um teste). Gravar `status = 'expired'` falha com `check_violation` (FD-09). |
| TASK-TP-05 | **Testes de aceitação primeiro (vermelho).** Utilitários de teste: BD de teste com migração e `TRUNCATE` entre testes, e geração de JWT de teste. Testes executáveis para AC-01 a AC-10 e AC-13 a AC-16, um `test()` por AC, com o nome no formato `should … when …` e o ID AC no título. | AC-01…10, 13, 14, 15, 16 | `backend/core-api/test/integration/ticket-purchase.acceptance.test.ts` | TP-04 | Os testes são revistos por um humano (asserções contra os AC) e executados: falham por **asserção** (`404` em rotas inexistentes), não por erros de import ou de ambiente. Comando e saída registados em `validation.md`. |
| TASK-TP-06 | **Autenticação interina**: middleware `requirePassenger` (FD-04) com `jose`, HS256, que exige `sub` UUID e `exp`; papel diferente de `passenger` → `403`; *mapping* para `401`/`403` Problem Details. Testes unitários com token ausente, inválido, expirado e com outro papel. | REQ-TP-08; AC-08, AC-15 | `src/infra/auth.ts` | TP-05 | Os testes unitários de auth passam e AC-08 e AC-15 passam. |
| TASK-TP-07 | **Catálogo**: repositório e serviço `listTicketTypes`; rota pública `GET /v1/ticket-types`. | REQ-TP-01; AC-01 | `modules/tickets` | TP-05 | AC-01 passa. |
| TASK-TP-08 | **Aquisição idempotente**: esquemas `zod` (cabeçalho FD-08, corpo `strict`); hash canónico; transação de `design.md` §4; repetição com `Idempotency-Replayed`; `409`; `422`; montagem em `app.ts`. | REQ-TP-02…05, 08, 09, 10; AC-02, 03, 04, 05, 07, 09, 13, 14 | `modules/tickets`, `http/problem.ts` | TP-06, TP-07 | Passam AC-03, AC-04, AC-05, AC-07, AC-09, AC-13 e AC-14. Em AC-02 já é possível verificar o `201` e o registo da aquisição. O cenário completo fica verde com a listagem de TP-09. Um humano revê o SQL da transação. |
| TASK-TP-09 | **Carteira**: implementar primeiro `GET /v1/me/tickets` com o contrato de cursor. Implementar depois `GET /v1/me/tickets/{id}` com `404` para bilhetes alheios. As duas devolvem o estado efetivo e os campos do ciclo de vida (FD-09). | REQ-TP-07, REQ-TP-12; AC-02 (parte da consulta), AC-10, AC-16 | `modules/tickets` | TP-08 | A listagem completa AC-02 e confirma que a outra conta recebe uma lista vazia. A tarefa completa também cobre o detalhe de AC-10 e a paginação (25 bilhetes → 20 + `nextCursor`, depois 5 + `null`). AC-16 passa: o passe caducado aparece `expired` e a linha na base de dados continua `active`. |
| TASK-TP-10 | **Validar a concorrência**: executar o teste AC-06 de TP-05 contra PostgreSQL real, com dois pedidos em paralelo usando a mesma chave. | REQ-TP-06; AC-06 | `test/integration` | TP-08 | AC-06 passa em 20 execuções consecutivas (`--test-concurrency` / ciclo) sem falhas. |
| TASK-TP-11 | **Falha de BD** AC-12: apontar o pool para uma porta fechada (ou parar o contentor) → `503` + `Retry-After`; repor → a mesma chave conclui uma vez. Sem `sleep` fixo (convenções). | REQ-TP-09; AC-12 | `test/integration`, `infra/db.ts` | TP-08 | AC-12 passa e o pedido falhado termina em menos de 5 s (*timeout* de ligação de 2 s). |
| TASK-TP-12 | **Snapshot e versão** AC-11. | REQ-TP-03; AC-11 | `test/integration` | TP-08 | AC-11 passa. |
| TASK-TP-13 | **Integração com compose e CI**: variáveis do `core-api` em `compose.yaml` e `scripts/dev.mjs`; `MIGRATE_ON_START`; migrações copiadas no `backend/Dockerfile`; `services: postgres` + `TEST_DATABASE_URL` no `source-checks`; `AUTH_JWT_SECRET` obrigatório e sem valor por omissão (`.env.example`, segredo efémero por job em `container-smoke` e `verify-published-images`, segredo do ambiente `development` em `deploy-development`). | DD-04, DD-06; NFR-8 | `compose.yaml`, `scripts/`, `.github/workflows/pipeline.yml`, `backend/Dockerfile` | Listagem de TP-09, TP-10 | No PR passam `source-checks` (com os testes de integração) e `container-smoke`. Após a integração na `main`, `verify-published-images` arranca e valida as imagens publicadas, e `deploy-development` valida a mesma versão na VM. Registar em `validation.md` os links dos runs e o SHA validado. |
| TASK-TP-14 | **Frontend (bloqueada).** A vista "Bilhetes" passa a usar a API; a chave é gerada por intenção de compra e reutilizada no retry; a carteira vem de `/api/v1/me/tickets`. | REQ-TP-11 | `frontend/src` | TP-09, **OQ-5 / FR-18 (login)** | Desbloqueia quando existir login. Teste E2E (Playwright, planeado): comprar, perder a resposta (rede simulada) e repetir → 1 bilhete. |
| TASK-TP-15 | **Evidência (PL7)**: `validation.md` com âmbito, rastreabilidade, comandos e resultados reais, uso de IA, decisões humanas e limitações. | Todos | `.ai/sdd/specs/ticket-purchase/validation.md` | Contínua | O ficheiro segue o modelo do PL7 e todos os "Pass" correspondem a comandos efetivamente executados. |
| TASK-TP-16 | **Consumo na validação** (contrato `backend/contracts/tickets.md` §3): `ticketsService.consumeForValidation(tx, ticketId, at)` no módulo `tickets`, com `SELECT … FOR UPDATE` e as regras 1 a 7; testes unitários com relógio injetado (AC-17) e teste de integração de concorrência com PostgreSQL real (AC-18). | REQ-TP-13; AC-17, AC-18; FD-10 | `modules/tickets`, `test/integration` | TP-04, TP-05 | AC-17 e AC-18 passam; AC-18 em 20 execuções seguidas sem falhas. O João confirma que a assinatura serve ao `ticket-validation`. |

## Tarefas bloqueadas ou condicionadas

- **TASK-TP-14**: bloqueada por OQ-5 (não há emissão de tokens nem login). Não se cria um *endpoint* "dev token" sem decisão explícita da equipa, porque seria um risco de segurança se chegasse à produção.
- **TASK-TP-01**: concluída a 7 de dezembro (DV-14; `review.md` §1). Como a FD-04 (JWT interino) foi aceite, as tarefas TP-06 a TP-14 mantêm-se.
