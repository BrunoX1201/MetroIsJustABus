# Sessão S-20261210-G12 — handoff de workers em produção

| Campo | Valor |
|---|---|
| Data | 2026-12-10 |
| Membro responsável | Gonçalo Silva |
| Ferramenta / modelo | Codex / GPT-6 |
| Fase | implementação; testes; deployment; documentação |
| Refs | ADR-0014; NFR-1; NFR-3; PR #48 |
| Autonomia | A3 |
| Commits / PR | PR por abrir |
| Esforço humano (min) | Por preencher |

## Objetivo e contexto fornecido

Preparar contentores worker separados e a passagem de dono durante deploy e rollback, antes de ativar eventos em produção. Foram lidos o ADR-0014, o Compose, os scripts e o teste de rollback existentes.

## Instruções representativas

- "Contentores dos workers + passagem de cor (handoff) no deploy/rollback (ADR-0014), antes de ligar eventos em produção."
- "Corrige sempre que possa haver conflitos no CSV e noutras coisas."

## Resultado

O Compose mantém os HTTP com `WORKERS=off` e define `core-worker` e `notification-worker` no perfil explícito `workers`, com `WORKERS=on` e `restart: "no"`. Os scripts verificam a posse anterior, impedem operações simultâneas, param os workers antigos, esperam pelos novos, transferem o proxy e repõem o dono anterior se o arranque ou o smoke falhar. A ativação fica `off` por omissão até o código dos dois serviços fornecer modo worker, `/worker-health` e drenagem em SIGTERM; o ensaio real com eventos continua pendente.

## Intervenção humana

Nenhuma nesta sessão. O ADR-0014 já tinha sido aceite pela equipa no PR #56.

## Findings e defeitos

| # | Descrição | Detetado por | Decisão | Retrabalho |
|---|---|---|---|---|
| 1 | O primeiro teste de deploy terminou no `mapfile` indisponível no Bash 3 do Mac, depois de executar o fluxo relevante. | testes | O teste descartável omite apenas a retenção de backups, que não faz parte do handoff. | 1 |
| 2 | O Compose inicial incluía `WORKERS=off` duas vezes no Core e omitia-o em notificações. | ai-self-review | Corrigido antes de validar o Compose. | 1 |

## Validação executada

- Vermelho: `bash scripts/test-worker-handoff.sh` terminou com `Old workers remained active after promotion.` (exit 1) antes da alteração dos scripts.
- Verde: `bash scripts/test-worker-handoff.sh` passou nos casos de deploy e rollback bem-sucedidos, falha no arranque dos workers de destino e falha do smoke público, usando Docker simulado.
- `bash scripts/test-rollback-production.sh`, `bash -n scripts/deploy-production.sh scripts/rollback-production.sh scripts/worker-handoff.sh scripts/test-worker-handoff.sh` e `git diff --check` passaram.
- `docker compose -f deploy/prod/app.compose.yaml config --quiet` passou com variáveis de teste; `config --services` mostrou quatro serviços sem perfil e seis com `--profile workers`.
- **Não executado:** passagem real com dois pares de contentores, evento durante a lacuna, drenagem do relay/consumidor, reboot da VM. Dependem da implementação de Miguel e de ativação controlada.

## Reflexão

Os testes com Docker simulado permitiram verificar a ordem de operações e as recuperações sem tocar na VM. Não demonstram que os futuros processos drenam trabalho nem que o endpoint de saúde representa os ciclos; essa evidência precisa de um ensaio integrado antes de ligar eventos.
