# Revisão pendente — Ocupação e utilização (`occupancy-usage`)

**Estado:** pré-revisão do Gonçalo; revisão independente e decisão do dono João pendentes. Não confirma FD/DD nem autoriza código.

| ID | Lacuna encontrada | Decisão |
|---|---|---|
| R-01 | DV-04 fixa os níveis, mas não o valor da capacidade standard; AC com contagens concretas não é determinável até OQ-1. | Por decidir por João. |
| R-02 | O #45 propõe criar/escrever `trip_occupancy`; OCC deve apenas ler, sem duplicar tabela ou incremento. | Confirmar com João após o merge de VAL. |
| R-03 | Lista de validações pode expor dados privados se a filtragem for só na web. | Exigir autorização no Core e fechar campos/paginação em OQ-3. |

**Rastreabilidade inicial:** FR-15 → REQ-OCC-01/05 → TASK-OCC-05/06 → AC-04; FR-16 → REQ-OCC-02/04 → TASK-OCC-04/07 → AC-01/02/05; FR-17 → REQ-OCC-03/05 → TASK-OCC-04/06 → AC-03/04. A revisão independente deve desafiar estes AC e preencher a matriz completa antes da aprovação.
