# ADR-0009: Payload-bound idempotency keys enforced by unique constraints

- **Status:** Accepted
- **Date:** 2026-12-10
- **Deciders:** Bruno Sampaio (author); accepted by the approval of its pull request
- **Related:** D-08, FR-11, FR-14, FR-21, NFR-3, NFR-4 (`Documentation/Requirements.md` §8.3, §9); DV-12 (`Documentation/plans/duvidas.md`); specs `ticket-purchase` (FD-05, FD-07, FD-08, DD-03, §4), `ticket-validation` (FD-05, R-03, R-08), `disruptions` (FD-07, DD-02, R-01), `notifications` (FD-04, DD-02, R-08); `.ai/steering/principles.md` principles 7, 8 and 11; `.ai/steering/conventions.md` (*HTTP routes*); ADR-0001, ADR-0004, ADR-0005, ADR-0013

## Context

D-08 (`Requirements.md` §8.3) states that idempotency keys are bound to the payload and guaranteed by unique constraints: a retry returns the original result, and the same key with different data is a conflict. `Requirements.md` §9 adds "a unique key per scope and a hash of the relevant data". FR-11 (purchase) and FR-14 (validation) depend on it, and principle 7 requires a key on every repeatable operation. Four specs already apply the pattern with the same core (key format, SHA-256 of canonical JSON, `Idempotency-Replayed: true`, `409 idempotency-key-reused`) but differ in the scope of the key, in what the hash covers, in whether a rejected request binds the key, and in whether the original response is stored or rebuilt. TASK-TP-08, TASK-VAL-05, TASK-DIS-09/10 and TASK-NOT-06 wait for this ADR (principle 21). This ADR fixes the common rule and leaves those four points to each spec, as recorded below.

## Decision

Every repeatable HTTP operation that creates or changes state requires an `Idempotency-Key` that is bound to a SHA-256 hash of the canonical request and made unique by a database constraint `UNIQUE (scope, key)` written in the same transaction as the effect; a repeat with the same hash returns the original status and body with `Idempotency-Replayed: true`, and the same key with a different hash returns `409 idempotency-key-reused` without effects.

- **Format:** 8 to 128 characters from `[A-Za-z0-9_-]`. A missing or invalid key returns `400` without effects.
- **Hash:** SHA-256 of the JSON, with keys sorted, of everything that defines the operation: the validated body (normalised by its schema) and, when they exist, the operation name, the path parameters and any identity that is not part of the scope.
- **Scope:** chosen by each spec as a design decision. The default is the authenticated actor (`ticket-purchase`, `disruptions`, `notifications`). When a key crosses services, the scope is global and the caller's identity goes into the hash (`ticket-validation`, FD-05).
- **Uniqueness and concurrency:** the database constraint decides (`INSERT … ON CONFLICT DO NOTHING`), not a prior read. A concurrent request with the same key ends as a repeat (or `409`), never as a second effect.
- **Order:** the key is looked up before the business rules, so a repeat returns the original result even if the state has changed since (`ticket-purchase` AC-14, `notifications` AC-27).
- **Original response:** a spec may store the response body or rebuild it from the stored row, as long as a repeat returns the same status and body.
- **Rejected requests:** by default a request rejected without effects (`4xx`) does not bind the key, so a later request with that key is evaluated again (`ticket-purchase` §4). A spec may bind it, as `ticket-validation` does in `metro_validation` for a `404` (R-03).
- **Retention:** keys are never deleted (DV-12).
- **Not covered:** event deduplication by `eventId` and by (event, recipient), which serves FR-21 and belongs to ADR-0005; account registration, which uses the unique e-mail instead (ADR-0013).

## Alternatives considered

| Option | Advantages | Disadvantages | Why not chosen |
|---|---|---|---|
| Key + payload hash + `UNIQUE` in the effect's transaction | Safe under concurrency without application locks; exact replay; conflicting reuse is observable as `409` | Each spec defines its scope and hash | — (chosen) |
| Key without payload hash (always replay) | Simpler | A key reused by mistake returns the result of another operation, against D-08 | Contradicts D-08 |
| Deduplication by prior read or application lock | No constraints needed | Race between read and write: two tickets or two validations under concurrency (REQ-TP-06, REQ-VAL-09) | Not safe under concurrency |
| One shared middleware and key table per service | Written once | The key would sit outside the effect's transaction, or modules would need a shared transaction; no spec designed it | Breaks atomicity of key and effect |

## Consequences

- **Positive:** a lost response is recovered with the same key and never duplicates a ticket, validation, disruption change or subscription; concurrent duplicates are resolved by PostgreSQL; the four specs share one vocabulary (`Idempotency-Replayed`, `idempotency-key-reused`).
- **Negative / accepted cost:** every repeatable operation needs a key column, a hash column and a constraint; clients must generate and keep a key per intent. The four specs keep different scopes, hash contents and handling of rejected requests, so the rule cannot be checked by one shared test. Keys and hashes grow without limit (DV-12).
- **Follow-up:** none in the steering: principle 7 and `conventions.md` already require the key. `disruptions` OQ-4 and `ticket-validation` TASK-VAL-05 can drop the wait on this ADR.

## Verification

None of this exists yet; each spec writes its tests first in the task named:

- `ticket-purchase` (TASK-TP-08): AC-03 (replay), AC-04 (`409`), AC-07 (`400`), AC-13 (scope per passenger), AC-14 (replay after the type left sale).
- `ticket-validation` (TASK-VAL-05, TASK-VAL-07, TASK-VAL-08): AC-06 (replay, including canonical variants), AC-07 (`409`, also another operator with the same key), AC-11 (lost response after commit), AC-16 (`400`); REQ-VAL-09 (concurrency).
- `disruptions` (TASK-DIS-09, TASK-DIS-10): AC-02 (replay), AC-04 (`400`), AC-27 and AC-28 (concurrent identical requests replay, never `409`), AC-29 (key in another operation → `409`; scope per staff member).
- `notifications` (TASK-NOT-06): AC-02 (replay), AC-26 (`409` and `400`), AC-27 (replay after cancellation).
- Each migration task checks that the `UNIQUE (scope, key)` constraint exists.

## AI use

Drafted with Claude Code (desktop) / Claude Opus 5.5, session S-20261210-46, from `Documentation/Requirements.md` (§8.3 D-08, §9, FR-11, FR-14, FR-21), `duvidas.md` (DV-12), the `requirements.md`, `design.md` and `tasks.md` of `ticket-purchase`, `ticket-validation`, `disruptions` and `notifications`, the `notifications` review (R-08 from PR #34), and ADR-0001, 0004, 0005 and 0013. The agent showed the context, decision, alternatives and four differences between the specs (scope, hash content, rejected requests, stored or rebuilt response); Bruno Sampaio accepted its recommendations: scope and the other three points stay per spec, with the defaults written above.
