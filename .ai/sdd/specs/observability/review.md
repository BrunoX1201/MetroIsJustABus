# Revisão da especificação — Observabilidade (`observability`)

**Requisitos do projeto cobertos:** NFR-6, NFR-8 · **Data:** 2026-12-08 (PL6)
**Artefactos revistos:** `requirements.md`, `design.md`, `tasks.md`, `.ai/steering/`, `Documentation/Requirements.md`, planos da equipa e de deployment, contratos de eventos e comentários do PR #22.
**Estado:** revisão humana feita (Miguel Pereira, 2026-12-10). FD-01 a FD-03 e DD-01 a DD-03 confirmadas; DD-04 confirmada com correção (R-07). As correções R-07 a R-10 aplicam-se à spec antes de TASK-OBS-02.

## 1. Findings

| # | Finding da auto-revisão | Decisão proposta | Consequência na spec |
|---|---|---|---|
| R-01 | Uma série `up=0` da cor blue-green parada parece uma falha, embora seja o estado esperado. | Aceitar, sujeito ao revisor. | FD-03/DD-03 distinguem cor ativa; AC-07/09 verificam a disponibilidade da cor ativa. |
| R-02 | Usar o URL bruto como rótulo de métrica cria uma série por UUID e pode expor dados. | Aceitar, sujeito ao revisor. | `design.md` usa padrão de rota ou `unmatched`; AC-05 inspeciona os rótulos. |
| R-03 | `NFR-6` não fica demonstrado apenas porque cada serviço escreve `traceId`; é necessário seguir uma operação real entre serviços. | Aceitar, sujeito ao revisor. | AC-03/04 e OBS-05/08 exigem integração real e ficam condicionados aos PRs de domínio. |
| R-04 | O AC-08 ligava a paragem das notificações a uma validação falhada, sem causalidade (NFR-1). | Corrigido após comentário humano; FD/DD ainda por confirmar. | AC-08 pára o Core; AC-09 mede notificações em separado. |
| R-05 | O scrape apenas de contentores ativos eliminava o alvo parado e impedia observar `up=0`. | Corrigido após comentário humano; DD-03 ainda por confirmar. | DD-03 mantém alvos blue/green e separa o rótulo `active`. |
| R-06 | Faltava demonstrar compra; UUID v7 divergia dos exemplos de `correlationId`. | Corrigido após comentário humano; FD-01/DD-01 confirmadas (Miguel, 2026-12-10). | AC-10/11 cobrem fluxos reais; formato 32 hex compatível com exemplos. |
| R-07 | **[Alta]** A DD-04 não se cumpre com o proxy atual. `frontend/nginx.conf` encaminha `/api/` para o `core-api` e `/api/notifications/` para o `notification-service`, retirando o prefixo. Por isso `GET /api/metrics`, `/api/ready`, `/api/notifications/metrics` e `/api/notifications/ready` chegam aos endpoints internos pela porta 80. | Humano (Miguel, 2026-12-10). **Aceite:** o Nginx devolve `404` a `/api/metrics`, `/api/ready`, `/api/notifications/metrics` e `/api/notifications/ready` (ou `/metrics` passa para uma porta não publicada; a escolha fica no ADR-0011). | `design.md` §3 e DD-04; novo AC: pedido a `/api/metrics` e `/api/notifications/metrics` através do proxy devolve `404`; `frontend/nginx.conf` na TASK-OBS-06. |
| R-08 | **[Média]** O middleware de trace corre antes de `requireServiceToken()`. Se aceitar o cabeçalho antes da validação do token, um pedido com token errado escreve um ID escolhido pelo cliente no log do `401`. | Humano (Miguel, 2026-12-10). **Aceite:** o `X-Trace-Id` recebido só é adotado em `/v1/internal/*` depois de o token de serviço ser validado; até lá o pedido usa um ID gerado. | `design.md` §3/§4 (fronteira de confiança); contrato da TASK-OBS-02; caso no AC-02 com token inválido. |
| R-09 | **[Média]** O plano de deployment diz que a cor anterior "continua a correr", mas `scripts/deploy-production.sh` faz `stop` à cor anterior depois da troca. Para a DD-03 não muda nada (a cor parada dá `up=0` e é filtrada por `active`), mas a spec e o plano têm de dizer o mesmo. O `file_sd` tem de ser escrito nos mesmos pontos em que os scripts escrevem `active-color` (deploy e rollback). | Humano (Miguel, 2026-12-10). **Aceite.** | `design.md` DD-03 (a cor inativa está normalmente parada); TASK-OBS-07 altera `deploy-production.sh` e `rollback-production.sh`; plano de deployment acertado. |
| R-10 | **[Baixa]** O AC-09 exige `up=0` em até um minuto, mas o `scrape_interval` não está fixado; e, com contentores por cor, seguir um `traceId` com `docker logs` obriga a procurar nas duas cores. | Humano (Miguel, 2026-12-10). **Aceite:** `scrape_interval` de 15 s versionado com o Prometheus; o comando de pesquisa por `traceId` nas duas cores fica documentado em `validation.md`. | `design.md` DD-02/DD-03; TASK-OBS-07/08. |

**Alinhamento de R-09 (Gonçalo, 2026-12-10):** o comportamento atual em `main` pára a cor anterior após deploy, como Miguel observou. O PR #48 prepara o blue-green simultâneo para a VM com 4 GiB; por isso a DD-03 e a TASK-OBS-07 aceitam a cor inativa tanto parada como a correr. A escrita do `file_sd` acompanha a mudança de `active-color` em ambos os modos. A frase “cor inativa normalmente parada” na consequência original de R-09 descreve apenas o script atual, não o estado pretendido após #48. A confirmação de FD-03/DD-03 mantém-se: os alvos de ambas as cores não são removidos e o dashboard destaca a cor ativa.

### Decisões humanas FD/DD

| ID | Estado | Quem confirmou, quando |
|---|---|---|
| FD-01 | Confirmada (ver R-08) | Miguel, 2026-12-10 |
| FD-02 | Confirmada (ver R-10) | Miguel, 2026-12-10 |
| FD-03 | Confirmada (ver R-09) | Miguel, 2026-12-10 |
| DD-01 | Confirmada (ver R-08) | Miguel, 2026-12-10 |
| DD-02 | Confirmada (ver R-10) | Miguel, 2026-12-10 |
| DD-03 | Confirmada (ver R-09, R-10) | Miguel, 2026-12-10 |
| DD-04 | Confirmada com correção (R-07) | Miguel, 2026-12-10 |
| Ordem de `tasks.md` | Confirmada | Miguel, 2026-12-10 |

## 2. Matriz de rastreabilidade

| Fonte | Requisito | Design | Tarefa | AC |
|---|---|---|---|---|
| NFR-6; plano da equipa | REQ-OBS-01 | Logger/middleware §2–4 | OBS-03/04/08 | AC-01/02 |
| NFR-6; contratos HTTP/eventos | REQ-OBS-02 | Propagação §2–4 | OBS-02/03/05/08 | AC-03/04/10/11 |
| NFR-8; plano de deployment; R-07 | REQ-OBS-03 | Métricas e bloqueio público §3/6 | OBS-03/06/08 | AC-05/12 |
| NFR-8; plano de deployment; R-07 | REQ-OBS-04 | Readiness e bloqueio público §3/6 | OBS-03/06/08 | AC-06/12 |
| NFR-8; plano da equipa | REQ-OBS-05 | Provisionamento §2/6 | OBS-07/08 | AC-07/09 |
| NFR-6/8; alvo mínimo da equipa | REQ-OBS-06 | Falha §4/6 | OBS-04 a 08 | AC-08 |

## 3. Desafio de testabilidade — REQ-OBS-02

| Cenário | Resultado determinável? |
|---|---|
| Chamada validação → Core com cabeçalho válido | Sim: o mesmo ID nos dois serviços. |
| Reentrega do mesmo evento | Sim: o `correlationId` conserva-se; a deduplicação continua governada por `eventId`. O outbox e relay são componentes do fluxo, não backends HTTP adicionais. |
| Chamada que nunca chega ao Core | Não há log no Core; o serviço de origem deve registar a falha com o ID. AC-03 só se aplica quando ambos receberam a operação. |

## 4. Uso de IA

| Campo | Registo |
|---|---|
| Ferramenta | Codex |
| Instrução representativa | Preparar a tarefa de observabilidade atribuída ao Gonçalo, com spec SDD e PR, sem iniciar código antes da revisão humana de `tasks.md`. |
| Produção | Requisitos, design, tarefas e revisão preliminar; três findings acima. |
| Intervenção humana | Revisão de Miguel Pereira (2026-12-10, sessão `S-20261210-31`, Claude Code): FD/DD confirmadas e findings R-07 a R-10, verificados contra `frontend/nginx.conf`, `scripts/deploy-production.sh`, `scripts/rollback-production.sh` e `auth-token.md`. |
