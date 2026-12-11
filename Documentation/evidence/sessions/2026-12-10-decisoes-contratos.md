# Sessão S-20261210-M02 — *Rebase* e decisões dos contratos DIS-02, NOT-02 e DIS-08

| Campo | Valor |
|---|---|
| Data | 2026-12-10 |
| Membro responsável | Miguel Pereira |
| Ferramenta / modelo | Claude Code (desktop) / Claude Opus 5.5 |
| Fase | docs; implementation; review |
| Refs (FR/REQ/TASK/PL) | TASK-DIS-02, TASK-NOT-02, TASK-DIS-08; REQ-DIS-11; REQ-NOT-02; ADR-0012 |
| Autonomia (A0–A3) | A2 (sem push; as escolhas foram do Miguel, uma a uma) |
| Commits / PR | `d2692f0`, `2e47986` (`docs/disruptions-openapi`); `c98fde7` (`docs/notifications-openapi`); `832893a`, `7351dfe` (`feat/disruptions-effective-view`). Sem PR à data deste registo |
| Esforço humano (min) | 25 |

## Objetivo e contexto fornecido

Três branches da sessão S-20261210-30 estavam atrás de `main` e tinham `TODO(OQ)` nos contratos. O agente fez o *rebase* e apresentou cada escolha em aberto, com opções e recomendação, para o Miguel decidir. Trabalho em três *worktrees* (`dis-openapi`, `not-openapi`, `dis-view`).

## Instruções representativas

- "Faz o *rebase* dos três sobre `main` e mostra-me as escolhas uma a uma, com recomendação."

## Resultado

- Conflitos nos OpenAPI resolvidos por união (os endpoints de `main` e os novos).
- 12 escolhas aplicadas: `UtcInstant` de `main` sem milissegundos; filtros nos alvos registados com E; id não UUID → 404; `endsAt: null` = omitido; `description: null` apaga; ids repetidos → 400 e máximo 100; subscrições da mais antiga para a mais recente; 500 do NOT-02 = `internal-error` (ADR-0012); desempate de `applied` por `id`, com teste vermelho primeiro.
- Notas para as outras sessões na pasta partilhada (`M02-contract-decisions.md`).

## Intervenção humana

| # | Momento | Tipo | Descrição |
|---|---|---|---|
| 1 | Escolhas DIS-02 | decisão | O Miguel escolheu cada opção (filtros, 404, `null`, limites). |
| 2 | Escolhas NOT-02 | decisão | Ordem das subscrições; 500 alinhado com o ADR-0012. |
| 3 | `InternalError` do `core-api.yaml` | decisão | Fica `about:blank` (diferente do *middleware*); nota para o Bruno. |

## Findings e defeitos

| # | Descrição | Detetado por | Decisão | Retrabalho |
|---|---|---|---|---|
| 1 | O `sed` usado no *rebase* para tirar o `.000` dos instantes apanhou também exemplos de bilhetes (de outra funcionalidade). | ai-self-review (no diff) | Revertido nesses exemplos antes de qualquer push. | 1 |
| 2 | O `InternalError` partilhado do `core-api.yaml` diz `about:blank` e o *middleware* envia `internal-error`. | ai-self-review | Não corrigido (escolha do Miguel); a levantar com o Bruno. | 0 |

## Validação executada

- `redocly 2.90.0 lint`: `core-api.yaml` código 0 (5 avisos já em `main`); `notification-service.yaml` código 0 (2 avisos em `/metrics` e `/ready`).
- Teste novo do desempate vermelho por asserção, depois `effective-view` 28/28.
- Raiz: `lint` e `typecheck` código 0. `core-api`: 105 testes, 53 pass, 0 fail, 47 *skipped* sem PostgreSQL, 5 todo.
- `build` não corrido.

## Reflexão

O formato "uma pergunta, opções, recomendação" funcionou: 12 escolhas fechadas sem o agente inventar regras. O defeito do `sed` mostra que substituições em massa feitas pelo agente têm de ser revistas no diff completo, não só nos ficheiros que se queria mudar.
