# Requisitos — Observabilidade (`observability`)

**Requisitos do projeto cobertos:** NFR-6, NFR-8
**Fluxos da secção 9.1 cobertos:** compra, validação e notificação, apenas na sua rastreabilidade e diagnóstico
**Dono:** Gonçalo Silva · **Revisor:** Miguel Pereira (par de revisão no plano da equipa) · **Sigla:** `OBS`
**Estado:** decisões FD/DD revistas por Miguel em `review.md` (PR #53); correções R-07 a R-10 incorporadas · 2026-12-10
**Fonte autoritativa:** enunciado v1.1 (`Automated_Software_Development_Project_Complete.v1.1.pdf`); contexto em `Documentation/Requirements.md`, `.ai/steering/` e planos da equipa.

## 1. Objetivo e âmbito

Como membro da equipa de operação, quero ligar pedidos, resultados e eventos através dos serviços e ver a saúde da stack, para diagnosticar uma falha sem consultar dados pessoais ou segredos.

Esta funcionalidade abrange logs JSON com correlação, propagação do identificador nos pedidos HTTP e eventos, métricas e disponibilidade por serviço, e um dashboard versionado. A compra, a validação e a entrega de notificações são implementadas nas respetivas funcionalidades; aqui verifica-se a sua rastreabilidade. O pipeline de deploy e o rollback pertencem ao plano de plataforma.

### 1.1. Dentro do âmbito

- Correlação em HTTP interno e eventos, logs JSON, métricas, readiness e dashboard provisionado.
- Demonstração de compra e validação rastreáveis e de uma falha causal de validação; disponibilidade de notificações observada em separado.

### 1.2. Fora do âmbito

| Assunto | Onde fica | Porquê |
|---|---|---|
| Regras de compra, validação e entrega | `ticket-purchase`, `ticket-validation`, `notifications` | Esta spec observa os fluxos existentes. |
| Pipeline, troca de cor e rollback | Plano de deployment | São tarefas de plataforma. |
| Armazenamento central de traces | Trabalho futuro | O alvo mínimo usa logs JSON. |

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

## 4. Ambiguidades resolvidas

| ID | Questão | Decisão confirmada em `review.md` |
|---|---|---|
| AMB-1 | O plano aceita `traceparent` ou `X-Trace-Id`; qual usar inicialmente? | FD-01: `X-Trace-Id` com 32 caracteres hexadecimais minúsculos, não todos zero, como os exemplos do contrato de eventos. O primeiro backend exposto gera sempre um ID novo; só aceita o cabeçalho propagado por chamadas internas autenticadas. |
| AMB-2 | O plano não define onde consultar os logs. | FD-02: logs JSON no stdout dos contentores; a demo usa `docker logs` filtrado por `traceId`. Loki/Tempo ficam fora do alvo mínimo. |
| AMB-3 | O que significa “falha visível” com a cor parada no blue-green? | FD-03: dashboard mostra `up` por serviço e cor; uma série da cor parada não conta como incidente. A cor ativa é identificada separadamente. |

FD-01 a FD-03 foram confirmadas por Miguel em `review.md` em 2026-12-10. R-07 a R-10 detalham a fronteira de exposição, a confiança no cabeçalho, o estado das cores e a frequência de scrape. Não há decisões de negócio novas.

## 5. Pressupostos e decisões

### 5.1. Herdados do projeto

- D-07 e NFR-1: notificações fora do caminho crítico; parar o consumidor não deve causar falha de validação. O ADR-0008 ainda está por escrever.
- Os contratos de eventos existentes usam `correlationId`; `eventId` continua a determinar deduplicação.

### 5.2. Decisões desta funcionalidade

| ID | Decisão confirmada | Justificação |
|---|---|---|
| FD-01 | `X-Trace-Id` de 32 hex minúsculos, gerado na fronteira pública. | Compatibilidade com os exemplos de eventos e proteção contra IDs fornecidos por clientes. |
| FD-02 | Logs JSON em stdout; consulta por `docker logs`. | Diagnóstico mínimo sem nova infraestrutura de traces. |
| FD-03 | Disponibilidade por serviço e cor, com indicação distinta da cor ativa. | Evita interpretar a cor parada como incidente. |

## 6. Requisitos testáveis

| ID | Requisito | Origem | Prioridade |
|---|---|---|---|
| REQ-OBS-01 | Cada pedido HTTP tratado por um backend tem um `traceId` válido, devolvido na resposta e incluído nos logs JSON com `level`, `service` e `msg`. | NFR-6; plano da equipa | Should |
| REQ-OBS-02 | Chamadas HTTP internas propagam o mesmo `traceId`; os eventos transportam `correlationId` com esse valor e o consumidor regista-o. Compra, validação e perturbação são reconstruíveis nos componentes por onde cada fluxo realmente passa. | NFR-6; plano da equipa | Should |
| REQ-OBS-03 | Cada backend expõe `/metrics` apenas na rede interna, com métricas de pedidos por serviço, rota e código e métricas do processo; valores de utilizador não entram em rótulos. O proxy público não expõe o endpoint. | NFR-8; plano de deployment; R-07 | Should |
| REQ-OBS-04 | Cada backend expõe `/ready` apenas na rede interna para as dependências que realmente usa, distinguindo dependência indisponível de processo vivo (`/health`). O proxy público não expõe o endpoint. | NFR-8; plano de deployment; R-07 | Should |
| REQ-OBS-05 | Prometheus mantém alvos para ambas as cores, incluindo serviços parados; Grafana mostra pedidos, erros, latência e disponibilidade por serviço e identifica a cor ativa. A configuração e o dashboard são versionados. | NFR-8; plano de deployment | Should |
| REQ-OBS-06 | Uma falha induzida de dependência pode ser identificada no dashboard e ligada a um pedido falhado pelos logs, sem expor segredos. | NFR-6, NFR-8; alvo mínimo da equipa | Should |

## 7. Cenários de aceitação

| ID | Requisito | Dado / Quando / Então |
|---|---|---|
| AC-01 | REQ-OBS-01 | Dado um pedido HTTP sem identificador, quando chega a cada serviço, então a resposta tem `X-Trace-Id` válido e há pelo menos um log JSON do serviço com o mesmo valor. |
| AC-02 | REQ-OBS-01 | Dado um pedido público com `X-Trace-Id` arbitrário, mesmo bem formado, ou uma chamada interna com ID malformado ou token de serviço inválido, quando chega ao backend, então é gerado um novo ID e o valor recebido não é escrito como `traceId`, incluindo no log da resposta `401`. Só depois da validação do token de serviço uma chamada interna conserva um ID válido. |
| AC-03 | REQ-OBS-02 | Dada uma validação que chama o Core, quando ambos os serviços registam a operação, então os seus logs partilham o `traceId`; o prazo e a decisão de validação continuam os do contrato existente. |
| AC-04 | REQ-OBS-02 | Dado um evento de perturbação com `correlationId`, quando o consumidor o trata, então o log do produtor e o do consumidor podem ser encontrados por esse valor, mesmo com entrega repetida. |
| AC-05 | REQ-OBS-03 | Dadas respostas `2xx` e `5xx`, quando se consulta `/metrics`, então as séries por serviço, rota normalizada e código são distintas e não contêm IDs ou emails. |
| AC-06 | REQ-OBS-04 | Dado o processo vivo e uma dependência indisponível, quando se consulta `/health` e `/ready`, então `/health` continua a responder e `/ready` falha com identificação da dependência sem divulgar credenciais. |
| AC-07 | REQ-OBS-05 | Dado o deploy monitorizado, quando se abre o dashboard provisionado, então há séries de pedidos, erros, latência e `up` da cor ativa com o SHA instalado documentado na evidência. |
| AC-08 | REQ-OBS-06 | Dado o Core parado numa stack integrada, quando se tenta uma validação, então o `validation-service` devolve a falha controlada prevista no seu contrato (503 no cenário 6 da equipa), regista a dependência indisponível e o `traceId` do pedido; o dashboard mostra o Core ativo com `up=0` em até um minuto. O Core não é obrigado a produzir um log de um pedido que não recebeu. Após o arranque, `up` volta a 1. |
| AC-09 | REQ-OBS-05 | Dado o `notification-service` ativo parado, quando Prometheus recolhe os alvos estáticos, então o dashboard mostra `up=0` para esse serviço e cor em até um minuto; consultas e validações continuam (NFR-1), e após o arranque `up` volta a 1. |
| AC-10 | REQ-OBS-02 | Dada uma compra concluída, quando se pesquisa o `traceId` devolvido, então os logs do Core permitem ligar o pedido ao resultado sem corpo, token ou dados pessoais; qualquer chamada interna real mantém o mesmo ID. |
| AC-11 | REQ-OBS-02 | Dado o registo de uma perturbação, quando o Core grava o evento no outbox, o relay o publica no RabbitMQ e o `notification-service` o consome, então o mesmo ID liga os logs do Core, da publicação e do consumidor, e coincide com `correlationId` no evento. São três componentes do fluxo, não três backends HTTP. |
| AC-12 | REQ-OBS-03/04 | Dado o proxy público, quando se pedem `/api/metrics`, `/api/ready`, `/api/notifications/metrics` e `/api/notifications/ready`, então cada pedido devolve `404`; as rotas equivalentes continuam acessíveis apenas aos consumidores autorizados na rede interna. Quando o proxy do `validation-service` for adicionado, `/api/validation/metrics` e `/api/validation/ready` obedecem à mesma regra. |

## 8. Requisitos não funcionais aplicáveis

- NFR-6: reconstrução de compra, validação e alteração operacional pelos identificadores dos fluxos reais, sem inventar uma chamada entre três backends.
- NFR-8: pedidos, erros e indisponibilidade visíveis por serviço e cor; alvos parados continuam observáveis.
- NFR-1 e NFR-2: a monitorização não põe notificações no caminho crítico nem altera o prazo/resultado da validação.

## 9. Questões em aberto

| ID | Questão | Bloqueia? |
|---|---|---|
| OQ-1 | Fechada: Miguel confirmou FD-01 a FD-03 e DD-01 a DD-04 em `review.md` no PR #53. | Não; contratos e ADR-0011 continuam a preceder o código. |
| OQ-2 | As funcionalidades de compra, validação, perturbação e notificação estão integradas para AC-03/04/08/10/11? | Sim, apenas para esses testes de sistema; os testes unitários e de middleware podem começar antes. |
| OQ-3 | O ambiente de produção tem capacidade e acesso para Prometheus/Grafana? | Sim, para AC-07 a AC-09; não impede logs e métricas nos serviços. |
