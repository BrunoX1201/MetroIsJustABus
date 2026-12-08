# Tarefas — Observabilidade (`observability`)

**Requisitos do projeto cobertos:** NFR-6, NFR-8 · **Estado:** rascunho PL6, aguarda revisão humana · 2026-12-08

**Alvo mínimo:** AC-01 a AC-08, com uma falha de dependência visível no dashboard e um pedido de validação correlacionado nos logs dos serviços. As demonstrações dependentes de outras funcionalidades ficam explicitamente bloqueadas até estas entrarem em `main`.

| Requisito | Implementação | Validação |
|---|---|---|
| REQ-OBS-01 | TASK-OBS-04 | TASK-OBS-03, TASK-OBS-08 |
| REQ-OBS-02 | TASK-OBS-05 | TASK-OBS-03, TASK-OBS-08 |
| REQ-OBS-03 | TASK-OBS-06 | TASK-OBS-03, TASK-OBS-08 |
| REQ-OBS-04 | TASK-OBS-06 | TASK-OBS-03, TASK-OBS-08 |
| REQ-OBS-05 | TASK-OBS-07 | TASK-OBS-08 |
| REQ-OBS-06 | TASK-OBS-04 a 07 | TASK-OBS-08 |

## Ordem

`OBS-01 → OBS-02 → OBS-03 → OBS-04/05/06 → OBS-07 → OBS-08 → OBS-09`. Uma tarefa de código por commit/PR pequeno; testes de AC primeiro e falha por asserção registada em `validation.md`.

| ID | Tarefa | AC | Depende de | Concluída quando… |
|---|---|---|---|---|
| TASK-OBS-01 | **Revisão humana:** confirmar ou corrigir FD-01 a FD-03 e DD-01 a DD-04 em `review.md`; rever este `tasks.md`. | Todos | — | Revisor identificado e decisões registadas; OQ-1 fechada. Nenhum código antes disso. |
| TASK-OBS-02 | **Contratos e ADR:** documentar `X-Trace-Id`, `/metrics`, `/ready` e correlação de eventos nos contratos afetados; registar a decisão transversal em ADR. | AC-01 a 06 | OBS-01 | Contratos e ADR revistos antes de alterar serviços. |
| TASK-OBS-03 | **Testes vermelhos:** criar testes por AC para middleware, correlação, métricas e readiness. Separar os testes de sistema condicionados. | AC-01 a 06 | OBS-02 | Falhas iniciais por asserção (não por ambiente) registadas em `validation.md`. |
| TASK-OBS-04 | Implementar logger JSON e middleware em `@metro/shared`, aplicá-los aos três backends. | AC-01, AC-02 | OBS-03, PR #17 em `main` | Logs e cabeçalhos dos três serviços passam os testes; sem segredos/corpos. |
| TASK-OBS-05 | Propagar correlação em chamadas internas e eventos, preservando a semântica de idempotência e o prazo existente. | AC-03, AC-04 | OBS-04; funcionalidades produtoras/consumidoras | Testes de integração entre serviços e evento passam com o mesmo ID. |
| TASK-OBS-06 | Expor `/metrics` e `/ready` em cada backend; instrumentar pedidos e dependências reais. | AC-05, AC-06 | OBS-03 | Testes de rota, rótulos e falha de dependência passam. |
| TASK-OBS-07 | Versionar Prometheus, datasource e dashboard Grafana em `deploy/prod/`; configurar scrape da cor ativa e acesso local. | AC-07 | OBS-06; PR #19 em `main` | Configuração validada; dashboard mostra dados reais por serviço e cor. |
| TASK-OBS-08 | Executar cenário completo: parar/repor notificações e seguir uma validação pelos logs. | AC-03, AC-04, AC-07, AC-08 | OBS-05 a 07; stack integrada | Evidência real com comandos, tempo observado, SHA e resultados em `validation.md`. |
| TASK-OBS-09 | Completar `validation.md`, rastreabilidade, CI e evidência da sessão de IA. | Todos | Contínua | Cada resultado declarado tem comando ou run correspondente. |

## Condições explícitas

- OBS-04 depende do merge do PR #17; não recuperar código das branches `feat-*` fechadas.
- OBS-05 e parte de OBS-08 dependem dos fluxos reais de validação/eventos. Até lá, não se afirma que NFR-6 foi demonstrado entre serviços.
- OBS-07 e a falha no dashboard dependem da stack de produção do PR #19 e da capacidade da VM. A aprovação deste `tasks.md` não autoriza por si só ativar produção.
