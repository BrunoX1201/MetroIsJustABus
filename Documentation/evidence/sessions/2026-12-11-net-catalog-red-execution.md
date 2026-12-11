# Sessão S-20261211-D15 — Execução do catálogo Red

| Campo | Valor |
|---|---|
| Data | 2026-12-11 |
| Membro responsável | David Gregório |
| Ferramenta / modelo | Codex / GPT-6 |
| Fase | testing |
| Refs | PL7, TASK-NET-08, AC-01/13, FD-05, ADR-0012 |
| Autonomia | A2 |
| Base | `b9995f5` em `test/net-catalog`, com `186cb18` integrado |
| Esforço humano (min) | |

## Objetivo e intervenção humana

David autorizou a prova Red em PostgreSQL descartável após a integração da NET-07 e manteve a aprovação dos 12 casos e da fixture registada em `S-20261211-D12`. Pediu a verificação de falhas por asserção, a remoção da variável de ativação no fim e a paragem antes do Green.

## Resultado e validação executada

`npx.cmd tsx --test backend/core-api/test/integration/network-catalog.test.ts` com `NET_CATALOG_RED=1` terminou com exit 1 e 12 falhas funcionais após a preparação da fixture no PostgreSQL 17.2. Sem a ativação e sem URL de teste, o mesmo comando terminou com exit 0 e 12 casos ignorados. `npm.cmd run lint`, `npm.cmd run typecheck` e `git diff --check` terminaram com exit 0. Os resultados individuais constam da [validação NET-08](../../../.ai/sdd/specs/network-consultation/validation.md#task-net-08--catálogo-red).

## Limitações e reflexão

A primeira tentativa parou por restrições do sandbox Windows no `initdb` e no arranque do `tsx`. A repetição em execução local isolada permitiu chegar às asserções aprovadas sem alterações aos testes. Nos recursos ausentes, a asserção do tipo de media falhou antes da verificação do código Problem Details.
