# Sessão S-20261211-D14 — Integração operacional do seed NET

| Campo | Valor |
|---|---|
| Data | 2026-12-11 |
| Membro responsável | David Gregório |
| Ferramenta / modelo | Codex / GPT-6 |
| Fase | implementation;testing |
| Refs | PL7, TASK-NET-07, AC-15, ADR-0010/0014, PR #84 |
| Autonomia | A2 |
| Commits / PR | `3e369be` (base local), `6a1b27c` (revisão) |
| Esforço humano (min) | |

## Objetivo e decisões humanas

Bruno aprovou o esquema, o importador e o empacotamento e identificou a pendência de deployment. Gonçalo aprovou a sequência one-shot, pediu a instalação também em desenvolvimento e definiu as condições de sucesso, falha e rollback. David autorizou as alterações e os testes simulados.

## Resultado

O deploy de produção chama o seed após as migrações e antes da cor alvo. Em desenvolvimento, o Compose chama o seed antes do Core e o script de deploy desativa-o durante a recuperação da imagem anterior. O procedimento local sem contentores de aplicação está documentado.

## Validação executada

O teste Red simulado encontrou a chamada em falta antes da implementação. Sintaxe Bash e testes simulados de deploy e rollback passaram. Também passaram 26 testes NET, lint, typecheck, regressão e build. Ver [validação NET-07](../../../.ai/sdd/specs/network-consultation/validation.md#task-net-07--integração-operacional-do-seed) para os comandos e contagens.

## Limitações

Docker Desktop estava indisponível localmente. As provas de construção e smoke do CI referem-se ao commit revisto, anterior à alteração. A simulação não substitui a execução em contentores nem a prova do catálogo no ambiente de entrega.
