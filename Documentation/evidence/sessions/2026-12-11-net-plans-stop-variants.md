# Sessão S-20261211-D26 — Filtro semanal das passagens por paragem

| Campo | Valor |
|---|---|
| Data | 2026-12-11 |
| Responsável | David Gregório |
| Ferramenta / modelo | Codex / GPT-6 |
| Fase | review;testing;implementation;docs |
| Refs | PR #104, TASK-NET-10/11, AC-03/18, DV-11 |
| Autonomia | A2 |
| Base | `e060421`, branch `test/net-plans` |
| Esforço humano (min) | |

A revisão aprovada do Miguel pediu excluir candidatos de variantes incompatíveis com a data de serviço de cada passagem. David autorizou a correção local para revisão humana e aprovou explicitamente a alteração do cenário J. Essa aprovação ocorreu depois do Green D24, cujo registo histórico foi preservado.

O caso M falhou por asserção na base e passou com o novo filtro SQL. Foram preservadas as asserções existentes. A comparação de Portagem com o seed operacional registou 5 744 → 3 042 queries no primeiro pedido e 3 008 → 306 nos cinco seguintes. As medianas dos cinco pedidos seguintes foram 372 → 131 ms. A metodologia, amostras e rastreabilidade constam da [validação NET](../../../.ai/sdd/specs/network-consultation/validation.md).

Em PostgreSQL descartável, a suite NET-10 passou com 13 aprovações e a regressão NET/DIS com 141 aprovações e um ignorado por OQ-11. Lint, typecheck, build e verificação de espaços passaram. As alterações ficaram locais para revisão humana.
