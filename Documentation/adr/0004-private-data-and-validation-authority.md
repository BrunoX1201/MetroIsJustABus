# ADR-0004: Private databases per service and single-transaction validation authority in core-api

- **Status:** Accepted
- **Date:** 2026-12-09
- **Deciders:** João Santos (author); accepted by the approval of its pull request
- **Related:** D-03, FR-12, FR-13, FR-14, FR-16, NFR-3, NFR-4, A-02 (`Documentation/Requirements.md` §§4.2, 5, 7.1, 8.1–8.3, 9.1, 9.2); DV-01, DV-02, DV-04, DV-19, DV-20 (`Documentation/plans/duvidas.md`); steering principles 1, 2, 7, 14 (`.ai/steering/principles.md`); `backend/contracts/tickets.md`; `backend/contracts/auth-token.md`; `.ai/sdd/specs/ticket-purchase/design.md` (FD-10); ADR-0001, ADR-0003; specs `ticket-validation`, `occupancy-usage`

## Context

The architecture separates `validation-service` (the validator entry point with database `metro_validation`) from `core-api` (owner of tickets, trips, and occupancy with database `metro_core`), per `D-01` and steering principle 1. Without a single transactional authority, two concurrent validation attempts for a ticket's last remaining right could both be accepted, violating `FR-13`, `FR-14`, and `NFR-4`. In addition, `backend/contracts/tickets.md` (§1, §3) and `DV-19` stipulate that only the `tickets` module writes to `tickets` via `ticketsService.consumeForValidation(tx, ticketId, at)`, while `DV-04` (`Documentation/plans/duvidas.md`) refines `NFR-4` so that trip occupancy is incremented inside that same Core transaction rather than asynchronously. This ADR records `D-03` (`Documentation/Requirements.md` §§8.2–8.3) before implementing `ticket-validation`.

## Decision

Each backend exclusively owns its PostgreSQL database (`metro_validation` for `validation-service`, `metro_core` for `core-api`), and **all authoritative validation evaluation, ticket right consumption, validation recording, and occupancy increment execute inside a single ACID transaction in `core-api`**.

- `validation-service` only persists technical attempt/correlation state (e.g. `validation_attempts` keyed by `operation_id`) in `metro_validation` and forwards `POST /v1/internal/validations` to `core-api` using `SERVICE_TOKEN` (`backend/contracts/auth-token.md` §5, `DV-17`) and `requireRole('staff')` at its public boundary (`DV-20`). It never queries `metro_core` and never holds authoritative ticket balances.
- `core-api` evaluates the validation using the Core server clock (`DV-02`), enforces idempotency by `Idempotency-Key` (`FR-14`), checks trip-level anti-passback (`DV-01`), calls `ticketsService.consumeForValidation(tx, ticketId, at)` (which locks the ticket row with `SELECT … FOR UPDATE` per `backend/contracts/tickets.md` §3), persists the authoritative validation record, and increments trip occupancy (`DV-04`) within the same `tx` transaction.
- If any step fails or a database error occurs, `core-api` rolls back the entire transaction so ticket rights, validation logs, and occupancy counters never diverge.

## Alternatives considered

| Option | Advantages | Disadvantages | Why not chosen |
|---|---|---|---|
| Private databases per service + single ACID validation/consumption transaction in `core-api` | Enforces at-most-once consumption on concurrent last-right requests without distributed transactions; keeps schemas and deployments isolated | `core-api` is a synchronous dependency for accepting new validations; no offline acceptance (`A-02`) | — (chosen) |
| Shared database accessed directly by both `validation-service` and `core-api` (`Requirements.md` §8.2) | Removes the internal HTTP hop between the two services | Violates steering principle 1, couples schema migrations and deployments across services, and blurs ownership of `tickets` | Violates `D-03` and principle 1 |
| Replicated ticket balances in validators or distributed 2PC/Saga across services (`Requirements.md` §8.2) | Allows local validation decisions when `core-api` is unreachable | Risks double consumption of the last right across validators or adds complex compensating transactions | Violates `A-02`, `D-03`, and `NFR-4` |

## Consequences

- **Positive:** concurrent validations on a ticket's last right are serialized safely by PostgreSQL row locking; retries with the same `Idempotency-Key` never double-consume rights or double-count occupancy; `validation-service` and `core-api` evolve their schemas independently.
- **Negative / accepted cost:** `validation-service` cannot approve validations when `core-api` is down (`ADR-0001`, `NFR-2`); cross-module writes on `tickets` must go strictly through `ticketsService.consumeForValidation`.
- **Follow-up:** none in `.ai/steering/`. The `ticket-validation` and `occupancy-usage` specs (`requirements.md`, `design.md`, `tasks.md`) must follow this single-transaction boundary and `backend/contracts/tickets.md`.

## Verification

Verification does not exist yet and will be implemented in `ticket-validation` and `occupancy-usage` (`tasks.md` and `validation.md`, covering `FR-13`, `FR-14`, `FR-16`, `NFR-3`, `NFR-4`):

- Integration test against real PostgreSQL (`metro_core` and `metro_validation` separated in `backend/infra/postgres/init.sql`): two concurrent validation attempts for the last right of a single-journey ticket produce at most one `accepted` decision and one `rejected` (`ticket-exhausted`) or anti-passback rejection.
- Integration test for idempotent retry (`FR-14`, `FR-16`): repeating the same `Idempotency-Key` returns the original decision without re-invoking `consumeForValidation` or incrementing trip occupancy a second time.
- Review check: `validation-service` imports no Core repositories and connects only to `metro_validation`.

## AI use

Drafted with Antigravity / Gemini from `Documentation/Requirements.md`, `Documentation/plans/duvidas.md`, `Documentation/plans/2026-12-05-analise-requisitos.md`, `backend/contracts/tickets.md`, `backend/contracts/auth-token.md`, `.ai/sdd/specs/ticket-purchase/design.md`, and `.ai/steering/principles.md`. João Santos reviewed and confirmed the context, decision, alternatives, and `NFR-4`/`DV-04` alignment before writing the files.
