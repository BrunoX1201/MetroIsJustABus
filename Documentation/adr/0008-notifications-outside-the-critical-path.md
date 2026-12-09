# ADR-0008: Notifications stay outside the critical path of queries and validation

- **Status:** Accepted
- **Date:** 2026-12-07
- **Deciders:** Miguel Pereira (author); accepted by the approval of its pull request
- **Related:** D-07, D-01 (`Documentation/Requirements.md` §8.2, §8.3); NFR-1; FR-19..FR-21; SYS-ARCH-01; DV-08, DV-09; steering principles 1, 3, 9; ADR-0003, ADR-0005; specs `notifications`, `disruptions` (REQ-DIS-10, AC-23); contract `backend/contracts/events/README.md`

## Context

The brief requires "*a notification capability implemented across an independent application boundary*" (p. 8) and states that "*a failure of the notification functionality should not prevent passengers from consulting lines, stops, and schedules or using other unrelated functionality*" (p. 8). NFR-1 turns this into a testable requirement, and D-07 proposed keeping notifications out of the query and validation paths. The decision has to be explicit before the first `notifications` code, because the easy implementations (a module inside the Core, or a synchronous call from the Core when a disruption changes) would tie the availability of passenger queries and staff operations to the notification service.

## Decision

The `notification-service` is a separately deployed application with its own database (`metro_notifications`), and **no query, validation or disruption operation waits for it**.

- The Core never calls the `notification-service`. The only path from the Core to notifications is the disruption events, through the outbox and RabbitMQ (ADR-0003, ADR-0005).
- The `notification-service` never calls the Core either: events carry everything it needs to select recipients and write the message (affected IDs and display labels; event contract).
- The web calls the `notification-service` only for its own pages (subscriptions, preferences, inbox), through Nginx (`/api/notifications/…`, team plan P-5). When it is down, those pages show an error and every other page keeps working.
- Subscriptions, preferences, processed events and notifications live only in `metro_notifications` (principle 1).

## Alternatives considered

| Option | Advantages | Disadvantages | Why not chosen |
|---|---|---|---|
| Separate service fed only by events; no synchronous calls in either direction | Failures are isolated; the boundary required by the brief is real | Notifications are eventually consistent; labels are copied into events | — (chosen) |
| Notifications as a module inside the `core-api` | Simplest; no events, no second database | Not an independent application boundary; a fault there runs in the same process as queries | Fails the brief (p. 8) and SYS-ARCH-01 |
| Core calls the notification-service over HTTP after each disruption change | Immediate delivery | Disruption operations fail or slow down when notifications are down; needs its own retry and deduplication | Violates NFR-1 and D-07 |
| Notification-service queries the Core for targets and names | Smaller events | Notifications depend on the Core being up; adds coupling in the other direction | Rejected in the event contract (the consumer never calls the Core) |

## Consequences

- **Positive:** stopping the `notification-service` (or RabbitMQ) does not affect network queries, ticket purchase, validation or disruption registration; the failure scenario can be demonstrated in the video.
- **Negative / accepted cost:** a passenger may see a disruption on a trip page before the notification reaches the inbox; display labels are duplicated in the events and can be stale if the network changes after the event; the web must handle the notification service being unavailable on its own pages.
- **Follow-up:** the `notifications` spec must include the NFR-1 system test; Nginx needs the `/api/notifications/` route (platform task P-5). No change to the steering files.

## Verification

- NFR-1 system test: stop the `notification-service`, check that network queries and validation keep answering, register a disruption, restart the service and check that exactly one notification is created (team plan, `notifications`; `scripts/e2e/`, to be written).
- `disruptions` AC-23: with RabbitMQ stopped, disruption registration still succeeds (TASK-DIS-06/07, to be written).
- Review rule: no HTTP client to the `notification-service` in the `core-api`, and none to the `core-api` in the `notification-service` (checked in code review of both specs' PRs).

## AI use

Drafted by Claude Code (Claude Opus 5.5) from D-07, NFR-1, the brief and the event contract, in a session where Miguel asked the agent to work without intermediate confirmations. Miguel reviews it before the pull request is opened.
