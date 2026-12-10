# Design — Observabilidade (`observability`)

**Requisitos do projeto cobertos:** NFR-6, NFR-8 · **Estado:** DD-01 a DD-04 confirmadas em `review.md`; ADR-0011 e contratos pendentes · 2026-12-10

## 1. Mapeamento

| Requisito | Elemento de design |
|---|---|
| REQ-OBS-01 | `@metro/shared/logger`, middleware HTTP, cabeçalho `X-Trace-Id` |
| REQ-OBS-02 | Propagação no cliente HTTP e mapeamento para `correlationId` do envelope de eventos |
| REQ-OBS-03 | `/metrics` interno por serviço, `prom-client` |
| REQ-OBS-04 | `/ready` por serviço com verificações das dependências reais |
| REQ-OBS-05 | Prometheus e Grafana provisionados em `deploy/prod/` |
| REQ-OBS-06 | Experiência de falha e evidência em `validation.md` |

## 2. Componentes e responsabilidades

| Componente | Alteração prevista |
|---|---|
| `backend/shared` | Logger JSON e funções de correlação sem dependência de framework. |
| `core-api`, `validation-service`, `notification-service` | Middleware de pedido, `/metrics`, `/ready`, propagação onde fazem chamadas ou publicam/consomem eventos. |
| `backend/contracts/` | Descrever `X-Trace-Id` nas interfaces HTTP internas e `correlationId` nos eventos existentes, sem mudar os campos de domínio. |
| `deploy/prod/` | Prometheus com alvos por serviço/cor e Grafana com datasource/dashboard versionados. |

Não há tabelas ou migrações novas. Logs seguem stdout; métricas ficam em memória e podem reiniciar com o processo.

## 3. Interfaces

| Interface | Proposta de contrato | Falha relevante |
|---|---|---|
| `X-Trace-Id` na entrada/saída HTTP | 32 hex minúsculos, não todos zero. O primeiro backend exposto gera sempre um ID novo. Em `/v1/internal/*`, gerar um ID próprio primeiro e só adotar o cabeçalho válido depois de `requireServiceToken()` aceitar o token. Devolver o ID efetivo na resposta. | Um valor do cliente, ainda que bem formado, não contamina logs, inclusive no `401` de um token inválido. |
| `correlationId` em eventos | Usa o `traceId` da operação produtora quando existe; o consumidor recupera-o para os seus logs. | Reentrega não muda `eventId` nem a regra de idempotência. |
| `GET /metrics` | Exposição Prometheus apenas na rede interna, sem proxy público. O Nginx bloqueia os caminhos públicos equivalentes com `404` antes do `proxy_pass` (ou uma porta interna exclusiva, a decidir em ADR-0011). Rótulos: serviço, rota normalizada, método e classe/código HTTP; nunca IDs de utilizador. | Scrape falhado aparece em `up`; AC-12 prova que a porta pública não expõe métricas. |
| `GET /ready` | `200` se as dependências usadas pelo serviço respondem; `503` com nomes genéricos das dependências em falha. O proxy público bloqueia os caminhos equivalentes com `404`. | `/health` mantém a semântica de processo vivo; AC-12 prova a fronteira pública. |

O código de rota usado em métricas deve ser o padrão Express, ou `unmatched`, para evitar cardinalidade por UUID. Os endpoints de monitorização não se contam a si próprios nas métricas HTTP. Verificar os contratos existentes antes de adicionar cabeçalhos aos OpenAPI.

## 4. Fluxo e falhas

```mermaid
sequenceDiagram
  participant V as Validador
  participant S as validation-service
  participant C as Core
  V->>S: POST /v1/validations (entrada pública)
  Note over S: gera X-Trace-Id novo
  S->>C: POST /v1/internal/validations + mesmo X-Trace-Id
  C-->>S: decisão + X-Trace-Id
  S-->>V: decisão + X-Trace-Id
```

O middleware regista início e resultado sem corpo, token ou dados pessoais. O logger emite uma linha JSON por ocorrência com `timestamp`, `level`, `service`, `traceId` e `msg`; campos adicionais só com chaves estáveis. Falhas de readiness não interrompem as rotas existentes: apenas mudam a resposta de `/ready` e as métricas observáveis.

O Nginx encaminha `/api/` para o Core e `/api/notifications/` para notificações, retirando o prefixo; por isso também encaminharia `/metrics` e `/ready` sem bloqueios explícitos. A TASK-OBS-06 aplica o bloqueio aos dois serviços e ao proxy de validação quando existir, antes das regras gerais de `proxy_pass`. O Nginx não decide se um `X-Trace-Id` é confiável: cada backend gera primeiro um ID novo; numa rota interna, só depois de `requireServiceToken()` ter validado o token substitui esse ID por um cabeçalho válido. O `401` usa sempre o ID gerado. A ordem exata do middleware fica no contrato de TASK-OBS-02 antes do código. O relay preserva `correlationId` do outbox ao publicar no broker; a reentrega conserva esse valor.

## 5. Decisões confirmadas

| ID | Decisão confirmada | Alternativa | Razão |
|---|---|---|---|
| DD-01 | `X-Trace-Id` com 32 hex minúsculos não nulos; novo ID na fronteira pública, propagação só entre serviços autenticados. | `traceparent` completo | Compatível com os exemplos atuais de `correlationId`; impede a injeção de IDs pelo cliente. |
| DD-02 | JSON em stdout; correlação manual com `docker logs` nas duas cores. | Loki/Tempo | O alvo mínimo pede diagnóstico, não armazenamento central de traces. |
| DD-03 | Prometheus mantém alvos estáticos para blue e green por serviço, com `scrape_interval: 15s`; deploy e rollback atualizam atomicamente o ficheiro `file_sd` com rótulo `active` nos mesmos pontos em que gravam `/srv/metro/state/active-color`, sem retirar alvos. O dashboard filtra `active=true` para alertas e mostra ambas as cores para diagnóstico. | Descobrir só contentores ativos | O estado da cor inativa pode ser `up=0` ou `up=1`; o alvo mantém-se e o rótulo evita confundir a cor inativa com a ativa. O PR #48 prepara blue-green simultâneo. |
| DD-04 | Endpoints `/metrics` e `/ready` apenas na rede Docker interna; o proxy público bloqueia os caminhos correspondentes com `404` (ou usa uma porta interna exclusiva para métricas, conforme ADR-0011); dashboard acessível por túnel SSH. | Proxy público de monitorização | Evita expor telemetria e estado das dependências. |

Miguel confirmou DD-01 a DD-04 em `review.md` no PR #53. Antes da implementação, registar a arquitetura em ADR-0011, conforme o princípio 21; esta confirmação da spec não substitui o ADR.

## 6. Segurança, teste e deployment

- Testes de middleware: cabeçalho ausente, válido e inválido, incluindo token interno inválido; resposta e logs JSON.
- Testes de contrato/integração: mesma correlação em HTTP interno e eventos, sem alterar idempotência nem prazo da validação.
- Testes de métricas: duas rotas/códigos, rota normalizada e ausência de dados pessoais em rótulos.
- Teste de readiness com dependência controladamente indisponível; `/health` continua vivo.
- Sistema: testar AC-12 pelo proxy público e endpoints internos na rede Docker. Prometheus/Grafana provisionados com scrape de 15 s; parar/repor Core para AC-08 e notificações para AC-09, guardar captura/saída e SHA sem segredos. Verificar os alvos de ambas as cores e a atualização do rótulo `active` em deploy e rollback, quer a cor inativa esteja parada, quer continue a correr.
- `prom-client` está na lista de dependências permitidas. Prometheus/Grafana estão marcados *Planned* no `tech-stack.md` e só passam a *In use* depois da instalação verificada.
