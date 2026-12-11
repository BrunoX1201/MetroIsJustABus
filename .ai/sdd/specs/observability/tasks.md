# Tarefas — Observabilidade (`observability`)

**Requisitos do projeto cobertos:** NFR-6, NFR-8 · **Estado:** decisões revistas por Miguel (PR #53), contratos integrados (PR #55), testes vermelhos integrados (PR #58), OBS-04 em revisão · 2026-12-10

**Alvo mínimo:** AC-01 a AC-12, incluindo falha causal de validação (AC-08), indisponibilidade de notificações (AC-09), compra (AC-10), perturbação através de três componentes (AC-11) e bloqueio público da monitorização (AC-12). Os cenários de sistema ficam condicionados à integração dos fluxos de domínio em `main`.

| Requisito | Implementação | Validação |
|---|---|---|
| REQ-OBS-01 | TASK-OBS-04 | TASK-OBS-03, TASK-OBS-08 |
| REQ-OBS-02 | TASK-OBS-05 | TASK-OBS-03, TASK-OBS-08 |
| REQ-OBS-03 | TASK-OBS-06 | TASK-OBS-03, TASK-OBS-08 (AC-12) |
| REQ-OBS-04 | TASK-OBS-06 | TASK-OBS-03, TASK-OBS-08 (AC-12) |
| REQ-OBS-05 | TASK-OBS-07 | TASK-OBS-08 |
| REQ-OBS-06 | TASK-OBS-04 a 07 | TASK-OBS-08 |

## Ordem

`OBS-01 → OBS-02 → OBS-03 → OBS-04/05/06 → OBS-07 → OBS-08 → OBS-09`. Uma tarefa de código por commit/PR pequeno; testes de AC primeiro e falha por asserção registada em `validation.md`.

| ID | Tarefa | AC | Área | Depende de | Concluída quando… |
|---|---|---|---|---|---|
| TASK-OBS-01 | **Revisão humana concluída:** FD-01 a FD-03, DD-01 a DD-04 e ordem de `tasks.md` confirmadas por Miguel em `review.md` (PR #53); correções R-07 a R-10 incorporadas nesta spec. | Todos | Spec OBS | — | Revisor identificado e decisões registadas; OQ-1 fechada. |
| TASK-OBS-02 | **Contratos e ADR integrados no PR #55:** `observability.md`, OpenAPI dos três serviços, `auth-token.md` e contrato de eventos documentam trace, autenticação, monitorização e correlação; ADR-0011 escolhe bloqueio público. | AC-01 a 06, AC-10 a 12 | `backend/contracts/`; `Documentation/adr/` | OBS-01 | PR de OBS-02 revisto e integrado antes de alterar serviços ou proxy. |
| TASK-OBS-03 | **Testes vermelhos:** criar testes por AC para middleware (incluindo `401` com token interno inválido), correlação, métricas e readiness. Separar os testes de sistema condicionados. | AC-01 a 06 | `backend/*/src/` | OBS-02 | Falhas iniciais por asserção (não por ambiente) registadas em `validation.md`. |
| TASK-OBS-04 | Implementar logger JSON e middleware em `@metro/shared`, aplicá-los aos três backends. | AC-01/02 | `backend/shared/`; três backends | OBS-03, PR #17 em `main` | Logs e cabeçalhos dos três serviços passam os testes; sem segredos/corpos. |
| TASK-OBS-05 | Propagar correlação em chamadas internas, outbox, relay e eventos, preservando idempotência e prazo. | AC-03/04/10/11 | Backends; eventos | OBS-04; funcionalidades produtoras/consumidoras em `main` | Testes de integração dos fluxos reais passam com o mesmo ID. |
| TASK-OBS-06 | Expor `/metrics` e `/ready` em cada backend; instrumentar pedidos e dependências reais; bloquear no Nginx os caminhos públicos de Core e notificações e, quando existir, validação. | AC-05/06/12 | Três backends; `frontend/nginx.conf` | OBS-03; clientes reais de BD e RabbitMQ dos PRs de domínio em `main` | Testes de rota, rótulos e falha de cada dependência real passam; AC-12 confirma `404` pelo proxy, incluindo barra final e maiúsculas que o backend aceite, e acesso pela rede interna. |
| TASK-OBS-07 | Versionar Prometheus com `scrape_interval: 15s`, datasource e dashboard Grafana; manter alvos blue/green e atualizar atomicamente o rótulo `active` junto de cada escrita de `active-color` em deploy/rollback. | AC-07/09 | `deploy/prod/`; scripts de deploy/rollback | OBS-06; PR #19 em `main`; alinhar com PR #48 | Dashboard mostra serviço ativo e distingue cor inativa, esteja parada ou a correr; mudança de cor preserva alvos. |
| TASK-OBS-08 | Executar AC-12 pelo proxy, compra, validação com Core parado/reposto, perturbação e notificação parada/reposta; pesquisar `traceId` nas duas cores. | AC-03/04/07 a 12 | Stack integrada; `validation.md` | OBS-05 a 07; fluxos de domínio em `main` | Evidência real com comandos, tempo observado, SHA e resultados em `validation.md`. |
| TASK-OBS-09 | Completar `validation.md`, rastreabilidade, CI e evidência da sessão de IA. | Todos | Spec OBS; CI | Contínua | Cada resultado declarado tem comando ou run correspondente. |

## Tarefas bloqueadas ou condicionadas

- OBS-01 foi revista por Miguel no PR #53; esta atualização de spec aplica R-07 a R-10. OBS-02 foi integrado no PR #55.
- OBS-05 e parte de OBS-08 dependem dos fluxos reais de validação/eventos. Até lá, não se afirma que NFR-6 foi demonstrado entre serviços.
- OBS-06 tem endpoints, métricas e check de PostgreSQL do Core implementados em PR. Os checks de BD/RabbitMQ dos serviços sem clientes reais em `main` dependem dos PRs de domínio; a conclusão integral de AC-06 e AC-12 depende de integração e smoke no CI/proxy.
- OBS-03 inclui nesta fase testes HTTP para AC-01/02/05/06. OBS-04 acrescenta testes de logs e de adoção de trace interno autenticado. A correlação entre serviços e a falha de dependências serão testadas com os respetivos fluxos reais.
- OBS-07 e a falha no dashboard dependem da stack de produção do PR #19 e de capacidade da VM. O PR #48 prepara blue-green simultâneo; a monitorização suporta também a cor inativa parada. A aprovação deste `tasks.md` não autoriza por si só ativar produção.
