# Design preliminar — Ocupação e utilização (`occupancy-usage`)

**Requisitos cobertos:** FR-15, FR-16, FR-17 · **Estado:** proposta para revisão do João, 2026-12-10.

| Elemento | Responsabilidade | Dependência |
|---|---|---|
| `core-api/modules/occupancy` | Lê `trip_occupancy` e calcula o nível sem alterar o contador. | NET define `trips.id`; VAL cria e escreve a tabela. |
| `core-api/modules/validations` | Expõe leitura de `ticket_validations` a `staff`. | VAL define a tabela e o contrato de dados. |
| Frontend | Apresenta nível na viagem e números/lista apenas ao pessoal. | ACC fornece sessão e papel. |

**Interfaces propostas, ainda sem contrato:** `GET /v1/trips/{id}/occupancy` e `GET /v1/validations?ticketId=&tripId=` do plano da equipa. A autorização é no Core; o frontend não transforma números privados em nível público. Respostas, paginação, comportamento sem contador e capacidade dependem das OQ do `requirements.md`.

**Dados:** nenhuma migração de ocupação deve duplicar a `trip_occupancy` proposta no #45. Uma capacidade standard única pertence a OCC e não às tabelas NET; local de configuração e valor aguardam OQ-1. O contador só é atualizado pela transação VAL (DV-04).

**Verificação prevista:** testes de integração com PostgreSQL real para filtros/autorização e para os limites 49/50/85/86%; teste integrado com VAL para aceitação, recusa e retry; teste web por papel. Não se executou código nesta fase.
