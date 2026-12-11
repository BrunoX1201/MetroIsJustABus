# Sessão S-20261210-30 — Trabalho autónomo em `disruptions` e `notifications`

| Campo | Valor |
|---|---|
| Data | 2026-12-10 |
| Membro responsável | Miguel Pereira |
| Ferramenta / modelo | Claude Code (desktop) / Claude Opus 5.5, com 3 subagentes |
| Fase | implementation; testing; docs; ci-cd |
| Refs (FR/REQ/TASK/PL) | FR-19..FR-21, NFR-1, NFR-3; TASK-DIS-02, 04, 08; TASK-NOT-02..11, 14 |
| Autonomia (A0–A3) | A2 (commits locais sem push; o Miguel reviu antes dos PRs) |
| Commits / PR | Branches locais `feat/shared-events`, `feat/notifications-service`, `feat/disruptions-effective-view`, `docs/disruptions-openapi`, `docs/notifications-openapi`; publicados depois nos PR #68 e #69 (sessões M01 e M03) |
| Esforço humano (min) | 5 durante a sessão (só o pedido inicial); a revisão foi feita nas sessões seguintes |

## Objetivo e contexto fornecido

O Miguel pediu ao agente que fizesse **tudo o que não dependia de mais ninguém** em `disruptions` e `notifications`, com *worktrees* e commits locais, sem push. O contexto foi o habitual: `AGENTS.md`, *steering*, as specs revistas (`tasks.md` aprovados), os contratos do Dia 0 (`backend/contracts/events/`) e os ADR-0003, 0005 e 0008. As tarefas dependentes de outros (DIS-03, 05..07, 09+, NOT-12, NOT-13) ficaram de fora.

## Instruções representativas

- "Faz tudo o que não dependa de ninguém, em *worktrees*, commits locais, sem push."
- Regras herdadas do `AGENTS.md`: testes primeiro, vermelhos por asserção antes de implementar; uma `TASK-*` de cada vez.

## Resultado

- OpenAPI de `disruptions` (endpoints no `core-api.yaml`) e do `notification-service` (TASK-DIS-02, TASK-NOT-02).
- Biblioteca `@metro/shared/events` (envelope, `publish`, `consume`, TASK-DIS-04) e uma versão local de `@metro/shared/auth`.
- Vista efetiva como função pura (TASK-DIS-08).
- Serviço de notificações completo: migração, rotas de subscrições/preferências/caixa, consumidor com deduplicação e verificação de versão, textos da DD-06, `compose.yaml`, `scripts/dev.mjs`, Dockerfile e CI (TASK-NOT-03..11, 14).

## Intervenção humana

| # | Momento | Tipo | Descrição |
|---|---|---|---|
| 1 | Início | decisão | Âmbito: só o que não depende de outros; sem push. |
| 2 | Depois (M01) | correção | O `@metro/shared/auth` local duplicava o trabalho do Bruno (PR #59). Foi trocado pelo de `main` no *rebase*. |
| 3 | Depois (#49, M01) | correção | O Bruno pediu que a cópia local seguisse a API da spec `accounts-access` (`5fd620c`). |
| 4 | Depois (revisão do #69, M03) | correção | `CONSUMER_ENABLED` passou a `WORKERS=on|off` (ADR-0014) e o consumidor ficou desligado em produção. |

## Findings e defeitos

| # | Descrição | Detetado por | Decisão | Retrabalho |
|---|---|---|---|---|
| 1 | AC-09 e AC-22: os dados de teste tinham eventos "marcador" que também afetavam `L1`, por isso os testes falhavam com código correto. | testes | Testes corrigidos segundo o texto dos AC (os AC não mudaram). **Ficou para revisão humana.** | 1 |
| 2 | Testes de integração instáveis: dois ficheiros com filas ligadas a `disruption.*` na mesma *exchange* processavam os eventos um do outro (deadlock 40P01 no `TRUNCATE`). | testes | `--test-concurrency=1` no *script* `test`; nenhuma asserção mudou. | 1 |
| 3 | Erro de tipo num teste. | typecheck | Corrigido. | 0 |
| 4 | Fundação partilhada (`auth`) feita localmente em paralelo com a do Bruno. | humano (Miguel, Bruno) | Trocada pela de `main` (M01). | 1 |
| 5 | Primeira execução vermelha não servia de *baseline* (o 404 HTML do Express partia o `JSON.parse` do *helper*; a DLQ não existia no *stub*). | ai-self-review | *Helper* e topologia do teste corrigidos antes de contar o vermelho. | 1 |

## Validação executada

Dos registos do CSV e do `notifications/validation.md` (não repetidos nesta sessão de escrita):

- Vermelhos por asserção: events 12/12, auth 7/9, NOT-05 26/26, DIS-08 20/27.
- Verdes: shared 20/20; notification-service 53/53 em 3 execuções seguidas; DIS-08 27/27; AC-09/AC-10 20 vezes seguidas, 20/20.
- Redocly lint sem erros; `lint`, `typecheck` e `build` com exit 0; *smoke* em contentores com exit 0 (frontend em `127.0.0.2` porque a porta 8080 estava ocupada).

Não verificado nesta sessão: o pipeline do GitHub (só correu nos PR #68/#69, verde); o passo de `migrate` do `notification-service` no `deploy-production.sh` (ADR-0010, plataforma).

## Reflexão

O agente fez em poucas horas um serviço completo e testado, porque as specs e os contratos estavam fechados antes. Falhou onde o trabalho tocava fundações de outros: construiu um `auth` próprio em vez de esperar pelo do Bruno, e escolheu uma variável de arranque do consumidor que não servia o blue-green simultâneo. As duas coisas foram apanhadas por pessoas (*rebase*, revisão do PR), não pelos testes. Numa próxima vez, o pedido autónomo deve listar as fundações partilhadas que estão em curso noutro branch.
