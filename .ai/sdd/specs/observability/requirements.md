# Requisitos — Observabilidade (`observability`)

**Requisitos do projeto cobertos:** NFR-6, NFR-8
**Fluxos da secção 9.1 cobertos:** compra, validação e notificação, apenas na sua rastreabilidade e diagnóstico
**Dono:** Gonçalo Silva · **Revisor:** Miguel Pereira (par de revisão no plano da equipa) · **Sigla:** `OBS`
**Estado:** rascunho para revisão humana (PL6) · 2026-12-08

## 1. Objetivo e âmbito

Como membro da equipa de operação, quero ligar pedidos, resultados e eventos através dos serviços e ver a saúde da stack, para diagnosticar uma falha sem consultar dados pessoais ou segredos.

Esta funcionalidade abrange logs JSON com correlação, propagação do identificador nos pedidos HTTP e eventos, métricas e disponibilidade por serviço, e um dashboard versionado. A compra, a validação e a entrega de notificações são implementadas nas respetivas funcionalidades; aqui verifica-se a sua rastreabilidade. O pipeline de deploy e o rollback pertencem ao plano de plataforma.

## 2. Fontes e classificação

| Fonte | Suporte |
|---|---|
| `Documentation/Requirements.md` §4, NFR-6 | Rastrear operações críticas entre pedido, resultado, estado e eventos; reconstruir compra, validação e alteração operacional. Classificação I/D. |
| `Documentation/Requirements.md` §4, NFR-8 | Observar o comportamento para detetar e diagnosticar falhas e validar deployments. Classificação E, B6. |
| `Documentation/plans/2026-12-05-plano-equipa.md` §observability | Logger em `@metro/shared`, `traceId`/`correlationId`, `/metrics`, Prometheus, Grafana e cenário de falha. |
| `Documentation/plans/2026-12-05-plano-deployment.md` §Fase 4 | `/ready`, métricas por rota/código, dashboard versionado e acesso local à monitorização. |

As escolhas de cabeçalho, formato de métricas e topologia são decisões de desenho do projeto, não requisitos literais do enunciado.

## 3. Dependências e limites

- `@metro/shared` de P-F1 (PR #17), para logger e middleware comuns.
- Contratos HTTP e de eventos das funcionalidades `ticket-purchase`, `ticket-validation`, `disruptions` e `notifications`. Não se altera o significado desses contratos.
- Stack de produção de P-1 a P-5 (PR #19), para aprovisionar Prometheus e Grafana.
- Até haver compra e validação reais em `main`, os testes entre serviços ficam condicionados. Os testes do logger e dos três serviços podem começar antes.
- Dados pessoais, tokens, passwords e corpos de pedidos não são conteúdo de logs nem rótulos de métricas.

## 4. Ambiguidades e decisões a confirmar

| ID | Questão | Proposta para revisão |
|---|---|---|
| AMB-1 | O plano aceita `traceparent` ou `X-Trace-Id`; qual usar inicialmente? | FD-01: `X-Trace-Id` com UUID v7; o gateway aceita apenas formato válido e gera um novo ID caso contrário. |
| AMB-2 | O plano não define onde consultar os logs. | FD-02: logs JSON no stdout dos contentores; a demo usa `docker logs` filtrado por `traceId`. Loki/Tempo ficam fora do alvo mínimo. |
| AMB-3 | O que significa “falha visível” com a cor parada no blue-green? | FD-03: dashboard mostra `up` por serviço e cor; uma série da cor parada não conta como incidente. A cor ativa é identificada separadamente. |

FD-01 a FD-03 são propostas funcionais desta spec. A equipa deve confirmar ou corrigir cada uma em `review.md` antes de implementar. Não há decisões de negócio novas.

## 5. Requisitos testáveis

| ID | Requisito | Origem | Prioridade |
|---|---|---|---|
| REQ-OBS-01 | Cada pedido HTTP tratado por um backend tem um `traceId` válido, devolvido na resposta e incluído nos logs JSON com `level`, `service` e `msg`. | NFR-6; plano da equipa | Should |
| REQ-OBS-02 | Chamadas HTTP entre os três serviços propagam o mesmo `traceId`; os eventos transportam `correlationId` com esse valor e o consumidor regista-o. | NFR-6; plano da equipa | Should |
| REQ-OBS-03 | Cada backend expõe `/metrics` interno com métricas de pedidos por serviço, rota e código e métricas do processo; valores de utilizador não entram em rótulos. | NFR-8; plano de deployment | Should |
| REQ-OBS-04 | Cada backend expõe `/ready` para as dependências que realmente usa, distinguindo dependência indisponível de processo vivo (`/health`). | NFR-8; plano de deployment | Should |
| REQ-OBS-05 | Prometheus recolhe a cor ativa e Grafana mostra pedidos, erros, latência e disponibilidade por serviço; a configuração e o dashboard são versionados. | NFR-8; plano de deployment | Should |
| REQ-OBS-06 | Uma falha induzida de dependência pode ser identificada no dashboard e ligada a um pedido falhado pelos logs, sem expor segredos. | NFR-6, NFR-8; alvo mínimo da equipa | Should |

## 6. Cenários de aceitação

| ID | Requisito | Dado / Quando / Então |
|---|---|---|
| AC-01 | REQ-OBS-01 | Dado um pedido HTTP sem identificador, quando chega a cada serviço, então a resposta tem `X-Trace-Id` válido e há pelo menos um log JSON do serviço com o mesmo valor. |
| AC-02 | REQ-OBS-01 | Dado um identificador malformado, quando chega um pedido, então o serviço gera outro e nunca escreve o valor malformado como `traceId`. |
| AC-03 | REQ-OBS-02 | Dada uma validação que chama o Core, quando ambos os serviços registam a operação, então os seus logs partilham o `traceId`; o prazo e a decisão de validação continuam os do contrato existente. |
| AC-04 | REQ-OBS-02 | Dado um evento de perturbação com `correlationId`, quando o consumidor o trata, então o log do produtor e o do consumidor podem ser encontrados por esse valor, mesmo com entrega repetida. |
| AC-05 | REQ-OBS-03 | Dadas respostas `2xx` e `5xx`, quando se consulta `/metrics`, então as séries por serviço, rota normalizada e código são distintas e não contêm IDs ou emails. |
| AC-06 | REQ-OBS-04 | Dado o processo vivo e uma dependência indisponível, quando se consulta `/health` e `/ready`, então `/health` continua a responder e `/ready` falha com identificação da dependência sem divulgar credenciais. |
| AC-07 | REQ-OBS-05 | Dado o deploy monitorizado, quando se abre o dashboard provisionado, então há séries de pedidos, erros, latência e `up` da cor ativa com o SHA instalado documentado na evidência. |
| AC-08 | REQ-OBS-06 | Dado o `notification-service` parado, quando Prometheus recolhe os alvos, então o dashboard assinala a indisponibilidade da cor ativa em até um minuto; após o arranque, volta a `up`. Um pedido de validação falhado é localizável pelo mesmo `traceId` nos logs da validação e do Core quando ambos receberam o pedido. |

## 7. Questões em aberto

| ID | Questão | Bloqueia? |
|---|---|---|
| OQ-1 | FD-01 a FD-03 e o contrato entre serviços foram confirmados pelo revisor? | Sim, antes do código de correlação e do dashboard. |
| OQ-2 | As funcionalidades de compra, validação e notificação estão integradas para AC-03, AC-04 e AC-08? | Sim, apenas para esses testes de sistema; os testes unitários e de middleware podem começar antes. |
| OQ-3 | O ambiente de produção tem capacidade e acesso para Prometheus/Grafana? | Sim, para AC-07 e AC-08; não impede logs e métricas nos serviços. |
