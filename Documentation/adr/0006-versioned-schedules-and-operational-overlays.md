# ADR-0006: Versioned schedules and operational overlays

- **Status:** Proposed for team review
- **Date:** 2026-12-08 (draft)
- **Deciders:** Pending team review
- **Related:** D-05, Requirements §§8.2 and 9.2, FR-1 to FR-5, FR-23, NFR-7, DV-03, DV-11, DV-12, and the Day 0 team plan

This draft follows the ADR template from PR #16. Once the proposal is agreed for submission as a decision, the ADR PR uses the status defined by that guide. Approval of that PR records the team's acceptance.

## Context

The Core must retain published schedule and trip plans, link each trip revision to the exact schedule revision used, and apply disruptions over the published plan. The Day 0 plan lists five tables. PR #20 currently proposes eight tables that represent recurring schedules, recurring stop times and trip revisions separately. D-05 also requires versioned ticket conditions and protection of acquired rights. The ticket contract and the ticket-purchase and ticket-validation specs govern that separate model.

## Decision

**Proposal.** Use the five Day 0 tables for the network. Keep the line, stop and ordered route catalogue in `lines`, `stops` and `line_stops`. Store both schedule and trip revisions as typed rows in `trips`, with their ordered passes in `trip_stop_times`. Use the same public UUIDs already defined for the seed.

- Each series has a stable UUID anchored by its first revision. Each revision has its own row ID. A concrete revision references the exact schedule revision, and its own ordered passes store planned UTC instants. Schedule passes store local time and day offset under DV-11. The catalogue can change while the published sequences and times remain recoverable.
- **Database guarantees.** Primary keys and foreign keys keep parent revisions, schedule references and stops resolvable. A unique key on series and revision prevents duplicate revisions. A partial unique key on logical schedule and service date for the first concrete revision prevents duplicate recurring occurrences. Later revisions keep the original occurrence identity. The departure instant is outside this key, so independent schedules can depart simultaneously. Uniqueness by revision and position preserves order without collapsing different passages. Row checks enforce valid discriminators and field combinations.
- **Transactional Core guarantees.** A series anchor must be its first revision and match its type and line. A concrete revision must retain the anchor's service date and occurrence key, and its schedule reference must identify a schedule revision of the same line and logical schedule. The pass representation must match its parent type. Use composite foreign keys where practical and enforce the remaining cross-row checks on every write. Persist the plan and all passes atomically. Concurrent materialization of the same recurring occurrence returns the persisted identity after the unique-key conflict is resolved. Serialize revision writes by series and coordinate selection with publication.
- **Proposed selection by service date.** Among published revisions for the logical schedule and applicable weekly variant, select the one with the latest effective start date on or before the service date. A single current flag is insufficient to select plans for different dates. The team still needs to decide how to handle retroactive publication, publications that conflict on the same effective date, and changes to occurrences already materialized. Overnight service-date attribution remains open under NET OQ-3.
- An edit appends a revision. For example, publishing schedule revision H2 leaves trip revision T1 linked to H1 with its original passes. A subsequent T2 can reference H2 and retain the same public trip ID. DV-03 overlays disruptions on the selected plan, and DV-12 preserves earlier revisions during the project. Ticket purchase and validation retain the applicable ticket conditions so later catalogue changes preserve acquired rights under D-05 and NFR-7.

## Alternatives considered

| Option | Advantages | Disadvantages | Assessment |
|---|---|---|---|
| Five relational tables | Follows the Day 0 table list and preserves exact relational references | Typed rows require cross-row checks and type-aware queries | Recommended for team review |
| Eight relational tables | Separate entity types and simpler foreign-key constraints | Three additional tables and separate paths for recurring and concrete stop times | Retain in PR #20 until the ADR is approved |
| Five tables with embedded version documents | Fewer relational rows | Exact revision references and stop integrity become harder to enforce | Prefer relational revisions |

## Consequences

- Consumer-facing trip IDs and representations stay stable. The Core owns history and resolves an occurrence before its public ID is handed to consumers.
- The five-table schema needs explicit type checks. The eight-table proposal keeps an advantage where the team prefers simpler declarative integrity at the cost of more tables.
- After approval, align the network contract, the relevant specs and the planned verification. Agree the validator context with João and expansion of open-ended disruptions with Miguel. Coordinate with the ticket owners on their existing contracts.

## Verification

Proposed integration checks cover concurrent materialization, validation without a prior passenger query, historical lookup after a schedule edit, rejection of a wrong schedule reference, the simultaneous S1 departures, date-based selection once the policy is agreed, both Lisbon time changes and restoration of the original plan after a disruption ends. Ticket tests cover acquired rights after catalogue changes. Task IDs will be assigned in the respective specs. These checks are planned.

## AI use

Codex drafted the comparison and this proposal. David requested the five-table option for review while retaining the eight-table contract. Team acceptance is pending.
