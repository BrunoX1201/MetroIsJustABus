# Design preliminar — Observabilidade (`observability`)

**Requisitos do projeto cobertos:** NFR-6, NFR-8 · **Estado:** rascunho (PL6) · 2026-12-08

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
| `X-Trace-Id` na entrada/saída HTTP | UUID v7; gerar se ausente ou inválido; ecoar em resposta e nas chamadas internas. | Um valor arbitrário do cliente não pode contaminar logs. |
| `correlationId` em eventos | Usa o `traceId` da operação produtora quando existe; o consumidor recupera-o para os seus logs. | Reentrega não muda `eventId` nem a regra de idempotência. |
| `GET /metrics` | Exposição Prometheus apenas na rede interna, sem proxy público. Rótulos: serviço, rota normalizada, método e classe/código HTTP; nunca IDs de utilizador. | Scrape falhado aparece em `up`. |
| `GET /ready` | `200` se as dependências usadas pelo serviço respondem; `503` com nomes genéricos das dependências em falha. | `/health` mantém a semântica de processo vivo. |

O código de rota usado em métricas deve ser o padrão Express, ou `unmatched`, para evitar cardinalidade por UUID. Os endpoints de monitorização não se contam a si próprios nas métricas HTTP. Verificar os contratos existentes antes de adicionar cabeçalhos aos OpenAPI.

## 4. Fluxo e falhas

```mermaid
sequenceDiagram
  participant V as Validador
  participant S as validation-service
  participant C as Core
  V->>S: POST /v1/validations + X-Trace-Id
  S->>C: POST /v1/internal/validations + mesmo X-Trace-Id
  C-->>S: decisão + X-Trace-Id
  S-->>V: decisão + X-Trace-Id
```

O middleware regista início e resultado sem corpo, token ou dados pessoais. O logger emite uma linha JSON por ocorrência com `timestamp`, `level`, `service`, `traceId` e `msg`; campos adicionais só com chaves estáveis. Falhas de readiness não interrompem as rotas existentes: apenas mudam a resposta de `/ready` e as métricas observáveis.

## 5. Decisões a rever

| ID | Decisão proposta | Alternativa | Razão |
|---|---|---|---|
| DD-01 | `X-Trace-Id` UUID v7 como cabeçalho inicial, com gerador no primeiro serviço. | `traceparent` completo | Implementação menor para o prazo; o plano permite ambos. A compatibilidade com OpenTelemetry fica futura. |
| DD-02 | JSON em stdout; correlação manual com `docker logs`. | Loki/Tempo | O alvo mínimo pede diagnóstico, não armazenamento central de traces. |
| DD-03 | Prometheus recolhe só contentores ativos; Grafana distingue cor ativa de cor parada. | Marcar toda série `up=0` como incidente | A cor anterior para após a troca blue-green. |
| DD-04 | Endpoint `/metrics` apenas na rede Docker interna; dashboard acessível por túnel SSH. | Proxy público de métricas | Evita expor telemetria e segue o plano de deployment. |

DD-01 e DD-03 atravessam serviços e infraestrutura. Antes da implementação, registar a decisão aceite em ADR, conforme o princípio 21. Esta spec não a declara aceite.

## 6. Segurança, teste e deployment

- Testes de middleware: cabeçalho ausente, válido e inválido; resposta e logs JSON.
- Testes de contrato/integração: mesma correlação em HTTP interno e eventos, sem alterar idempotência nem prazo da validação.
- Testes de métricas: duas rotas/códigos, rota normalizada e ausência de dados pessoais em rótulos.
- Teste de readiness com dependência controladamente indisponível; `/health` continua vivo.
- Sistema: Prometheus/Grafana provisionados; parar e repor o serviço de notificações, guardar captura/saída e SHA sem segredos.
- `prom-client` está na lista de dependências permitidas. Prometheus/Grafana estão marcados *Planned* no `tech-stack.md` e só passam a *In use* depois da instalação verificada.
