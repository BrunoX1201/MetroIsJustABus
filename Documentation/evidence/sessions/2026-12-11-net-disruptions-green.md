# Sessão S-20261211-D31 — Vista efetiva Green no HTTP

| Campo | Valor |
|---|---|
| Data | 2026-12-11 |
| Membro responsável | David Gregório |
| Ferramenta / modelo | Codex / GPT-6 |
| Fase | implementation;testing;docs |
| Refs | TASK-NET-20; TASK-DIS-12; REQ-NET-11; NET AC-10/21 |
| Autonomia | A2 |
| Commits / PR | Base `00d1343`, branch `test/net-effective-view` |
| Esforço humano (min) | |

David aprovou os resultados Red D30 e autorizou o Green sem alterações aos testes, contratos ou frontend. O pedido trouxe `[MINUTOS]` como valor para D30, pelo que o campo continua por preencher até indicação numérica. A suite e a evidência individual D30 foram preservadas.

Os dois detalhes passaram a chamar `disruptionsService.effectiveFor` e a acrescentar `expectedAt` em UTC para atrasos. A vista não é substituída artificialmente em caso de falha. A escolha de efeitos e precedência continua na DIS.

Em PostgreSQL 17.2 descartável, as suites dirigidas obtiveram 12/12 e 13/13. A regressão NET/DIS teve 153 aprovações, 0 falhas e um ignorado por OQ-11. A seleção complementar de contratos, trace e relay teve quatro aprovações e quatro ignorados por falta de RabbitMQ. O teste do frontend falhou inicialmente ao arrancar `tsx` no sandbox Windows e teve 12/12 na repetição fora do sandbox. Lint, typecheck, build e verificação de espaços passaram.

O âmbito validado e as provas pendentes de browser, publicação STF e OQ-9 constam da [validação NET](../../../.ai/sdd/specs/network-consultation/validation.md#task-net-20--vista-efetiva-green-no-http).
