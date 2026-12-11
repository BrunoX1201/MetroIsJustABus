# Sessão S-20261211-D24 — Consultas Green NET

| Campo | Valor |
|---|---|
| Data | 2026-12-11 |
| Membro responsável | David Gregório |
| Ferramenta / modelo | Codex / GPT-6 |
| Fase | implementation;testing;docs |
| Refs | TASK-NET-10/11, AC-02–06/13/14/16–18, ADR-0015, PR #94/#99 |
| Autonomia | A2 |
| Commits / PR | Base `375d530` |
| Esforço humano (min) | |

## Objetivo e contexto

David autorizou a NET-11 após a execução Red D23. A branch permaneceu `test/net-plans`. Confirmados o ID D24 livre e as alterações remotas de VAL/CI em `66a5016`, sem mudança das operações NET.

## Instruções representativas

1. «Reutiliza a infraestrutura HTTP, os mecanismos de erro, o calendário e o motor de materialização existentes.»
2. «Não extrapoles os UUIDs determinísticos para horários ou datas que não pertençam ao mapa de referência.»
3. «Os 12 cenários preparados devem passar, sem enfraquecer as asserções.»

## Resultado e intervenção humana

As quatro consultas públicas do plano base, os UUIDs fixos dos pares D0/D1 e a reutilização do leitor integrado ficaram implementados localmente. Os detalhes cumprem o schema com a vista base `scheduled`. O pedido de continuação chegou enquanto eram recolhidos os resultados da suite global. A revisão humana e o PR ficam pendentes.

## Findings e defeitos

- O primeiro Green passou 11/12. J mostrou que o seed de quinta-feira está vigente e tem duas passagens civis de sexta-feira. A asserção foi corrigida para exigir essas previsões exatas. Foi também reforçada a asserção do objeto `effectiveView` nos detalhes.
- A suite global observou uma falha AC-39 após SIGTERM e um todo de VAL-05/OBS-05. Foram reproduzidos com o mesmo resultado no commit base extraído numa pasta descartável.
- A fonte de relógio de `findTrips`, o fallback da publicação futura e os limites longos/abertos foram revistos. A decisão sobre o fallback e a salvaguarda de OQ-9 mantêm-se pendentes. Não houve alteração de comportamento DIS nesses pontos.

## Validação executada

Green 12/12. Regressão NET/DIS 140 aprovações, 1 ignorado por OQ-11 e 0 falhas. Suite global exit 1 pela falha AC-39 reproduzida na base. Lint, typecheck, build e verificação de espaços exit 0. Os dois clusters PostgreSQL foram encerrados e removidos. Detalhes e comparação com Red constam da [validação NET](../../../.ai/sdd/specs/network-consultation/validation.md#task-net-11--consultas-green).

## Reflexão

A prova Green chegou às asserções que o Red não podia executar, incluindo a passagem do serviço anterior e o mapeamento de erros SQL do Core. A execução contra a base permitiu classificar a falha global sem modificar a suite alheia.
