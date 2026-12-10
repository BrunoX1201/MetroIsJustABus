# Revisão pendente — Gestão pelo pessoal (`staff-management`)

**Estado:** pré-revisão do Gonçalo; decisões de David e revisão humana formal pendentes. Não confirma FD/DD nem autoriza código.

| ID | Lacuna encontrada | Decisão |
|---|---|---|
| R-01 | O plano diz “editar uma viagem”, mas o modelo NET distingue horário recorrente e ocorrência concreta; o AC não fixa que tipo de revisão se publica. | David fecha OQ-1/OQ-2. |
| R-02 | A escrita do `audit_log` está em ACC, enquanto a consulta pertence a STF; `audit.record` e a transação não podem ser duplicados. | Alinhar ACC/NET/STF antes do código. |
| R-03 | FR-9 de gestão poderia alterar direitos adquiridos se atualizar condições em vez de criar versão. | Reutilizar contrato TP e testar NFR-7 se incluir a tarefa Could. |

**Rastreabilidade inicial:** FR-5 → REQ-STF-01/02 → TASK-STF-04/06 → AC-01/02/03; FR-22 → REQ-STF-03/04 → TASK-STF-04/05 → AC-04; FR-9 gestão → REQ-STF-05 → TASK-STF-07 → AC-05; FR-23 → REQ-STF-06 → TASK-STF-08 → AC-06. A revisão independente deve desafiar os resultados ainda condicionados pelas OQ.
