# ADR-0001: Single-attempt 3 s call from validation-service to core-api (exception to principle 10)

- **Status:** Accepted
- **Date:** 2026-12-09
- **Deciders:** João Santos (author); accepted by the approval of its pull request
- **Related:** NFR-2, FR-12, FR-14, A-02, D-02, D-03 (`Documentation/Requirements.md` §§4.2, 5, 7.1, 8.2, 8.3, 9.1); DV-05 (`Documentation/plans/duvidas.md`); E-3 (`Documentation/plans/2026-12-05-analise-requisitos.md` §2); steering principle 10 (`.ai/steering/principles.md`); `Documentation/plans/2026-12-05-plano-equipa.md`; ADR-0003, ADR-0004; spec `ticket-validation`

## Context

Each ticket validation sent to `validation-service` requires a synchronous HTTP decision from `core-api` (`POST /v1/internal/validations`, D-02). Steering principle 10 (`.ai/steering/principles.md`) mandates bounded exponential backoff retries and a circuit breaker on synchronous inter-service calls. However, `NFR-2` (`Documentation/Requirements.md` §5) explicitly forbids `validation-service` from automatically retrying with a new key or accepting validations locally, caps the synchronous call at an initial timeout of 3 s (≤ 3.5 s in failure tests), and requires the first valid request after `core-api` recovers to succeed without restarting services—which an open circuit breaker would block. In `DV-05` (`Documentation/plans/duvidas.md`), the team decided that `NFR-2` prevails and that this exception to principle 10 must be recorded before implementing `ticket-validation`.

## Decision

On the synchronous HTTP call from `validation-service` to `core-api` (`POST /v1/internal/validations`), `validation-service` performs **exactly one attempt** with a configured timeout (initial value 3 s), **no automatic retries**, and **no circuit breaker**; retrying with the **same** `Idempotency-Key` is the responsibility of the validation client.

- `validation-service` configures an explicit request timeout (`CORE_TIMEOUT_MS=3000`) when calling `POST /v1/internal/validations` with the caller's `Idempotency-Key`.
- If `core-api` does not respond within the timeout or is unavailable, `validation-service` does not accept the validation locally, does not open a circuit breaker, and does not automatically retry with another key; it returns `503 Service Unavailable` with `Retry-After`.
- When `core-api` becomes reachable again, the very next valid request is forwarded immediately without requiring service restarts or waiting for a circuit-breaker cooldown.
- If a response was lost after `core-api` committed the validation, the validation client retries with the same `Idempotency-Key` and receives the original decision (`FR-14`, `NFR-2`).

## Alternatives considered

| Option | Advantages | Disadvantages | Why not chosen |
|---|---|---|---|
| Single attempt with 3 s timeout, no automatic retry, no circuit breaker | Meets `NFR-2` (bounded failure ≤ 3.5 s, immediate recovery on first valid request) and preserves idempotent client retries (`FR-14`) | Transient brief Core blips fail fast to the client instead of being masked by `validation-service` | — (chosen) |
| Strict steering principle 10 (bounded exponential backoff retries + circuit breaker) | Shields `core-api` during overload and can hide brief transient glitches | Backoff retries can exceed the 3.5 s failure budget, and an open circuit breaker rejects the first valid request after `core-api` recovers (`E-3`) | Violates `NFR-2` and `DV-05` |
| Asynchronous queue or local offline acceptance in `validation-service` | Validation client does not fail immediately when `core-api` is down | Validators need an immediate explicit answer (`D-02`), and local acceptance without `core-api` risks double-spending the last right | Violates `A-02`, `D-02`, `D-03`, and `NFR-4` |

## Consequences

- **Positive:** failure behavior is deterministic and bounded; recovery is immediate as soon as `core-api` returns; client-driven retries with the same `Idempotency-Key` never duplicate ticket consumption.
- **Negative / accepted cost:** `validation-service` cannot accept validations while `core-api` is unavailable (`Requirements.md` §8.2, `A-02`), and transient Core timeouts surface directly to the validator client as `503`.
- **Follow-up:** `.ai/steering/principles.md` principle 10 is updated in the same PR to reference this exception (`ADR-0001`). The `ticket-validation` spec (`requirements.md`, `design.md`, `tasks.md`) and OpenAPI contracts must specify the 3 s timeout and `503` + `Retry-After` responses.

## Verification

Verification does not exist yet and will be implemented in `ticket-validation` (`tasks.md` and `validation.md`, covering `NFR-2` and `FR-14`):

- Automated failure/recovery test with `core-api` unreachable or blocked beyond 3 s: `validation-service` returns `503` with `Retry-After` in ≤ 3.5 s and zero validations are accepted; restoring `core-api` causes the very first new valid request to succeed without restarting services.
- Automated lost-response retry test: retrying after a committed Core validation with the same `Idempotency-Key` returns the original decision without re-consuming the ticket.

## AI use

Drafted with Antigravity / Gemini from `Documentation/Requirements.md`, `Documentation/plans/duvidas.md`, `Documentation/plans/2026-12-05-analise-requisitos.md`, `Documentation/plans/2026-12-05-plano-equipa.md`, and `.ai/steering/principles.md`. João Santos reviewed and confirmed the context, decision, alternatives, and principle 10 exception before writing the files.
