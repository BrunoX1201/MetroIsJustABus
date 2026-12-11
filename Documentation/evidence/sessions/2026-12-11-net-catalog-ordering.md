# Sessão S-20261211-D18 — Ordenação do catálogo

| Campo | Valor |
|---|---|
| Data | 2026-12-11 |
| Membro responsável | David Gregório |
| Ferramenta / modelo | Codex / GPT-6 |
| Fase | implementation; testing |
| Refs | PL7, TASK-NET-09, REQ-NET-01, AC-01, PR #88 |
| Autonomia | A2 |
| Base | `2f92752`, com `acb5cb5` integrado |
| Esforço humano (min) | |

## Objetivo e intervenção humana

Bruno sugeriu ordenar o catálogo na revisão do PR #88. David aprovou ordenar as duas listagens pelo código de origem e os percursos por sentido e número, mantendo a ordem das paragens por posição.

## Resultado e validação

A suite nova executou o repositório real em PostgreSQL 17.2 descartável. Antes da alteração, duas asserções de listagem falharam e o caso dos percursos passou com a ordem produzida pelo plano escolhido. Depois da alteração, passaram os três casos novos, os 12 casos HTTP originais e os 26 casos NET anteriores. O repositório explicita agora as ordens aprovadas nas três consultas. Os comandos e a regressão constam da [validação NET-09](../../../.ai/sdd/specs/network-consultation/validation.md#ordenação-do-catálogo--revisão-do-pr-88).

## Limitações

A ordem observada no caso dos percursos antes da alteração podia variar com o plano do PostgreSQL. O teste Windows de encerramento por SIGTERM foi também executado numa cópia descartável de `acb5cb5`, onde reproduziu a falha preexistente.
