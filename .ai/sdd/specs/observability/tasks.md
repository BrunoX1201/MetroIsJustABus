# Tarefas — Observabilidade (`observability`)

**Requisitos do projeto cobertos:** NFR-6, NFR-8 · **Estado:** rascunho PL6, aguarda revisão humana · 2026-12-08

**Alvo mínimo:** AC-01 a AC-11, incluindo falha causal de validação (AC-08), indisponibilidade de notificações (AC-09), compra (AC-10) e perturbação através de três componentes (AC-11). Os cenários de sistema ficam condicionados à integração dos fluxos de domínio em `main`.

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

| ID | Tarefa | AC | Área | Depende de | Concluída quando… |
|---|---|---|---|---|---|
| TASK-OBS-01 | **Revisão humana:** confirmar ou corrigir FD-01 a FD-03 e DD-01 a DD-04 em `review.md`; rever este `tasks.md`. | Todos | Spec OBS | — | Revisor identificado e decisões registadas; OQ-1 fechada. Nenhum código antes disso. |
| TASK-OBS-02 | **Contratos e ADR:** documentar `X-Trace-Id`, `/metrics`, `/ready` e correlação de eventos nos contratos afetados; escrever ADR-0011 após decisão humana. | AC-01 a 06, AC-10/11 | `backend/contracts/`; `Documentation/adr/` | OBS-01 | Contratos e ADR revistos antes de alterar serviços. |
| TASK-OBS-03 | **Testes vermelhos:** criar testes por AC para middleware, correlação, métricas e readiness. Separar os testes de sistema condicionados. | AC-01 a 06 | `backend/*/src/` | OBS-02 | Falhas iniciais por asserção (não por ambiente) registadas em `validation.md`. |
| TASK-OBS-04 | Implementar logger JSON e middleware em `@metro/shared`, aplicá-los aos três backends. | AC-01/02 | `backend/shared/`; três backends | OBS-03, PR #17 em `main` | Logs e cabeçalhos dos três serviços passam os testes; sem segredos/corpos. |
| TASK-OBS-05 | Propagar correlação em chamadas internas, outbox, relay e eventos, preservando idempotência e prazo. | AC-03/04/10/11 | Backends; eventos | OBS-04; funcionalidades produtoras/consumidoras em `main` | Testes de integração dos fluxos reais passam com o mesmo ID. |
| TASK-OBS-06 | Expor `/metrics` e `/ready` em cada backend; instrumentar pedidos e dependências reais. | AC-05/06 | Três backends | OBS-03; clientes reais de BD e RabbitMQ dos PRs de domínio em `main` | Testes de rota, rótulos e falha de cada dependência real passam. |
| TASK-OBS-07 | Versionar Prometheus, datasource e dashboard Grafana; manter alvos blue/green e atualizar o rótulo `active` em deploy/rollback. | AC-07/09 | `deploy/prod/` | OBS-06; PR #19 em `main` | Dashboard mostra serviço parado como `up=0` e distingue cor ativa. |
| TASK-OBS-08 | Executar compra, validação com Core parado/reposto, perturbação e notificação parada/reposta. | AC-03/04/07 a 11 | Stack integrada; `validation.md` | OBS-05 a 07; fluxos de domínio em `main` | Evidência real com comandos, tempo observado, SHA e resultados em `validation.md`. |
| TASK-OBS-09 | Completar `validation.md`, rastreabilidade, CI e evidência da sessão de IA. | Todos | Spec OBS; CI | Contínua | Cada resultado declarado tem comando ou run correspondente. |

## Tarefas bloqueadas ou condicionadas

- OBS-04 depende do merge do PR #17; não recuperar código das branches `feat-*` fechadas.
- OBS-05 e parte de OBS-08 dependem dos fluxos reais de validação/eventos. Até lá, não se afirma que NFR-6 foi demonstrado entre serviços.
- OBS-06 depende dos clientes reais de BD e RabbitMQ dos PRs de domínio integrados em `main`; sem eles, o teste de readiness só cobre a rota.
- OBS-02 depende de ADR-0011 reservado; a redação e o código aguardam a confirmação humana de FD-01 e DD-01/DD-03.
- OBS-07 e a falha no dashboard dependem da stack de produção do PR #19 e da capacidade da VM. A aprovação deste `tasks.md` não autoriza por si só ativar produção.
