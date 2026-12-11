# Validação — Consulta da rede (`network-consultation`)

**Estado:** TASK-NET-01 documentada, TASK-NET-02 concluída por reutilização de testes existentes e TASK-NET-03 concluída por reutilização integral da fundação. Validação dos AC NET de ponta a ponta pendente.

## Âmbito e rastreabilidade

TASK-NET-01 regista a aprovação de Bruno em OQ-8 e verifica a alteração editorial do OpenAPI. A matriz em [tasks.md](tasks.md#cobertura) conserva 11 REQ, 22 AC e 22 tarefas. Os critérios de implementação serão verificados nas tarefas respetivas.

## Evidência de execução

| Comando ou verificação | Resultado |
|---|---|
| Redocly 2.89.0 CLI, `lint backend/contracts/openapi/core-api.yaml` | Código 0. Cinco avisos sobre ausência de resposta 4xx em `/metrics`, `/ready`, `/v1/ticket-types`, `/v1/lines` e `/v1/stops`. |
| Redocly `bundle` para JSON temporário e `jsonschema 4.25.1` | Passaram os meta-schemas oficiais OpenAPI 3.1 `schema/2025-11-23` e `schema-base/2025-11-23`, usando as referências oficiais. |
| Comparação estrutural dos dois bundles, antes e depois | A única diferença foi em seis `description` de erros NET. Operações, schemas, códigos e exemplos preservados. |
| Verificação documental e `git diff --check` | IDs, cobertura REQ/AC/TASK, referências locais e grafo sem ciclos verificados. CSV com 18 colunas e IDs únicos. |

A proposta OQ-11 continua pendente e só condiciona o cenário de inversão.

## TASK-NET-02 — Auditoria e prova da fundação

David Gregório aprovou expressamente a conclusão da NET-02 sem criar testes Red redundantes. A auditoria e a reexecução não identificaram uma lacuna funcional da fundação que exija alteração de produção. A prova de regressão reutiliza os testes de TP, ACC e da biblioteca partilhada.

| Componente | Testes e cobertura reutilizada | Limite |
|---|---|---|
| Configuração e arranque | `config.test.ts` e `index.test.ts` verificam configuração e recusa de arranque inválido. `index.ts` injeta o pool em `createApp` e fecha-o após o servidor. | O fecho com ligação em uso foi inspecionado no código; não há prova dedicada de sinais. |
| Pool e transações | `infra/db.test.ts` prova configuração de timeouts e classificação de ligações. `db.integration.test.ts` prova commit, rollback, propagação e devolução ao pool. | O descarte do cliente quando falha o próprio rollback foi inspecionado no código. Atomicidade do domínio NET fica nas tarefas de persistência e materialização. |
| Migrações e fixtures | `infra/migrate.test.ts` executa o runner duas vezes em esquema isolado. O runner e as fixtures esperam pelo advisory lock. `ticketing.migration.test.ts` compara as três tabelas apenas depois de filtrar nomes `ticket*`. | A regra TP não abrange as oito tabelas NET. O comportamento da futura migração conjunta fica em NET-06/07. |
| HTTP partilhado | `auth.test.ts` e `problem.test.ts` cobrem rotas públicas, recusa por omissão, Problem Details e prefixo `/api` sem query. TP AC-12, ACC AC-22 e `tickets.routes.test.ts` cobrem `503` com `Retry-After`. O Core também tem um tratamento genérico de 500. | Os tipos específicos NET e os 400 de data/UUID exigem as rotas reais. Atribuídos a NET-08/10. |
| Isolamento e OBS | O Core expõe `/health`. Problem Details inclui `traceId` quando disponível. Há cinco testes OBS com `todo` na suite do Core. | Isolamento com a stack é NET-15. Trace e logs são NET-21/19 e dependem de OBS-04/#64. Métricas/readiness dependem de OBS-06/#67 e a prova de stack coordena-se com OBS-08. |

### Execução

Node `24.14.0`, PostgreSQL nativo `17.2`, branch `test/net-foundation` em `1d862d0`. O daemon Docker não estava acessível. Foram usadas instâncias temporárias em loopback, com porta livre, `initdb.exe -D $data -U metro_net_test --auth=trust --encoding=UTF8 --no-locale` e `pg_ctl.exe -D $data -l $pglog -o "-h 127.0.0.1 -p $port" -w start`. `TEST_DATABASE_URL` apontou apenas à base `postgres` da instância temporária; as fixtures criaram esquemas isolados. A instância foi parada com `pg_ctl.exe -D $data -m fast -w stop`.

| Comando | Resultado observado |
|---|---|
| `npm.cmd test --workspace @metro/core-api` — tentativa inicial autorizada | Exit 1. Módulos ausentes, incluindo `@metro/shared` e `pg`; resultado de ambiente. |
| `node.exe node_modules/tsx/dist/cli.mjs --conditions=development --test backend/shared/src/auth.test.ts backend/shared/src/auth.unconfigured.test.ts backend/shared/src/problem.test.ts` — tentativa inicial | Exit 1. `jose` ausente; resultado de ambiente. |
| `npm.cmd run typecheck --workspace @metro/core-api` — tentativa inicial | Exit 2. `TS2307` para dependências ausentes e diagnósticos associados. |
| `npm.cmd ci` | Exit 0. Dependências instaladas a partir do lockfile, sem alterações de versões ou ficheiros versionados. O npm reportou 10 vulnerabilidades na auditoria, sem correções nesta tarefa. |
| `npm.cmd test --workspace @metro/core-api` — PostgreSQL descartável após `npm ci` | Exit 0. 88 testes: 83 passaram, 0 falharam, 0 ignorados, 5 `todo` de OBS. |
| `npm.cmd test --workspace @metro/shared` | Exit 0. 26 testes: 19 passaram, 0 falharam, 7 ignorados por falta de `TEST_AMQP_URL`. |
| `npm.cmd run typecheck --workspace @metro/core-api` — após `npm ci` | Exit 0. |

Os cinco `todo` do Core são três casos de trace (OBS-04) e dois de métricas/readiness (OBS-06). Estes casos e os sete testes RabbitMQ ignorados ficam fora da evidência de aprovação. **AC-06** tem suporte partilhado verificado e requer prova específica nas rotas NET em NET-08/10. **AC-09** permanece pendente em NET-15. **AC-19** permanece pendente em NET-21/19 e OBS.

## TASK-NET-03 — Encerramento por reutilização integral

David Gregório, responsável NET, aprovou expressamente o encerramento da TASK-NET-03 por reutilização integral. A execução da NET-02 verificou as condições de conclusão: PostgreSQL descartável, 83 testes Core e 19 testes Shared passaram, zero falhas e typecheck do Core com exit 0. A inspeção de `index.ts` confirmou um único arranque e pool, injetado em `createApp({ pool })`.

A decisão preserva a configuração, transações, migrações, fixtures, autenticação e Problem Details existentes. A auditoria não identificou lacunas funcionais da fundação que exijam alterações de produção ou novos testes Red. O encerramento reutiliza a execução já registada em NET-02. Nesta sessão foram repetidas apenas as verificações documentais e do CSV.

## Uso de IA

Sessões `S-20261211-D02` (PL6), `S-20261211-D03` (auditoria e execução da NET-02) e `S-20261211-D04` (registo da decisão de encerramento da NET-03). A aprovação humana original da PL6 está ligada em [review.md](review.md).
