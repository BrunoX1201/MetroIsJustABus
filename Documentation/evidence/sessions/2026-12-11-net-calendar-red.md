# Sessão S-20261211-D05 — Calendário Red

| Campo | Valor |
|---|---|
| Data | 2026-12-11 |
| Membro responsável | David Gregório |
| Ferramenta / modelo | Codex / GPT-6 |
| Fase | testing |
| Refs (FR/REQ/TASK/PL) | PL7, TASK-NET-04, FD-01/02, DD-04, AC-02/03/11/12/18 |
| Autonomia (A0–A3) | A2 |
| Commits / PR | |
| Esforço humano (min) | |

## Objetivo e contexto fornecido

Preparar e executar os testes unitários Red do calendário NET com Node 24, a spec NET, o contrato de rede e a DV-11. Revisão PL6 aprovada pelo Bruno no PR #46. OQ-11 continua pendente.

## Instruções representativas

- «Os testes devem conter desde já todas as asserções sobre os resultados temporais aprovados.»
- «Garantir que o teste de independência de TZ valida efetivamente o fuso recebido e, na futura fase Green, executa o módulo real.»

## Resultado

Sete testes com valores literais e um módulo vazio aprovado. O Red expôs as operações ausentes. As provas temporais Green e as provas HTTP/PostgreSQL ficam nas tarefas identificadas na validação NET.

## Intervenção humana

| # | Momento | Tipo | Descrição |
|---|---|---|---|
| 1 | Antes de escrever | Decisão | David aprovou a matriz, as assinaturas internas, o módulo vazio, a execução com três fusos e a ativação temporária do Red. |

## Findings e defeitos

| # | Descrição | Detetado por | Decisão | Retrabalho |
|---|---|---|---|---|
| 1 | O tipo genérico do auxiliar de asserção produziu `TS2322` no primeiro typecheck. | tests | Manter a verificação de função em execução e explicitar o tipo de retorno após a asserção. | Corrigido e revalidado. |

## Validação executada

Comandos e condições de execução na [validação NET-04](../../../.ai/sdd/specs/network-consultation/validation.md#task-net-04--calendário-red). Red com exit 1 e sete falhas por asserção. Modo normal com exit 0 e sete `todo`. O typecheck do Core e o ESLint dos dois ficheiros passaram. As tentativas bloqueadas pelo PowerShell e pela sandbox e o problema da instalação local de AJV foram registados na validação.

## Reflexão

A aprovação prévia permitiu fixar os resultados temporais e a fronteira com os testes de aceitação. Com um módulo vazio, a evidência inicial demonstra que a interface funcional está em falta. A evidência da conversão em fusos de sistema distintos depende da NET-05.
