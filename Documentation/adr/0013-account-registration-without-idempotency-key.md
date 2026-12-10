# ADR-0013: Account registration without `Idempotency-Key`

- **Status:** Accepted
- **Date:** 2026-12-10
- **Deciders:** Bruno Sampaio (author); accepted by the approval of its pull request
- **Related:** FR-11, FR-18, D-08 (`Documentation/Requirements.md`); spec `accounts-access` (FD-03, FD-05, AMB-3, REQ-ACC-01, AC-01, AC-02, AC-04, R-07, TASK-ACC-17); `.ai/steering/principles.md` principles 7 and 11; `.ai/steering/conventions.md` (*HTTP routes*); ADR-0009

## Context

Principle 7 requires an idempotency key for every operation that can be repeated, and `conventions.md` (*HTTP routes*) requires the `Idempotency-Key` header on idempotent operations that create resources and rejects requests without it with `400`. `POST /v1/auth/register` creates an account and can be repeated, for example when the response is lost (`accounts-access` AC-02). The `accounts-access` spec decided (FD-03) that registration does not use the header: the normalised e-mail, unique in the `accounts` table, already prevents a second account, which is the duplicate effect that idempotency protects against (FR-11, D-08, principle 11). The spec review (R-07) found that this contradicts the letter of the steering, so the exception is recorded here (`Documentation/adr/README.md`, "ADR ou DD?"). It is also an exception to D-08: a repeated registration does not return the original response.

## Decision

`POST /v1/auth/register` does not require `Idempotency-Key`; the unique normalised e-mail is its natural key, so a repeat never creates a second account and receives `409 email-already-registered` (FD-05) instead of the original `201`.

- Uniqueness is enforced by the database (`UNIQUE (email)` on `accounts`, written with `INSERT … ON CONFLICT (email) DO NOTHING`), not by a prior read, so concurrent requests also create exactly one account.
- If a client sends `Idempotency-Key` on this route, the header is ignored: it is neither stored nor validated, and the request is not rejected.
- The exception covers this route only. Every other operation that creates resources or can be repeated keeps principle 7 and the conventions (ADR-0009).

## Alternatives considered

| Option | Advantages | Disadvantages | Why not chosen |
|---|---|---|---|
| Unique e-mail as natural key, no header | No key table or payload hash; does not depend on ADR-0009; concurrency already covered by the unique constraint (AC-04) | A client whose response was lost gets `409` instead of the original `201` and must sign in | — (chosen) |
| Mandatory `Idempotency-Key`, as in ticket purchase (D-08) | Follows the letter of principle 7; a repeat returns the original `201` | Needs a key table and a payload comparison that includes the password (store a hash of a request containing it, or leave it out of the comparison); depends on ADR-0009; the caller has no token yet, so there is no actor to scope the key to; the unique e-mail is still needed | Adds storage and a password-handling question for no protection the unique e-mail does not already give |
| Same e-mail and same password return the original `201` | A lost response is recovered without the user signing in | Registration must verify the password like a login; the result depends on the password, against FD-05 and AC-02 (any password → `409`) | Turns registration into a second login and contradicts FD-05 |
| Optional `Idempotency-Key` | Accepts both kinds of client | Two code paths to test; without the header the behaviour is the chosen one anyway | Adds no protection |

## Consequences

- **Positive:** registration stays a single insert guarded by a constraint; no request containing a password is stored or hashed for idempotency.
- **Negative / accepted cost:** after a lost response the user sees "Esta conta já existe" (`accounts-access` design, error table) and signs in instead of being taken straight in. The `409` reveals that the e-mail is registered, as FD-05 already accepts.
- **Follow-up:** principle 7 and `conventions.md` (*HTTP routes*) get one sentence referencing this ADR, in this pull request. Unrelated to this decision, the examples in principle 7 ("*ticket purchase, validation, notification sending*") do not match the list of repeatable operations in `AGENTS.md`, which also includes disruption registration; left as found.

## Verification

None of this exists yet; the tests are written in TASK-ACC-09 (`accounts-access`), tests first:

- AC-01: a registration without `Idempotency-Key` returns `201` and creates one account.
- AC-02: registering the same e-mail again (also with different case) returns `409` with `type` ending in `email-already-registered`; there is still one account, with the original hash.
- AC-04: two concurrent registrations with the same new e-mail return one `201` and one `409`; one account exists. TASK-ACC-09 requires it to pass 20 runs in a row.

## AI use

Drafted with Claude Code (desktop) / Claude Opus 5.5, session S-20261210-46, from `accounts-access` `requirements.md` (AMB-3, FD-03, FD-05, REQ-ACC-01, AC-01 to AC-04), `design.md` (§4, error table), `review.md` (R-07), `tasks.md` (TASK-ACC-09, TASK-ACC-17), `.ai/steering/principles.md`, `.ai/steering/conventions.md`, `AGENTS.md` and `Documentation/Requirements.md` (§8.3, D-08). Bruno Sampaio confirmed the context, decision, alternatives and contradictions before the file was written, and decided that an `Idempotency-Key` sent on registration is ignored (the sources did not say). The third alternative and the missing-actor point come from an earlier draft of this ADR saved by the agent in Bruno's notes, added afterwards at his request.
