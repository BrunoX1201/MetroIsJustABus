# Sessão S-20261211-D11 — Cobertura dos formatos de hora do seed

| Campo | Valor |
|---|---|
| Data | 2026-12-11 |
| Membro responsável | David Gregório |
| Ferramenta / modelo | Codex / GPT-6 |
| Fase | testing |
| Refs | TASK-NET-07, AC-15, PR #81 |
| Autonomia | A2 |
| Commits / PR | `6c8e0b2` (base) |
| Esforço humano (min) | |

## Objetivo e intervenção humana

David aprovou transformar o diagnóstico da terceira revisão do PR #81 em cobertura permanente. Pediu cópias temporárias das quatro origens, verificação do motivo exato de cada rejeição e confirmação de que todas as oito tabelas permanecem vazias.

## Resultado

Foram acrescentados quatro casos parametrizados de rejeição e um caso de aceitação de `26:29:28`. Cada caso alterou uma passagem da cópia DU, num diretório temporário e num esquema descartável próprios. Os valores inválidos foram rejeitados pela validação do campo identificado na mensagem. O caso válido persistiu `02:29:28` com desvio 1. Os originais e a implementação de produção foram preservados.

## Validação executada

Os 26 testes NET passaram em PostgreSQL descartável, incluindo os 21 anteriores. Lint, typecheck e `git diff --check` passaram. Ver os comandos e resultados em [validation.md](../../../.ai/sdd/specs/network-consultation/validation.md#cobertura-permanente-dos-formatos-de-origem).
