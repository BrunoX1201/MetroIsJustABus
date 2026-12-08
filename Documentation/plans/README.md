# Planos para a entrega final (11/12/2026)

**Para começar já:** [`proximos-passos.md`](proximos-passos.md) (o que falta antes de começar e os primeiros passos) e [`duvidas.md`](duvidas.md) (todas as questões em aberto; opiniões por comentários no GitHub).

Ler por esta ordem:

1. [`../Requirements.md`](../Requirements.md): requisitos entregues na M1, fonte dos IDs FR/NFR. O `Requirements.pdf` é o mesmo documento.
2. [`2026-12-05-analise-requisitos.md`](2026-12-05-analise-requisitos.md): correções, lacunas, prioridades Must/Should/Could e **decisões propostas D-Q01..D-Q11, a aprovar pela equipa**. A secção 4.1 compara-as com as respostas já dadas nas branches `feat-*`.
3. [`../../.ai/sdd/INDEX.md`](../../.ai/sdd/INDEX.md): as **9 funcionalidades**, os FR/NFR que cada uma cobre, o dono, as dependências e o estado de cada ficheiro da spec.
4. [`2026-12-05-plano-equipa.md`](2026-12-05-plano-equipa.md): funcionalidades por membro, contratos entre funcionalidades, calendário, ponto de partida dos `tasks.md`, demo e relatório.
5. [`2026-12-05-fluxo-spec-agente.md`](2026-12-05-fluxo-spec-agente.md): como cada pessoa passa de uma funcionalidade aos 5 ficheiros da spec (PL6: `requirements`, `design`, `tasks`, `review`; PL7: `validation`), a um agente e a PRs, com os prompts.
6. [`2026-12-05-plano-deployment.md`](2026-12-05-plano-deployment.md): duas VMs (dev fixa e produção com blue-green), fases e verificações.

Contratos entre funcionalidades e serviços (os 4 do Dia 0 e os OpenAPI): [`../../backend/contracts/README.md`](../../backend/contracts/README.md).

Decisões de arquitetura (ADR): [`../adr/README.md`](../adr/README.md), com o modelo, as regras e a lista dos ADRs em falta.

Modelos dos ficheiros de spec: [`../../.ai/sdd/templates/`](../../.ai/sdd/templates/). Exemplo completo (PL6): [`../../.ai/sdd/specs/ticket-purchase/`](../../.ai/sdd/specs/ticket-purchase/).

Preparados com assistência de IA (Claude Code, Claude Opus 5.5) a 2026-12-05 e revistos a 2026-12-06 (requisitos certos; uma spec SDD completa por funcionalidade, segundo o PL5–PL7). Sessão registada em `Documentation/evidence/ai-sessions.csv` (S-20261206-01).
