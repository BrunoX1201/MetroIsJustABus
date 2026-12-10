# Tarefas — Gestão pelo pessoal (`staff-management`)

**Dono:** David Gregório · **Preparação do plano feita por:** Gonçalo Silva, 2026-12-10, a pedido do utilizador. A autoria da implementação continua com quem executar cada tarefa; David decide as regras de domínio.  
**Requisitos cobertos:** FR-5, FR-9 (gestão), FR-22 (consulta), FR-23 · **Estado:** rascunho PL6, sem código autorizado.

**Alvo mínimo proposto:** AC-01 a AC-04. AC-05/06 são Could, conforme o plano da equipa.

| ID | Tarefa | Área | Depende de | Concluída quando |
|---|---|---|---|---|
| TASK-STF-01 | David fecha OQ-1 a OQ-4; Gonçalo, como revisor humano da equipa, confirma FD/DD e tarefas. | Spec STF | NET/ACC contratos revistos | Decisões e justificação em `review.md`; AC determináveis. |
| TASK-STF-02 | Escrever e rever OpenAPI de gestão e auditoria antes do código; ADR se surgir decisão transversal nova. | `backend/contracts/openapi/core-api.yaml`; ADR | STF-01; NET/ACC | Rotas, payloads, erros e exemplos acordados com consumidores. |
| TASK-STF-03 | Escrever testes vermelhos de AC-01 a AC-04, com PostgreSQL real, autorização e versões anteriores. | `backend/core-api/test/integration` | STF-02; migrações NET/ACC | Falham por asserção relevante; evidência em `validation.md`. |
| TASK-STF-04 | Implementar escrita de revisão de horário/viagem conforme ADR-0006, com auditoria na mesma transação. | Core `modules/staff-management` e NET | STF-03; NET; ACC `audit.record` | AC-01 a AC-03 passam; falha reverte plano e auditoria. |
| TASK-STF-05 | Implementar consulta de auditoria apenas para `staff`. | Core `modules/audit` | STF-03; ACC `audit_log`; OQ-3 | AC-04 passa; passageiro recebe `403`. |
| TASK-STF-06 | Integrar formulário e leitura de pessoal na web. | `frontend/src` | STF-04/05; ACC web | Cenário manual com revisão antiga visível e recusa de passageiro. |
| TASK-STF-07 | Se incluída nesta entrega, versionar gestão de catálogo e testar direitos adquiridos. | Core `modules/tickets` | STF-01/OQ-4; TP | AC-05 e teste NFR-7 passam. |
| TASK-STF-08 | Se incluída, expor histórico composto de rede/perturbações. | Core e web | STF-04; DIS | AC-06 passa sem apagar versões. |
| TASK-STF-09 | Completar `validation.md`, rastreabilidade e evidência de CI. | Spec STF | Contínua | Cada afirmação tem comando/run executado. |

**Bloqueios atuais:** a spec NET do #46 e a spec ACC do #49 ainda não estão aprovadas/implementadas; a definição de edição/publicação do plano e os contratos HTTP de STF precisam da decisão de David. As tarefas de código aguardam TASK-STF-01/02 e os ADRs aplicáveis.
