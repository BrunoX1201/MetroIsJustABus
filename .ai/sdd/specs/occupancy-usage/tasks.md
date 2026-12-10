# Tarefas — Ocupação e utilização (`occupancy-usage`)

**Dono:** João Santos · **Preparação do plano feita por:** Gonçalo Silva, 2026-12-10, a pedido do utilizador. A autoria da implementação continua com quem executar cada tarefa; João confirma as decisões funcionais.  
**Requisitos cobertos:** FR-15, FR-16, FR-17 · **Estado:** rascunho PL6, sem código autorizado.

**Alvo mínimo proposto:** AC-01 a AC-04, depois de João fechar OQ-1 a OQ-4. O AC-05 verifica o caso de previsão.

| ID | Tarefa | Área | Depende de | Concluída quando |
|---|---|---|---|---|
| TASK-OCC-01 | João fecha OQ-1 a OQ-4; revisor confirma requisitos, decisões e design em `review.md`. | Spec OCC | — | Resultados e justificação registados; AC ficam determináveis. |
| TASK-OCC-02 | Escrever OpenAPI para ocupação e leitura de validações; rever com consumidores. | `backend/contracts/openapi/core-api.yaml` | OCC-01; NET/VAL/ACC contratos | Exemplos e erros validam contra o contrato. |
| TASK-OCC-03 | Escrever testes de aceitação antes do código: AC-01 a AC-05, incluindo papel errado e retry. | `backend/core-api/test/integration` | OCC-02; tabelas NET/VAL/ACC | Falham por asserção relevante; resultado em `validation.md`. |
| TASK-OCC-04 | Implementar leitura do contador, capacidade e níveis sem alterar a escrita VAL. | `backend/core-api/src/modules/occupancy` | OCC-03; tabela `trip_occupancy` de VAL | AC-01 a AC-03 e AC-05 passam com PostgreSQL real. |
| TASK-OCC-05 | Implementar consulta de validações por `staff`, filtros e privacidade. | Core `modules/validations` | OCC-03; tabela `ticket_validations` de VAL; ACC | AC-04 passa; `passenger` recebe `403`. |
| TASK-OCC-06 | Integrar a apresentação por perfil na web. | `frontend/src` | OCC-04/05; ACC web; NET viagem | Cenário manual de staff/passageiro registado. |
| TASK-OCC-07 | Executar cenário integrado VAL→OCC de aceitação, recusa e retry e fechar evidência. | `validation.md`; CI/dev | OCC-04/06; VAL implementada | Contagens e respostas observadas com comandos/runs. |

**Bloqueios atuais:** a spec VAL do #45 e a NET do #46 ainda estão em revisão; `trip_occupancy`, `ticket_validations`, `trips.id` e autenticação real ainda não estão em `main`. Nenhuma tarefa de código começa antes da revisão humana desta spec e dos contratos/ADRs de que depender.
