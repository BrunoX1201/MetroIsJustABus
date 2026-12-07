# Design preliminar — <Nome da funcionalidade> (`<funcionalidade>`)

**Requisitos do projeto cobertos:** FR-x, NFR-z · **Estado:** preliminar (PL6) · AAAA-MM-DD
Deriva de `requirements.md` desta pasta e de `.ai/steering/`. Decisões novas de desenho: **DD-xx**; decisões funcionais **FD-xx** estão em `requirements.md` §5.2.

## 1. Mapeamento requisito → design
| Requisito | Elemento de design (secção) |
|---|---|
| REQ-<sigla>-01 | §3 `GET /v1/...`; §2 tabela `...` |

Cada elemento de design serve um requisito ou uma decisão justificada (checkpoint do PL6, Parte 3).

## 2. Componentes e responsabilidades
| Componente | Responsabilidade nesta funcionalidade | Alteração (novo / alterado / nenhuma) |
|---|---|---|

Estrutura de ficheiros prevista (segundo `conventions.md`): routes → service → repository; só o repository acede à BD.

## 3. Entidades e dados
Tabelas novas ou alteradas (colunas, restrições, índices), em que base (`metro_core`, `metro_validation`, `metro_notifications`). Migrações *expand-only*.

## 4. Interfaces e interações
| Interação | Tipo (HTTP síncrono / evento RabbitMQ / interno) | Contrato | Falhas relevantes |
|---|---|---|---|
| `POST /v1/...` | HTTP | `backend/contracts/<ficheiro>.yaml` | ... |

Pedidos e respostas principais, com códigos de estado e erros Problem Details.

## 5. Fluxo principal
Diagrama de sequência (Mermaid) quando útil.

```mermaid
sequenceDiagram
  participant Web
  participant Core as core-api
  Web->>Core: POST /v1/...
  Core-->>Web: 201
```

## 6. Decisões, alternativas e questões
| ID | Decisão | Alternativas consideradas | Porquê |
|---|---|---|---|
| DD-01 | ... | ... | ... |

## 7. Falhas, segurança e consistência
- Idempotência (`Idempotency-Key`), concorrência, transações, outbox.
- Autorização (papéis, `userId` do token), dados pessoais, segredos.
- Dependência indisponível: comportamento e prazo (NFR-2 nas chamadas síncronas).

## 8. Estratégia de verificação
Que testes cobrem cada AC (unitário / integração com PostgreSQL real / contrato / sistema), e onde ficam.

## 9. Impacto em configuração, CI e deployment
Variáveis novas, migrações, Compose, pipeline.
