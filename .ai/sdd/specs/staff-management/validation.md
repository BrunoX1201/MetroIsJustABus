# Validação — Gestão pelo pessoal (`staff-management`)

**Dono:** David Gregório · **Preparação inicial:** Gonçalo Silva · **Revisor formal indicado:** Miguel Pereira.
**Estado:** verificação documental PL6. PL7 pendente de revisão humana e implementação.

## Âmbito e rastreabilidade

| AC | Evidência futura | Requisito ou dependência |
|---|---|---|
| 01/03/07/09/10 | Integração Core/PostgreSQL, relógio controlado, consulta de versões e prova de concorrência com NET-22 | STF-03/04/06/09. Duplo corte sujeito a FD-04. DD-03 confirmada. Provar replay e 409 sem duplicação, chave inválida/ausente e reavaliação após rollback. |
| 02/04/08/11 | HTTP e PostgreSQL, contas de teste ACC, filtros/cursor, índice STF, um registo por operação e rollback de auditoria e chave | STF-03/04/05/06/09. DD-02/04 e contrato em STF-02. |
| 05 | Compra, alteração de catálogo e regressão de direitos com TP AC-11 | STF-07/09, Could, OQ-4. |
| 06 | Histórico composto de plano e perturbações | STF-08/09, Could, OQ-2. |
| 12 | Prova conjunta de vista efetiva e preservação do evento com DIS AC-37 e NET AC-21 | STF-09, NET/DIS disponíveis. |

## Evidência de execução

A verificação PL6 confirmou cinco ficheiros SDD, nove requisitos, doze critérios, nove FD, seis DD, quatro OQ, nove tarefas e dependências locais sem ciclos. O OpenAPI do Core da main passou Redocly com zero erros e cinco avisos de respostas 4xx. Os resultados da consolidação estão em `S-20261210-D05` e as verificações dos reparos em `S-20261211-D01`. API, migrações e OpenAPI STF pertencem a fases posteriores.

| Data | Tarefa e AC | Comando e ambiente | Resultado observado |
|---|---|---|---|
| Pendente | STF-03, testes iniciais | A registar após STF-01/02 | Nenhum teste de implementação executado. |
| Pendente | STF-04/05/06/09, prova do núcleo | A registar após implementação | Pendente. |
| Pendente | STF-07/08/09, provas Could | A registar se as extensões forem selecionadas | Pendente da seleção. |

Em PL7 registar falhas iniciais por asserção, execuções após correção e evidência de CI quando disponível. Separar ausência de uma dependência, falha de ambiente e falha do comportamento pedido.
