# Sessão S-20261211-D30 — Execução Red da vista efetiva NET

| Campo | Valor |
|---|---|
| Data | 2026-12-11 |
| Membro responsável | David Gregório |
| Ferramenta / modelo | Codex / GPT-6 |
| Fase | testing;docs |
| Refs | TASK-NET-14; REQ-NET-11; NET AC-10/21; DIS AC-13–19/34/36/37 |
| Autonomia | A2 |
| Commits / PR | Base `00d1343`; branch `test/net-effective-view` |
| Esforço humano (min) | |

David aprovou a matriz A–L antes da escrita e execução. Pediu duas ocorrências do mesmo horário com percursos diferentes, fim entre partidas com relógio controlado, medição separada das escritas legítimas da materialização e reutilização da injeção de falhas de NET-10 para Problem Details.

A suite usa Core e NetworkReader reais, PostgreSQL 17.2 descartável, migrações e seed operacional, registo de perturbações com conta staff e consultas de detalhe anónimas. O teste G usa uma fixture de versão publicada para a prova HTTP. A publicação STF ponta a ponta e a prova de browser DIS AC-26 continuam pendentes.

As duas execuções da suite deram 3 aprovações, 9 falhas funcionais e 0 ignorados. DIS calculou os efeitos esperados em B–J, mas o HTTP devolveu a vista base `scheduled`. As provas de controlo A, K e L passaram. O lint inicial detetou uma variável não usada no ficheiro novo. A repetição de lint, typecheck e a verificação de espaços passaram. Foi registado o [resultado individual e ambiente](../../../.ai/sdd/specs/network-consultation/validation.md#task-net-14--vista-efetiva-red) sem implementar Green.
