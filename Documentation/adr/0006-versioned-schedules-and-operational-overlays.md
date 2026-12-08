# ADR-0006: Versioned schedules and operational overlays

- **Status:** Accepted
- **Date:** 2026-12-08
- **Deciders:** David (network owner), following Miguel's review. Team approval is pending in PR #20.
- **Related:** D-05, Requirements §§8.2 and 9.2, FR-1 to FR-5, FR-23, NFR-7, DV-03, DV-11, DV-12, and the Day 0 team plan.

The status follows the ADR submission convention. Approval of the PR records formal team acceptance.

## Context

The Core must publish schedule plans, retain their history and link each concrete trip revision to the exact schedule revision used. Disruptions overlay that plan under DV-03. The Day 0 plan listed five tables before the team examined the Metrobus timetables and the versioning constraints. The separate ticket contract and the ticket-purchase and ticket-validation specs govern versioned ticket conditions and protection of acquired rights under D-05 and NFR-7.

## Decision

Use eight relational tables as specified in the [network model contract](../../backend/contracts/network-model.md), following [Miguel's second review](https://github.com/BrunoX1201/MetroIsJustABus/pull/20#issuecomment-7525895865).

- `lines`, `stops` and `line_stops` hold the catalogue. `schedule_versions` and `schedule_stop_times` hold recurring schedules and their ordered local passes. `trips`, `trip_versions` and `trip_stop_times` hold concrete occurrences, plan revisions and their ordered UTC passes.
- A recurring schedule has a stable logical UUID for its weekly variant. A concrete occurrence has a separate stable UUID, unique by logical schedule and service date. Each schedule revision and each trip revision has its own internal UUID. Composite foreign keys enforce the trip identity and its link to the exact schedule revision. Independent schedules can depart simultaneously.
- Select the published schedule revision with the latest effective start on or before the service date. Normal publication rejects retroactive starts and conflicting publications for the same schedule and effective date. Keep prior versions and passes under DV-12. Whether publication triggers revisions of existing occurrences is pending.
- The Core materializes on demand, commits the occurrence and all its passes together, and returns the persisted identity on concurrent requests. The validation flow can obtain an occurrence without a prior public query. A rolling service-date window limits new writes. Its bounds are pending, and historical reads of existing occurrences remain available.
- Derive the weekly variant from the original service date, including overnight departures. Use local time plus day offset and apply the Lisbon conversion rules in DV-11 at second precision. Line queries use service dates and stop queries use the civil date of each passage.
- Target recurring schedule UUIDs in disruption events. The occurrence's planned UTC departure determines whether it falls within the disruption interval. The event label describes the first recurring pass, and the validation flow uses the concrete occurrence UUID. Operational overlays preserve the original plan.

## Alternatives considered

| Option | Advantages | Cost and assessment |
|---|---|---|
| Eight relational tables | Separates recurring plans from concrete occurrences, expresses key integrity constraints as foreign keys, preserves history, and fits the existing contract and published UUIDs. | Three additional tables. Chosen. |
| Five relational tables | Fits the original Day 0 list and can represent revision history. | Shared typed rows require discriminators in queries, type-dependent pass fields and additional cross-row checks on writes. Considered. |

## Consequences

The database can enforce reference integrity across the separate entity types. The Core still coordinates publication, materialization and the invariants of each recurring series. First access may write a concrete plan. The operational seed supplies the complete recurring catalogue, and independently prepared test fixtures cover smaller scenarios. Align the Day 0 plan and affected specs, agree validator provisioning, fixed capacity and validation audit references with João, and depend on Miguel's event contract update.

## Verification

Planned integration checks cover concurrent materialization, validation without a prior passenger query, historical lookup, exact schedule references, simultaneous S1 departures, date-based publication and conflict rejection, both Lisbon time changes and restoration of the original plan after a disruption. Task IDs belong to the respective specs. The ticket specs cover acquired rights after catalogue changes.

## AI use

Codex revised the ADR and network contract using the decisions confirmed by David and Miguel's PR feedback. The full Metrobus JSON set was checked against the documented counts and reference examples. Team review is pending.
