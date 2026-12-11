# Sessão S-20261211-D23 — Execução Red das consultas NET

| Campo | Valor |
|---|---|
| Data | 2026-12-11 |
| Membro responsável | David Gregório |
| Ferramenta / modelo | Codex / GPT-6 |
| Fase | testing;docs |
| Refs | TASK-NET-10, AC-02–06/13/14/16–18, FD-08, PR #94, PR #99, M20 |
| Autonomia | A2 |
| Commits / PR | Base `375d530` |
| Esforço humano (min) | |

## Objetivo e contexto

Executar a suite Red preparada na D21 em PostgreSQL 17.2 descartável. Classificar as falhas, confirmar a divergência dos UUIDs e rever as hipóteses do leitor integrado no PR #99. Mantida a branch `test/net-plans`.

## Instruções e intervenção humana

David autorizou a execução após a preparação da D21. Durante a sessão, pediu a revisão das regras documentadas em M20 e confirmou a reutilização do leitor na futura NET-11. A integração de `effectiveFor` no HTTP e na web mantém-se na NET-14/20.

## Resultado e defeitos

- Primeira execução com 12 casos, 1 aprovado, 11 falhados e 0 ignorados. K revelou uma expectativa incompleta em Portagem. O seed confirma que o horário S1 10002 serve a paragem, pelo que o teste passou a exigir ambos os candidatos.
- Segunda execução com 12 casos, 2 aprovados, 10 falhados e 0 ignorados. Nove falhas por rotas HTTP ainda ausentes e uma pela divergência dos UUIDs fixos de viagem, revisão inicial e passagens. K e L confirmaram a implementação já integrada.
- A revisão estática de M20 confirmou DD-13 e distinguiu a seleção por partidas UTC da seleção por datas civis. Registou a diferença entre o relógio de etiquetas e o da operação DIS e a limitação de fronteira de `routesInInterval`, condicionada por OQ-9. A matriz individual e os valores observados constam da [validação NET](../../../.ai/sdd/specs/network-consultation/validation.md#task-net-10--execução-red).

## Validação executada

Ambas as execuções de `npx.cmd tsx --test backend/core-api/test/integration/network-plans.test.ts` terminaram com exit 1. O `psql.exe` confirmou o PostgreSQL 17.2 em loopback e a base `net10_disposable`. Ambos os clusters foram parados e removidos. Lint, typecheck do Core e `git diff --check` terminaram com exit 0. A sessão foi acrescentada ao CSV com `effort_min` em branco.

## Reflexão

A prova separou as falhas esperadas das rotas e do mapa de UUIDs de um erro nos dados esperados pelo teste. A leitura DIS integrada já tem provas úteis antes da passagem ao Green.
