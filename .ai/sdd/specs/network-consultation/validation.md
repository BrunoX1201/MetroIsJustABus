# Validação — Consulta da rede (`network-consultation`)

**Estado:** evidência documental da TASK-NET-01, 2026-12-11. Validação de implementação PL7 pendente.

## Âmbito e rastreabilidade

TASK-NET-01 regista a aprovação de Bruno em OQ-8 e verifica a alteração editorial do OpenAPI. A matriz em [tasks.md](tasks.md#cobertura) conserva 11 REQ, 22 AC e 22 tarefas. Os critérios de implementação serão verificados nas tarefas respetivas.

## Evidência de execução

| Comando ou verificação | Resultado |
|---|---|
| Redocly 2.89.0 CLI, `lint backend/contracts/openapi/core-api.yaml` | Código 0. Cinco avisos sobre ausência de resposta 4xx em `/metrics`, `/ready`, `/v1/ticket-types`, `/v1/lines` e `/v1/stops`. |
| Redocly `bundle` para JSON temporário e `jsonschema 4.25.1` | Passaram os meta-schemas oficiais OpenAPI 3.1 `schema/2025-11-23` e `schema-base/2025-11-23`, usando as referências oficiais. |
| Comparação estrutural dos dois bundles, antes e depois | A única diferença foi em seis `description` de erros NET. Operações, schemas, códigos e exemplos preservados. |
| Verificação documental e `git diff --check` | IDs, cobertura REQ/AC/TASK, referências locais e grafo sem ciclos verificados. CSV com 18 colunas e IDs únicos. |

NET-02 e NET-03 permanecem por executar. Esta sessão não executou testes de aplicação nem migrações. A proposta OQ-11 continua pendente e só condiciona o cenário de inversão.

## Uso de IA

Sessão `S-20261211-D02`. A aprovação humana original está ligada em [review.md](review.md).
