# Sessão S-20261211-D07 — Persistência e seed Red

| Campo | Valor |
|---|---|
| Data | 2026-12-11 |
| Membro responsável | David Gregório |
| Ferramenta / modelo | Codex / GPT-6 |
| Fase | testing |
| Refs (FR/REQ/TASK/PL) | PL7, TASK-NET-06, REQ-NET-07/09, AC-07/15/20 |
| Autonomia (A0–A3) | A2 |
| Commits / PR | `61d479b` (base, PR #81) |
| Esforço humano (min) | |

## Objetivo e contexto fornecido

Preparar provas Red do esquema NET, do histórico, da retenção e da instalação do seed. A análise anterior confirmou a correspondência dos quatro originais locais com o contrato de rede e com as entradas do ZIP.

## Instruções representativas

- «Escrever desde já todas as asserções funcionais aprovadas, mesmo quando a ausência das tabelas impedir que sejam atingidas no Red.»
- «Na prova de rollback, confirmar que houve uma escrita efetiva antes da falha e que uma ligação independente observa o estado inicial após a reversão.»

## Resultado

Foram escritos 11 testes para os cenários A–I. O Red observou a ausência das oito tabelas NET através do catálogo PostgreSQL depois de aplicar as migrações existentes. As provas funcionais escritas ficam por atingir na NET-07.

## Intervenção humana

| # | Momento | Tipo | Descrição |
|---|---|---|---|
| 1 | Antes de escrever | Decisão | David aprovou a matriz, as interfaces, a instrumentação exclusiva de teste e o mecanismo Red. Fixou a utilização portátil dos originais após a NET-07. |

## Findings e defeitos

| # | Descrição | Detetado por | Decisão | Retrabalho |
|---|---|---|---|---|
| 1 | O primeiro typecheck encontrou diagnósticos de inferência nos auxiliares e uma API fora do alvo TypeScript. | tests | Ajustar a tipagem e usar a ordenação disponível no alvo. | Corrigido e revalidado. |
| 2 | O primeiro ESLint sinalizou duas variáveis de desestruturação não usadas nas verificações de defaults. | tests | Construir explicitamente as linhas com as colunas a inserir. | Corrigido e revalidado. |

## Validação executada

Comandos e condições na [validação NET-06](../../../.ai/sdd/specs/network-consultation/validation.md#task-net-06--persistência-e-seed-red). Num PostgreSQL descartável, Red com exit 1 e 11 asserções de catálogo, modo normal com exit 0 e 11 `todo`. Typecheck do Core e ESLint do novo teste terminaram com exit 0.

## Reflexão

A consulta explícita ao catálogo distinguiu a ausência do esquema de uma falha de ligação ou de aplicação das migrações. A qualidade das provas do importador, rollback e concorrência ainda depende de execução contra a implementação na NET-07.
