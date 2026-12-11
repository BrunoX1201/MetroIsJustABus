# ADR-0015: Transaction-scoped coordination for network schedule writes

- **Status:** Accepted. Formal acceptance is pending approval of the pull request containing this ADR.
- **Date:** 2026-12-11
- **Deciders:** David Gregório approved the technical proposal and the preparation of this ADR. Team approval is pending.
- **Related:** Requirements §§8.2–8.3 (D-05, D-08, FR-4, FR-23, NFR-7), DV-12, ADR-0006, ADR-0009, principle 21, the network model contract, network-consultation TASK-NET-18/22, staff-management DD-01/DD-03 and TASK-STF-04/09.

## Context

ADR-0006 preserves the versioned schedule and the history of concrete trips. The network model contract requires publication and materialization to coordinate writes per logical schedule. The occurrence constraint protects the identity of a schedule and service date. Publication can change the applicable schedule version while a first occurrence is being created, so both write paths need a shared locking protocol in the Core transaction.

## Decision

Use PostgreSQL transaction-scoped advisory locks to serialize network schedule writes by logical schedule. NET owns the shared function, which uses the caller's existing transaction client and leaves `BEGIN`, `COMMIT` and `ROLLBACK` to the caller.

```typescript
export function lockNetworkSchedule(
  tx: PoolClient,
  scheduleId: string,
): Promise<void>;
```

- Call `pg_advisory_xact_lock(integer, integer)`. The first key is namespace `0x4E455401`. The second is the signed big-endian `int32` represented by the first four bytes of SHA-256 over the UTF-8 bytes of the canonical lowercase, hyphenated schedule UUID. Reserve `0x4E455402` for future coordination by imported source identity.
- Use `READ COMMITTED`, the isolation level required by this protocol and used with the current Core transaction helper. Acquire the lock before re-reading the occurrence and selecting an applicable published version. Lock acquisition and the re-read are separate SQL statements. The re-read takes a fresh snapshot after any wait, so it can observe the preceding transaction's committed changes.
- When creation is required, persist the occurrence, its initial revision referencing the exact selected schedule version, and all passages atomically. Preserve `UNIQUE (schedule_id, service_date)`. The lock is released on `COMMIT` or `ROLLBACK`. Historical lookup and out-of-window forecasting remain read-only and do not acquire this write-coordination lock.
- Future STF publication acquires resources in this order: DD-03 and ADR-0009 idempotency reservation, imported source identity lock when applicable, logical schedule lock, then row locks needed for writes. When acquiring several locks of the same class, deduplicate the effective keys and acquire them in ascending order.

## Alternatives considered

| Option | Advantages | Disadvantages | Why not chosen |
|---|---|---|---|
| Transaction-scoped advisory lock per logical schedule | Coordinates before reading or writing an occurrence. Releases automatically at transaction end. Requires no schema change. | All participating writers must follow the protocol. Key collisions can cause additional waiting. | — (chosen) |
| `SELECT FOR UPDATE` on a stable entity | Uses an explicit database row with no hash collisions. | Requires a common anchor row on every path, including first publication. A version row belongs to a particular revision. | The existing model does not provide an anchor that is guaranteed to exist on all paths. |
| Occurrence uniqueness alone | Uses the existing constraint to prevent duplicate schedule/date pairs. | Detects conflicts at insertion and does not coordinate version selection with publication. | It protects occurrence identity but leaves the publication race unresolved. |

## Consequences

- **Positive:** Both write paths can use the same Core transaction boundary and reuse the advisory lock without adding schema or changing version history.
- **Negative / accepted cost:** The lock can add waiting under contention. A 32-bit key collision only serializes unrelated identities. Lookups and constraints continue to use full identifiers. The acquisition order reduces deadlock risk among participating paths. Interactions with other locks can still deadlock.
- **Follow-up:** STF will reuse the NET function on its transaction client. The imported source identity namespace is reserved for that future work. OQ-11 and OQ-12 remain open.

## Verification

- **TASK-NET-18:** Run the existing TASK-NET-17 PostgreSQL cases for two independent concurrent sessions, rollback after an effective write, stable concrete identity and forecasts with no write attempts. The cases exist and the Green run is pending.
- **TASK-STF-04/09 and TASK-NET-22:** Verify both orderings of the publication/materialization race and contention over the same imported source identity. These integration checks are pending.

## AI use

Codex / GPT-6 drafted the agreed protocol and alternatives in session `S-20261211-D20`. David Gregório approved the technical proposal, including the `READ COMMITTED` requirement and separate lock and re-read statements, and authorized writing this ADR. Formal team acceptance remains subject to pull request approval.
