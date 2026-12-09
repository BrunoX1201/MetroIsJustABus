# Contrato do bilhete (`tickets`)

**Estado:** proposta para revisão, 2026-12-08. Revê o João (`ticket-validation`).
**Dono:** Bruno (`ticket-purchase`). **Consumidor:** `ticket-validation`.
**Fontes:** DV-01 e DV-02 (`Documentation/plans/duvidas.md`); `.ai/sdd/specs/ticket-purchase/design.md` §2 e §3, FD-03 e FD-09 (PR #21); plano da equipa, secção "Dependências entre funcionalidades"; `.ai/steering/conventions.md` (um módulo não importa o *repository* de outro).
**Decisão provisória:** DV-19 (quem implementa `consumeForValidation`) foi tomada pelo Bruno a 8/12 sem consulta à equipa e está aberta a opinião no PR das decisões DV-17 a DV-20.

## 1. Tabela `tickets` (base `metro_core`)

Só o módulo `tickets` do `core-api` escreve nesta tabela. As outras funcionalidades não a leem nem a escrevem diretamente: usam a função exportada do §3.

| Coluna | Tipo | Regra |
|---|---|---|
| `id` | `uuid` | PK, UUID v7. É o `ticketId` que o validador envia. |
| `passenger_id` | `uuid` | Dono do bilhete. Quando `accounts-access` criar a tabela de contas, uma migração nova acrescenta a FK. |
| `purchase_id` | `uuid` | Única; FK para `ticket_purchases`. |
| `ticket_type_id`, `ticket_type_version` | `uuid`, `integer` | Tipo e versão do catálogo no momento da compra. |
| `name`, `price_paid_cents`, `currency` | `text`, `integer`, `char(3)` | Cópia das condições na compra (NFR-7). |
| `validity_kind` | `text` | `journeys` (número de viagens) ou `duration` (passe com duração). |
| `journeys` | `integer` ou `NULL` | Número de viagens; só nos `journeys`. |
| `duration_minutes` | `integer` ou `NULL` | Duração do passe; só nos `duration` (FD-03: 1440 no diário e 43200 no mensal). |
| `status` | `text` | Estado guardado: `issued`, `active` ou `exhausted`. O `expired` nunca se grava (FD-09). |
| `journeys_used` | `integer` | Começa em 0. Nos `journeys`, nunca passa de `journeys`. |
| `activated_at` | `timestamptz` ou `NULL` | Instante da 1.ª validação aceite. `NULL` se, e só se, `status = 'issued'`. |
| `expires_at` | `timestamptz` ou `NULL` | Só nos `duration` já ativados: `activated_at + duration_minutes`. |
| `purchased_at`, `created_at`, `updated_at` | `timestamptz` | Instantes em UTC. |

As restrições `CHECK` são as do `design.md` §2 de `ticket-purchase`. A migração pertence a `ticket-purchase` (TASK-TP-04).

## 2. Estado efetivo

O estado que a API mostra é calculado com a hora do Core (DV-02), sem escrever na base de dados:

| Estado guardado | Condição | Estado efetivo |
|---|---|---|
| `issued` | — | `issued` |
| `active` | `expires_at` é `NULL` ou `expires_at > agora` | `active` |
| `active` | `expires_at <= agora` | `expired` |
| `exhausted` | — | `exhausted` |

## 3. `ticketsService.consumeForValidation(tx, ticketId, at)`

É a **única** forma de mudar o estado de um bilhete. Fica no módulo `tickets` e é implementada em `ticket-purchase` (DV-19, provisória). Só o `ticket-validation` a chama, dentro da transação em que regista a validação e a ocupação (plano da equipa, fluxo de validação, passo 3).

```ts
type ConsumeResult =
  | {
      outcome: 'accepted';
      ticket: {
        id: string;
        status: 'active' | 'exhausted';
        journeysUsed: number;
        activatedAt: string;       // ISO 8601 UTC com Z
        expiresAt: string | null;  // só nos passes com duração
      };
    }
  | {
      outcome: 'rejected';
      reason: 'ticket-not-found' | 'ticket-exhausted' | 'ticket-expired';
    };

function consumeForValidation(tx: Tx, ticketId: string, at: Date): Promise<ConsumeResult>;
```

- `tx` é o cliente da transação aberta por quem chama (`withTransaction` da plataforma do Core). A função não faz `COMMIT` nem `ROLLBACK`.
- `at` é a **hora do Core** no momento da validação (DV-02). Nunca é o `clientTime` do validador.
- A função lê o bilhete com `SELECT … FOR UPDATE`. Assim, duas validações simultâneas do último direito de um bilhete resultam no máximo numa aceitação: a segunda espera pela primeira e vê o estado já atualizado.
- Um bilhete recusado não é alterado.
- Erros de infraestrutura (base de dados) propagam-se; quem chama faz `ROLLBACK`.

### Regras (DV-01)

Aplicam-se por esta ordem:

| # | Situação | Resultado | O que se grava |
|---|---|---|---|
| 1 | Não existe bilhete com esse `id` | `rejected`, `ticket-not-found` | nada |
| 2 | `status = 'exhausted'` | `rejected`, `ticket-exhausted` | nada |
| 3 | `duration`, `status = 'active'` e `at >= expires_at` | `rejected`, `ticket-expired` | nada |
| 4 | `journeys`, `status = 'issued'` | `accepted` | `journeys_used = 1`, `activated_at = at`, `status = 'exhausted'` se `journeys = 1`, senão `active` |
| 5 | `journeys`, `status = 'active'` | `accepted` | `journeys_used + 1`; `status = 'exhausted'` quando `journeys_used` chega a `journeys` |
| 6 | `duration`, `status = 'issued'` | `accepted` | `status = 'active'`, `activated_at = at`, `expires_at = at + duration_minutes`, `journeys_used = 1` |
| 7 | `duration`, `status = 'active'` e `at < expires_at` | `accepted` | `journeys_used + 1` (só para estatística: os passes têm viagens ilimitadas) |

A viagem simples (`journeys = 1`) passa logo de `issued` a `exhausted` (regra 4). A duração conta em minutos a partir da 1.ª validação aceite, por isso não depende de mudanças de hora.

### O que a função **não** faz (fica em `ticket-validation`)

- **Anti-passback** (o mesmo bilhete não é aceite duas vezes na mesma viagem, DV-01): precisa das validações por viagem, que são de `ticket-validation`. Verifica-se antes de chamar a função.
- **Idempotência por operação** (FR-14): repetir a mesma operação de validação devolve a decisão original e não volta a chamar a função.
- Saber de quem é o bilhete: o validador não conhece o passageiro.

## 4. Exemplo

Um passe diário comprado e ainda por usar:

| `status` | `journeys_used` | `activated_at` | `expires_at` |
|---|---|---|---|
| `issued` | 0 | `NULL` | `NULL` |

1.ª validação, `at = 2026-12-09T08:00:00Z` → regra 6:

```json
{
  "outcome": "accepted",
  "ticket": {
    "id": "01a2591c-3d40-7b21-8f3a-6c1e2d4b5a69",
    "status": "active",
    "journeysUsed": 1,
    "activatedAt": "2026-12-09T08:00:00.000Z",
    "expiresAt": "2026-12-10T08:00:00.000Z"
  }
}
```

Nova validação, `at = 2026-12-10T08:00:00Z` → regra 3:

```json
{ "outcome": "rejected", "reason": "ticket-expired" }
```

Na carteira, depois das 08:00 de 10/12, o mesmo bilhete aparece como `expired`, e na base de dados continua `active` (§2).

## 5. Verificação prevista

Em `ticket-purchase` (REQ-TP-13, TASK-TP-16):

- testes unitários das regras 1 a 7, com o relógio injetado, incluindo `at` igual a `expires_at` (recusado);
- teste de integração com PostgreSQL real: duas chamadas simultâneas, em transações separadas, ao último direito de um bilhete de 1 viagem → exatamente uma `accepted` e uma `ticket-exhausted`.

Em `ticket-validation`: o teste da validação concorrente da secção 9.1 usa esta função dentro da transação do Core.
