# Sessão S-20261211-M03 — Persistência, registo e *outbox* de `disruptions` (ESBOÇO)

> **Esboço escrito pela sessão S-20261211-M06 enquanto a M03 ainda corria** (11/12, manhã). Só tem o que se via no branch `feat/disruptions-persistence` nessa altura. A sessão M03 (ou o Miguel) completa os campos marcados *por preencher* quando acabar.

| Campo | Valor |
|---|---|
| Data | 2026-12-11 |
| Membro responsável | Miguel Pereira |
| Ferramenta / modelo | Claude Code (desktop) / Claude Opus 5.5 |
| Fase | implementation; testing |
| Refs (FR/REQ/TASK/PL) | FR-6, FR-7, FR-8, FR-21; TASK-DIS-05..11 (âmbito pedido); R-21 |
| Autonomia (A0–A3) | A2 (sem push sem autorização) |
| Commits / PR | `f20de37` (testes vermelhos), `dfc2595` (migrações, TASK-DIS-05); resto *por preencher* |
| Esforço humano (min) | *por preencher* |

## Objetivo e contexto fornecido

Implementar, a partir de `main` com os branches `docs/disruptions-openapi` e `feat/disruptions-effective-view` juntos, as tarefas de `disruptions` que já não dependiam de ninguém: tabelas e *outbox* (DIS-05), registo/alteração/fim com auditoria e idempotência (DIS-06, 09, 10), *relay* do *outbox* (DIS-07) e o que se seguir até DIS-11. Trabalho no *worktree* `C:\Users\Miguel\dev\metro\dis-persist`.

## Resultado (até ao momento do esboço)

- TASK-DIS-05: testes vermelhos das tabelas `disruptions` e `outbox_events` (`f20de37`) e migrações (`dfc2595`).
- Por *commitar* nessa altura: módulo `outbox`, `disruptions.service.ts`, `network.ts` (acesso à rede) e o seu *helper* de teste, alterações em `app.ts`.

## Intervenção humana

| # | Momento | Tipo | Descrição |
|---|---|---|---|
| 1 | DIS-05 | decisão (a confirmar) | As FK para as tabelas da rede ficam para uma migração posterior, porque as migrações de `network-consultation` ainda não estão em `main` (R-21). *Confirmar se foi decisão do Miguel ou proposta do agente.* |

## Findings e defeitos

*Por preencher.*

## Validação executada

*Por preencher* (só comandos que a sessão correu de facto).

## Reflexão

*Por preencher.* A ter em conta: a dependência de `network-consultation` (David) obrigou a adiar as FK, o que deixa a integridade referencial dos alvos fora da base até essa migração existir.
