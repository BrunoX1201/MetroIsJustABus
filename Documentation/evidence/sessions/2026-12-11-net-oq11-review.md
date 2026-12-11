# Sessão S-20261211-D10 — Terceira revisão do calendário NET

| Campo | Valor |
|---|---|
| Data | 2026-12-11 |
| Membro responsável | David Gregório |
| Ferramenta / modelo | Codex / GPT-6 |
| Fase | testing;docs |
| Refs | PR #81, TASK-NET-05, TASK-NET-07, OQ-11, R-06, DV-11 |
| Autonomia | A2 |
| Commits / PR | `6c8e0b2` (base) |
| Esforço humano (min) | |

## Objetivo e contexto

Responder na branch NET de persistência aos pontos da terceira revisão de Miguel no PR #81, sem alterar esse PR. David pediu a confirmação da validação de origem, o registo do acordo dos três participantes e uma regressão unitária para a inversão de março.

## Instruções representativas

- «Não duplicar a validação dentro de splitExtendedTime.»
- «Não fechar formalmente OQ-11 sem confirmação da equipa.»

## Resultado

O importador foi verificado no código e em PostgreSQL descartável. O teste unitário confirma os dois instantes UTC e a inversão. O registo separa o acordo de Bruno, David e Miguel da confirmação formal e da prova integrada da ordem persistida.

## Intervenção humana

David autorizou o âmbito, a documentação do acordo e o teste de regressão. A prova de formatos inválidos e de `26:29:28` foi executada como diagnóstico. A sua automatização permanente ficou proposta.

## Validação executada

Ver [validação NET](../../../.ai/sdd/specs/network-consultation/validation.md#seguimento-da-terceira-revisão-do-pr-81). Passaram os 21 testes aplicáveis e o diagnóstico de formatos. As verificações usaram PostgreSQL descartável. O lint passou. O typecheck passou após repor as dependências do lockfile, que estavam desatualizadas após o merge.

## Reflexão

O teste unitário verifica a conversão sem atribuir ao calendário a responsabilidade pela ordem persistida. O diagnóstico de importação fornece evidência de fronteira, mas ainda precisa de cobertura permanente para assinalar regressões automaticamente.
