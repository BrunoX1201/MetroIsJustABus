# Sessão S-20261211-D06 — Calendário Green

| Campo | Valor |
|---|---|
| Data | 2026-12-11 |
| Membro responsável | David Gregório |
| Ferramenta / modelo | Codex / GPT-6 |
| Fase | implementation |
| Refs (FR/REQ/TASK/PL) | PL7, TASK-NET-05, REQ-NET-03/04/05, AC-02/03/11/12/18 |
| Autonomia (A0–A3) | A2 |
| Commits / PR | Base Red `53b7aa7` |
| Esforço humano (min) | |

## Objetivo e contexto fornecido

Implementar as quatro operações de calendário aprovadas na NET-04, com DV-11, `Europe/Lisbon` explícito e asserções temporais da base Red.

## Instruções representativas

- «Preserva integralmente os cenários e as asserções funcionais aprovadas.»
- «Para os testes de integração, utiliza exclusivamente PostgreSQL descartável e as configurações de teste aprovadas.»

## Resultado

As quatro operações usam a API nativa de datas e `Intl.DateTimeFormat`. Os sete testes passaram, incluindo a execução real da conversão sob três valores de `TZ`. A fase Green retirou a infraestrutura temporária Red. OQ-11 mantém-se aberta.

## Intervenção humana

| # | Momento | Tipo | Descrição |
|---|---|---|---|
| 1 | Antes da implementação | Decisão | David autorizou a NET-05 com as quatro assinaturas e os cenários previamente aprovados, a remoção da infraestrutura Red e o uso de PostgreSQL descartável. |

## Findings e defeitos

Nenhum defeito observado na implementação. O daemon Docker estava indisponível e condicionou a prova com RabbitMQ.

## Validação executada

Comandos e contagens na [validação NET-05](../../../.ai/sdd/specs/network-consultation/validation.md#task-net-05--calendário-green). Os sete testes de calendário passaram. O lint, o typecheck, o build e a suite de regressão com PostgreSQL descartável terminaram com exit 0. A suite de regressão teve zero falhas contabilizadas, 35 testes ignorados por ausência de RabbitMQ e 13 `todo` de OBS.

## Reflexão

Os valores literais da NET-04 permitiram comparar os resultados sem alterar cenários durante a implementação. A execução de processos com fusos distintos verificou a independência da configuração da máquina em Windows. A aceitação HTTP e a prova de materialização continuam nas tarefas próprias.
