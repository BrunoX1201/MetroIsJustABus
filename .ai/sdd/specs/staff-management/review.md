# Revisão — Gestão pelo pessoal (`staff-management`)

**Dono:** David Gregório · **Rascunho inicial e pré-revisão:** Gonçalo Silva · **Revisor formal indicado:** Miguel Pereira.
**Estado:** revisão formal de Miguel Pereira feita a 2026-12-11 (aprovação no PR #52, ver R-11). FD-04 confirmada por Miguel e João (2026-12-11); FD-08/DD-06 confirmadas em parte; R-12 a R-14 por decidir pelo dono antes da STF-02.

## 1. Findings e decisões

| ID | Finding e origem | Tratamento | Estado |
|---|---|---|---|
| R-01 | Pré-revisão Gonçalo: edição sobre série ou ocorrência. | FD-01/03/04, DD-01/03; separar criação recorrente e revisão concreta derivada. | OQ-1 respondida. OQ-2 tem acordos externos explícitos. |
| R-02 | Pré-revisão Gonçalo: fronteira de auditoria. | FD-06, DD-02/04; ACC escreve na transação, STF lê. | David aceitou ACC DD-08 para STF. Bruno e David confirmaram granularidade e projeção/paginação. |
| R-03 | Pré-revisão Gonçalo: direitos dos bilhetes. | FD-07, DD-05 e regressão TP AC-11. | Could. Interface de escrita pendente. |
| R-04 | Miguel, ponto 1: Gonçalo preparou o rascunho e figurava como revisor. | Miguel integra um par de revisão com David no plano. | Miguel indicado por Bruno. Revisão independente pendente. |
| R-05 | Miguel, ponto 2: falta de FD/DD. | FD-01 a FD-09 e DD-01 a DD-06, com fontes, impacto e estados. | Prontas para revisão. |
| R-06 | Miguel, ponto 3: cobertura parcial do FR-5. | FD-02 explicita exclusão de gestão de linhas/paragens do mínimo, com fundamento no plano e no catálogo NET. | Registado. FR-5 mantém cobertura parcial. |
| R-07 | Miguel, ponto 4: ordem #51 → #52. | #51 aberto e #52 mantém como base `docs/joao-occ-task-plan`. Após #51 integrado, atualizar a base para main e integrar a main pela ordem da equipa. | Dependência de integração aberta. |
| R-08 | Bruno: fechar repetição e auditoria. | FD-05/DD-02/03 confirmadas por David e Bruno; aplicar ADR-0009. | Revisão independente pendente. |
| R-09 | Bruno: confirmar leitura e migração de índice; adiar catálogo. | DD-04 confirmada; DD-05/FD-07 adiadas até STF-07. | Revisão independente pendente. |
| R-10 | Bruno: caminhos relativos ACC, edição da série no plano e estados de ADR. | Ligações relativas em requisitos, plano alinhado com FD-01, ADR-0009/0013 integrados em #62. | Correções documentais aplicadas. |
| R-11 | Miguel, revisão formal (2026-12-11): confirma FD-01/02/03/05/06/07/09 e DD-01 a DD-05; **confirma FD-04** (é o duplo corte do ADR-0006 aceite; preserva `tripId` e revisões; sem impacto em DIS/NOT, e a FD-09 não gera eventos, como a DV-09); na FD-08/DD-06 confirma "recuperar versões do plano" e adia o recorte temporal e a API da vista composta até se decidir executar a STF-08 (como a FD-07/STF-07). | Registado por Miguel nos estados de FD-04, FD-08, DD-01 e DD-06 e na tabela abaixo. | Aplicado. FD-04 confirmada por João Santos a 2026-12-11. |
| R-12 | Miguel, segunda leitura: o `design.md` §4 promete `400` (entrada inválida), `404` (série inexistente) e `503` com `Retry-After`, mas nenhum AC os testa (só a chave inválida em AC-09 e os filtros em AC-11). | Proposta: AC-13 — corpo inválido → `400`, `scheduleId` inexistente → `404`, BD indisponível → `503` com `Retry-After`, sempre sem efeitos (plano, auditoria e chave). | **POR DECIDIR** pelo dono (David) em STF-01/02; acrescentar um AC precisa da aprovação do dono (princípio 20). |
| R-13 | Miguel, segunda leitura: a DD-03 pede `UNIQUE (scope, key)` numa tabela que não está em §3 do `design.md` nem em nenhuma migração das tarefas. Em `main`, DIS usa `disruption_operations` com `UNIQUE (actor_id, idempotency_key)`. | Proposta: nomear a tabela (por exemplo `staff_operations`) e a migração STF-03/04, e justificar o âmbito comum a todos os autores face ao padrão por autor de DIS. | **POR DECIDIR** pelo dono (David) em STF-02. |
| R-14 | Miguel, segunda leitura: estado de `main` desatualizado em `tasks.md` (`6b4350f`). | Atualizado para `main` `7858fdd` (DIS #76 com interface de leitura NET por implementar; notificações #75/#78; NET #73/#74). A DD-01 deve usar essa interface NET (`backend/core-api/src/modules/disruptions/network.ts`, DIS R-21). | Estado atualizado por Miguel; uso da interface na DD-01 a confirmar pelo dono. |

Fonte dos R-08 a R-10: [parecer do Bruno no PR #52](https://github.com/BrunoX1201/MetroIsJustABus/pull/52#pullrequestreview-6289654411).

Fonte da revisão prévia: [parecer do Miguel no PR #52](https://github.com/BrunoX1201/MetroIsJustABus/pull/52#pullrequestreview-6283339642). Fonte dos R-11 a R-14: [revisão formal do Miguel no PR #52](https://github.com/BrunoX1201/MetroIsJustABus/pull/52#pullrequestreview-6294685371).

### Aceitação de ACC DD-08 pelo responsável STF

David Gregório aceitou expressamente a FK `audit_log.actor_id → accounts(id)` e a utilização de `createTestAccount()` nos testes STF que escrevem auditoria. A aceitação regista a decisão do responsável STF e a revisão independente da PL6 continua pendente.

### Decisões a confirmar

| Decisão | Quem confirma | Evidência pedida |
|---|---|---|
| FD-01/02/03/06/07/08, já confirmadas no Passo 1 por David | Confirmadas por Miguel a 2026-12-11 (FD-08 em parte, R-11) | Âmbito, política de edição, fronteira de auditoria e prioridades |
| FD-04 e DD-01 | Confirmadas por David, Miguel e João (2026-12-11, R-11) | Elegibilidade e integração NET-22, sem alteração de identidades |
| FD-05/DD-03 | Confirmadas por David, Bruno e Miguel; tabela de idempotência em R-13 | Replay e concorrência segundo ADR-0009; âmbito e persistência detalhados em STF-02 |
| FD-06/DD-02/04 | Confirmadas por David, Bruno e Miguel | Granularidade, projeção, paginação e índice. ACC DD-08 aceite por David para STF. |
| FD-07/DD-05 | Decisão de executar STF-07 | Could. Contrato de escrita e corrida com compra adiados. |
| FD-08/09/DD-06 | David e Miguel: FD-09 confirmada; FD-08/DD-06 confirmadas em "recuperar versões", recorte histórico adiado até STF-08 (R-11) | Composição histórica se selecionada, efeitos e cenário integrado |
| Caso de março (NET R-06) | Equipa e David | Tratamento da inversão sem redefinir unilateralmente DV-11 |

## 2. Matriz de rastreabilidade

| Fonte | REQ-STF | FD / DD | AC | TASK-STF |
|---|---|---|---|---|
| FR-5/22, NFR-5, DV-10, ADR-0012 | 01 | FD-06, DD-02 | 01/02 | 02/03/04/05/06 |
| FR-5/23, D-05, DV-12, ADR-0006 | 02 | FD-01/03/04/08, DD-01/06 | 01/03/07/09/10 | 02/03/04/06/09 |
| FR-22, NFR-6, DV-10, ACC FD-10/12 | 03 | FD-05/06, DD-02/03 | 04/08/09 | 02/03/04/09 |
| FR-22, NFR-5, ACC R-16 | 04 | FD-06, DD-02/04 | 02/04/11 | 02/03/05/06/09 |
| FR-9, NFR-7, DV-15, TP DD-01 | 05 | FD-07, DD-05 | 05 | 07/09 |
| FR-23, DV-12, DIS DD-13 | 06 | FD-08, DD-06 | 06 | 08/09 |
| FR-5 parcial, contrato NET, DV-11 | 07 | FD-01/02/03, DD-01 | 01/07 | 02/03/04/06 |
| ADR-0006, NET AC-20 | 08 | FD-04/05, DD-01/03 | 03/08/09/10 | 02/03/04/09 |
| DV-03/09, DIS DD-13 e NET AC-21 | 09 | FD-09, DD-06 | 12 | 04/09 |

## 3. Desafio de testabilidade

Publicar e materializar a mesma série em ordens opostas, com relógio controlado. A identidade única e a integridade das passagens são verificáveis já pelo contrato NET. Para exigir a mesma revisão corrente nas duas ordens, a fixture deve fixar vigência e as duas partidas estritamente futuras sob FD-04. Acrescentar um caso com partida recalculada igual ao instante da publicação. O resultado depende da confirmação externa; as asserções de integridade independentes continuam válidas.

## 4. Evidência

O rascunho e a separação do PR foram registados em `S-20261210-G03` e `S-20261210-G04`. A consolidação, a consulta dos PRs e as verificações documentais constam de `S-20261210-D05`. A sessão `S-20261211-D01` regista as confirmações de David e os reparos do Bruno. A aprovação independente e a evidência PL7 aguardam as fases próprias.
