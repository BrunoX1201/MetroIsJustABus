# Sessão S-20261211-D13 — Preparação da materialização Red

| Campo | Valor |
|---|---|
| Data | 2026-12-11 |
| Membro responsável | David Gregório |
| Ferramenta / modelo | Codex / GPT-6 |
| Fase | testing |
| Refs | PL7, TASK-NET-17, AC-16/17/18/22, OQ-11/12 |
| Autonomia | A2 |
| Commits / PR | `35864f6` (base, merge do PR #81) |
| Esforço humano (min) | |

## Intervenção humana

David aprovou a matriz, as capacidades locais, as fixtures, a concorrência, o rollback e o modo Red. Corrigiu os casos 5 e 11 para usarem o horário de sábado `u1-Sab-0-512` em `2027-01-09`, com IDs de sufixos `407`/ `507`, 15 passagens e instantes de `06:05:00Z` a `06:22:53Z`. O teste de materialização obrigatória verifica primeiro que há plano aplicável.

## Resultado

Foram preparados 13 testes, incluindo um subcaso condicionado pela confirmação formal de OQ-11. As expectativas temporais são independentes da implementação. Os pontos de entrada são capacidades locais de teste e deixam a assinatura VAL em aberto.

## Verificação

Lint e typecheck passaram. Foi corrigido o tipo da opção `skip` após o primeiro typecheck. A execução normal com `CI=true`, sem ativação nem PostgreSQL, terminou com código 0 e 13 casos explicitamente ignorados. A prova Red permanece pendente da NET-07. Ver [validação NET-17](../../../.ai/sdd/specs/network-consultation/validation.md#task-net-17--materialização-red).
