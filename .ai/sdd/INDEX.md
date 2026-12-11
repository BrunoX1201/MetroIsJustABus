# Índice das especificações (SDD)

Painel das funcionalidades especificadas em `.ai/sdd/specs/`. **Não é fonte de verdade:** a verdade de cada funcionalidade está nos seus ficheiros. Atualizar este índice no mesmo PR que muda o estado de uma spec.

**Regras de organização** (PL5, PL6, PL7 e livro de Fontoura, secção 3.1):

- **Uma pasta por funcionalidade, não por requisito.** Cada funcionalidade agrupa os FR/NFR de `Documentation/Requirements.md` que se implementam e testam juntos. Cada FR tem **exatamente um** dono principal nesta tabela. Os NFR transversais (NFR-3, NFR-6) aplicam-se a todas, mas têm uma funcionalidade onde são demonstrados.
- Cada pasta tem **cinco ficheiros**: `requirements.md`, `design.md`, `tasks.md`, `review.md` (PL6) e `validation.md` (PL7). Os modelos estão em `.ai/sdd/templates/`.
- O cabeçalho de cada ficheiro diz que **requisitos do projeto cobre** (`**Requisitos do projeto cobertos:** FR-…`). Tem de coincidir com esta tabela.
- Os IDs internos usam a sigla da funcionalidade: `REQ-<sigla>-nn`, `TASK-<sigla>-nn`. Os `AC-nn`, `FD-nn`, `DD-nn` e `OQ-n` são locais à pasta.
- Ordem de trabalho: `requirements` → `design` → `tasks` → `review` → (aprovação humana) → testes vermelhos → implementação → `validation`. **Sem código antes de `tasks.md` revisto.**

## Funcionalidades

| # | Pasta | Sigla | Dono (sugestão) | Requisitos do projeto cobertos | Fluxo da 9.1 | Depende de | Prioridade |
|---|---|---|---|---|---|---|---|
| 1 | `accounts-access` | ACC | Bruno | FR-18; NFR-5; FR-22 (base: papéis `passenger`/`staff`, `requireRole`, tabela `audit_log`) | — (pré-requisito de Compra) | — (fundação) | Must |
| 2 | `network-consultation` | NET | David | FR-1, FR-2, FR-3 | Consulta da operação (parte do plano) | — (fundação: plataforma do Core, modelo de rede e *seed*) | Must |
| 3 | `ticket-purchase` *(existe, PR #1)* | TP | Bruno | FR-9 (catálogo para o passageiro), FR-10, FR-11; NFR-3 (compra), NFR-7 | Compra | `accounts-access` (só para a web; a API usa o JWT interino FD-04) | Must |
| 4 | `disruptions` | DIS | Miguel | FR-4, FR-6, FR-7, FR-8 | Registo de perturbação; Consulta da operação | `network-consultation` (modelo e *seed*), `accounts-access` (papel `staff`) | Must |
| 5 | `ticket-validation` | VAL | João | FR-12, FR-13, FR-14; NFR-2, NFR-4 | Validação | `ticket-purchase` (tabela `tickets`), `network-consultation` (viagens) | Must |
| 6 | `notifications` | NOT | Miguel | FR-19, FR-20, FR-21; NFR-1; NFR-3 (eventos) | Notificação | `disruptions` (contrato do evento) | Must (FR-20: preferências Should) |
| 7 | `occupancy-usage` | OCC | João | FR-15, FR-16, FR-17 | — | `ticket-validation` | Should |
| 8 | `staff-management` | STF | David | FR-5, FR-9 (gestão do catálogo pelo pessoal), FR-22 (consulta da auditoria), FR-23 | — | `network-consultation`, `accounts-access` | Should (FR-23 extra: Could) |
| 9 | `observability` | OBS | Gonçalo | NFR-6, NFR-8 | Todos (correlação entre serviços) | Plataforma (fora do SDD, ver plano de deployment) | Should |

Verificação de cobertura: FR-1 a FR-23 e NFR-1 a NFR-8 aparecem todos pelo menos uma vez. Os FR divididos entre duas pastas (FR-9 e FR-22) indicam a parte de cada uma.

O trabalho de plataforma (CI, VMs, produção blue-green, segredos) não é uma funcionalidade do produto e segue `Documentation/plans/2026-12-05-plano-deployment.md`. Só a parte observável pelo utilizador ou pela operação (NFR-6, NFR-8) tem spec própria.

## Estado

Valores: `—` por fazer · `rascunho` · `revisto` (findings decididos em `review.md`) · `aprovado` (decisões FD/DD confirmadas pela equipa) · `feito` (só em `validation.md`: AC do alvo mínimo a passar com comandos registados).

| Pasta | requirements | design | tasks | review | validation |
|---|---|---|---|---|---|
| `accounts-access` | revisto | revisto | revisto | findings R-01..R-19 decididos pelo dono (10/12; R-18 e R-19 da revisão humana do PR #49, OQ-1 fechada); DD-08 aceite pelo Miguel em `disruptions` (R-20); FD-01..12 e DD-01..10 por confirmar pelo revisor (João, TASK-ACC-01); ADR-0012 e ADR-0013 aceites (PR #57, #62) | feito (11/12): AC-01..AC-22 e AC-24 a passar com PostgreSQL real; AC-23 por testes do `apiFetch` e demonstração manual; só falta a TASK-ACC-01 |
| `network-consultation` | revisto | revisto | revisto | PL6 aprovada pelo Bruno no PR #46; TASK-NET-01 concluída | verificação documental NET-01; PL7 pendente |
| `ticket-purchase` | revisto | revisto | revisto | aprovado (TP-01 concluída a 7/12: DV-14; FD-09 da DV-01) | feito (11/12): AC-01..AC-18 a passar com PostgreSQL real (TP-02..TP-16, PR #40 a #72) |
| `disruptions` | revisto | revisto | revisto | findings R-01..R-16 decididos (9/12); FD-01/02/03 e DD-01..13 confirmadas (10/12); R-17..R-19 da revisão do PR #41 aplicados | — |
| `ticket-validation` | revisto | revisto | revisto | aprovado (`TASK-VAL-01` confirmada pelo Bruno a 10/12: `FD-01..09`, `DD-01..09`, `OQ-1`; código aguarda `ADR-0007` e `ADR-0009`) | — |
| `notifications` | revisto | revisto | revisto | findings R-01..R-12 e FD decididos (9/12); FD-04 e FD-06 decididas pela equipa e FD/DD confirmadas pelo revisor (10/12) | — |
| `occupancy-usage` | revisto | revisto | revisto | aprovado (`TASK-OCC-01` concluída a 11/12: `FD-01..06` e `DD-01..06` confirmadas pelo Bruno no PR #51; `R-11` e `R-12` decidida pelo dono) | parcial (11/12): fase 1 no PR #105 (contrato, AC-11, função pura); fase 2 (`S-20261211-B02`): AC-03..AC-10 e AC-12 local a passar com PostgreSQL real, OCC-04/05 em `modules/occupancy` (desvio a DD-01 aprovado); AC-01/02, AC-13 e AC-14 por fazer |
| `staff-management` | consolidado (FR-5 parcial) | proposta PL6 | proposta PL6 | revisão formal de Miguel (11/12, PR #52): FD-01..03/05..07/09 e DD-01..05 confirmadas; FD-04 confirmada por Miguel e João; FD-08/DD-06 confirmadas em parte; R-11..R-14 por decidir pelo dono | PL7 pendente |
| `observability` | revisto (PR #53) | revisto (PR #53) | ordem revista (PR #53) | revisão humana de Miguel (PR #53); R-07 a R-10 alinhados | OBS-03 integrado (PR #58); OBS-04 e OBS-06 em revisão; OBS-05 condicionado aos fluxos reais |

## Trabalho anterior

As branches `feat-*` (PRs #3–#13) foram uma tentativa sem planeamento e foram fechadas sem merge a 06/12. As specs **não partem desse código**. As respostas dadas nessa conversa às questões em aberto estão guardadas como sugestões em `Documentation/plans/2026-12-05-analise-requisitos.md`, secção 4.1.
