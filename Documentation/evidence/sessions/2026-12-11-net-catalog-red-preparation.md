# Sessão S-20261211-D12 — Preparação do catálogo Red

| Campo | Valor |
|---|---|
| Data | 2026-12-11 |
| Membro responsável | David Gregório |
| Ferramenta / modelo | Codex / GPT-6 |
| Fase | testing |
| Refs | PL7, TASK-NET-08, AC-01/13, FD-05 |
| Autonomia | A2 |
| Commits / PR | `35864f6` (base, merge do PR #81) |
| Esforço humano (min) | |

## Objetivo e intervenção humana

David aprovou a matriz de 12 testes do catálogo, a projeção do conjunto reduzido e a ativação temporária com `NET_CATALOG_RED=1`. Pediu que o Red só seja executado após integração das migrações da NET-07 e que a execução normal ignore explicitamente os testes sem preparar a BD.

## Resultado

Foram preparados quatro casos públicos, seis casos de identificadores inválidos e dois casos de recursos inexistentes. A fixture reproduz as identidades e os percursos do contrato. A prova Red permanece pendente da NET-07.

## Validação executada

Lint e typecheck passaram. A suite normal, com `CI=true` e sem URL de BD nem ativação Red, terminou com código 0 e 12 casos ignorados. Não houve execução HTTP nem PostgreSQL. Ver [validação NET-08](../../../.ai/sdd/specs/network-consultation/validation.md#task-net-08--catálogo-red).
