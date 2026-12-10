# ADR-0007: Simulated payment and simulated validators

- **Status:** Accepted
- **Date:** 2026-12-10
- **Deciders:** Bruno Sampaio (author); accepted by the approval of its pull request
- **Related:** D-06, D-03, FR-10, FR-11, FR-12 to FR-14, NFR-5, A-01, A-02, A-05, Q-01 (`Documentation/Requirements.md`); DV-06, DV-07 (`Documentation/plans/duvidas.md`); specs `ticket-purchase` (FD-06, REQ-TP-02, REQ-TP-10, AC-02, §2), `ticket-validation` (REQ-VAL-13, AC-19); `.ai/steering/product.md` (*What this product deliberately does NOT do*); steering principles 12 and 17; ADR-0001, ADR-0004, ADR-0009

## Context

The project brief asks for ticket purchase and for validation by validators (FR-10, FR-12; `Requirements.md`, B1 p. 7), but not for a payment provider or validation hardware. The M1 requirements recorded this as D-06 with assumptions A-02 (a simulated validator connected to the system, retrying the same operation, no new offline acceptance) and A-05 (simulated payment without a real gateway). DV-07 (7/12) accepted a simulated, always-approved payment that collects no financial data, and decided not to confirm with the lecturer as Q-01 suggested, because the assumption was delivered in M1 without objection. `product.md` excludes real payment gateways and real turnstiles. The `ticket-purchase` and `ticket-validation` specs already designed both simulations; TASK-TP-08 and TASK-VAL-07 wait for this ADR (principle 21). This ADR records that decision across both features.

## Decision

The system integrates no payment provider and no physical validator: a completed purchase records a simulated, always-approved payment in the same transaction that issues the ticket, and a validator is any HTTP client authenticated as `staff` that calls `validation-service`, always online.

- **Payment:** the purchase row stores the amount in integer cents, the currency, `payment_method = 'simulated'` and `payment_status = 'approved'`, both enforced by `CHECK` constraints (`ticket-purchase` §2, FD-06). There is no declined-payment path.
- **No payment data:** the client sends no payment fields and the server neither collects nor logs any (FD-06, NFR-5). Where `product.md` says "*any payment field is simulated*", FD-06 applies: there are no payment fields at all.
- **No payment abstraction:** no replaceable payment interface or separate payment service is built; the payment is two columns of the purchase.
- **Validator:** the demonstration validator is the staff-only web page **Validador** (`ticket-validation` REQ-VAL-13, DV-06); any other HTTP client with a `staff` token is equivalent. There is no offline acceptance or local balance: `core-api` always decides (A-02, D-03, ADR-0004), and a client retries with the same key (ADR-0001, ADR-0009). `validatorId` is an identifier sent in the request; there is no device registry.

## Alternatives considered

| Option | Advantages | Disadvantages | Why not chosen |
|---|---|---|---|
| Simulation inside the system | No external dependency or secrets; every flow can be demonstrated; purchase stays one ACID transaction | Payment failures and real hardware cannot be demonstrated | — (chosen) |
| Real gateway in test mode (for example a payment sandbox) | More realistic | External dependency and secrets (principle 17); the payment leaves the purchase transaction; excluded by `product.md` | Not required by the brief; adds risk to FR-11 |
| Separate simulated payment service, able to decline | Payment failures can be tested | One more service, contract and deployment; DV-07 says always approved | Not required; contradicts DV-07 |
| Separate validator simulator (CLI or device) or offline-capable validators | Closer to real validators | Offline acceptance can consume the last right twice, against A-02 and D-03; a CLI adds nothing over an HTTP client | Contradicts A-02 and D-03 |

## Consequences

- **Positive:** no financial or card data exists anywhere in the system; purchase, payment record and ticket are atomic; validation is demonstrable from the browser.
- **Negative / accepted cost:** declined payments, refunds and hardware validators are not shown; replacing the simulation with a real provider later would need a new ADR and a change to the purchase flow and its constraints.
- **Follow-up:** none in the steering. The "Escrever antes de" column of the ADR table named a payment task that does not exist; the payment is part of TASK-TP-08, and TASK-VAL-07 also waits for this ADR (both noted in the table in this pull request).

## Verification

None of this exists yet:

- `ticket-purchase` AC-02 (TASK-TP-08): one purchase is recorded with `paymentMethod = "simulated"`; the request body has no payment fields (`zod` `strict`).
- Migration of TASK-TP-04: the `CHECK` constraints on `payment_method` and `payment_status`.
- `ticket-validation` AC-19 (TASK-VAL-11, manual against the running stack): a `staff` user validates a ticket from the Validador page and can repeat the same operation; visitors and passengers cannot use it.

## AI use

Drafted with Claude Code (desktop) / Claude Opus 5.5, session S-20261210-46, from `Documentation/Requirements.md` (§7 A-01, A-02, A-05, Q-01; §8.3 D-06; FR-10, FR-12), `duvidas.md` (DV-06, DV-07), `.ai/steering/product.md`, the `ticket-purchase` and `ticket-validation` specs and ADR-0001, 0004 and 0009. The project brief PDF could not be read in this session (no PDF tools); it is cited through `Requirements.md`. Bruno Sampaio confirmed the context, decision, alternatives and contradictions, and that no replaceable payment interface is built, before the file was written.
