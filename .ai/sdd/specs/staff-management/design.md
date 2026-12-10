# Design preliminar — Gestão pelo pessoal (`staff-management`)

**Requisitos cobertos:** FR-5, FR-9 (gestão), FR-22 (consulta), FR-23 · **Estado:** proposta para revisão do David, 2026-12-10.

| Componente | Responsabilidade | Dependência |
|---|---|---|
| Core, módulo STF | Orquestrar a escrita de pessoal e as verificações de vigência/concorrência. | Contrato NET e ADR-0006. |
| Core, módulo NET | Dono das tabelas e da seleção do plano/revisão aplicável. | Implementação de `network-consultation`. |
| Core, módulo audit | Gravar a mudança na transação e disponibilizar leitura autorizada. | ACC #49 define `audit.record`; contrato de leitura pendente. |
| Frontend | Formulário de pessoal e consulta histórica, sem autoridade de autorização. | ACC web e NET/STAFF APIs. |

**Interfaces propostas, ainda sem contrato:** escrita de horário/viagem, `GET /v1/audit?entity=&entityId=` do plano da equipa e vista de histórico. Não se fixa método, payload ou código de conflito antes de David fechar OQ-1/OQ-2. A leitura pública continua em NET; perturbações sobrepõem-se ao plano sem o alterar (ADR-0006).

**Dados:** reutilizar `schedule_versions`, `schedule_stop_times`, `trip_versions` e `trip_stop_times` do contrato NET; não editar revisões publicadas nem apagar passagens. Reutilizar `audit_log` de ACC. A gestão de catálogo usa versões de TP, em tarefa Could. A necessidade de migrações adicionais depende das decisões do dono e de um ADR se cruzar contratos.

**Verificação prevista:** integração com PostgreSQL real para revisão futura, preservação da partida anterior, concorrência e rollback da auditoria; HTTP `403` para passageiro; teste integrado de NFR-7 com TP. Nenhum código executado nesta fase.
