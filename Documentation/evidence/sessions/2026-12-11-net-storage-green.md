# Sessão S-20261211-D08 — Migrações e seed Green

| Campo | Valor |
|---|---|
| Data | 2026-12-11 |
| Membro responsável | David Gregório |
| Ferramenta / modelo | Codex / GPT-6 |
| Fase | implementation |
| Refs (FR/REQ/TASK/PL) | PL7, TASK-NET-07, REQ-NET-07/09, AC-07/15/20 |
| Autonomia (A0–A3) | A2 |
| Commits / PR | `983d56f` (base Red) |
| Esforço humano (min) | |

## Objetivo e contexto fornecido

Entregar a migração aditiva das oito tabelas NET e a instalação transacional dos originais do Metrobus. Passar os 11 testes Red em PostgreSQL descartável e manter a fixture D0/D1 independente.

## Instruções representativas

- «Não utilizar ON CONFLICT DO NOTHING como substituto da verificação de compatibilidade.»
- «Preservar integralmente o conteúdo dos originais e confirmar SHA-256 antes e depois.»

## Resultado

Os quatro originais foram copiados integralmente. A migração NET e o seed passaram os 11 testes. Os testes confirmaram a repetição sem tentativas de escrita, a rejeição de incompatibilidades, o rollback após escrita e a instalação concorrente.

## Intervenção humana

| # | Momento | Tipo | Descrição |
|---|---|---|---|
| 1 | Antes da implementação | Decisão | David autorizou a NET-07 com as expectativas previamente aprovadas. |
| 2 | Após o primeiro Green | Correção | David aprovou a leitura das colunas ordenadas de `UNIQUE` por metadados estruturais, preservando expectativas e controlos. |

## Findings e defeitos

| # | Descrição | Detetado por | Decisão | Retrabalho |
|---|---|---|---|---|
| 1 | O teste Red comparava a forma textual da restrição. O PostgreSQL devolve a coluna `position` entre aspas. | tests | Comparar as colunas pela ordem no catálogo. | Corrigido após aprovação e revalidado. |

## Validação executada

Comandos e contagens na [validação NET-07](../../../.ai/sdd/specs/network-consultation/validation.md#task-net-07--migrações-e-seed-green). Green com 11 sucessos. Regressão com 232 sucessos, zero falhas, 35 ignorados por ausência de RabbitMQ e 13 `todo` de OBS. Lint, typecheck e build com exit 0.

## Reflexão

A inspeção direta do catálogo distinguiu o formato de apresentação do PostgreSQL da restrição efetivamente instalada. A instrumentação descartável comprovou efeitos que uma simples comparação de contagens deixaria por verificar. A instalação e a consulta de catálogo no ambiente de entrega continuam pendentes.
