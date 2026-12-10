# ADR-0005: Transactional outbox in the Core and idempotent consumers

- **Status:** Accepted
- **Date:** 2026-12-07
- **Deciders:** Miguel Pereira (author); accepted by the approval of its pull request
- **Related:** D-04 (`Documentation/Requirements.md` §8.2, §8.3); NFR-3, NFR-4; FR-21; DV-09, DV-12; steering principles 6, 7, 8, 11; ADR-0003, ADR-0008; specs `disruptions` (REQ-DIS-08, REQ-DIS-10, DD-07, AC-21..AC-23), `notifications`; contract `backend/contracts/events/README.md`

## Context

When staff register, change or end a disruption, the Core must change its own state and also tell the `notification-service`, which lives behind an independent boundary (brief p. 8). Writing the database and publishing to RabbitMQ are two separate systems: publishing before the commit can announce a change that is then rolled back, and publishing after the commit loses the event if the process stops in between. The brief asks to handle communication failures "*without causing unintended effects, such as … sending the same notification multiple times*" (p. 8) and to keep consistency when an operation involves several components (p. 9). Milestone 1 proposed D-04 (outbox, relay, idempotent consumers) and principle 6 requires it; this ADR fixes the concrete rules before the outbox task of `disruptions` (TASK-DIS-07).

## Decision

Every event produced by the `core-api` is written to an **outbox table in `metro_core` in the same transaction** as the state change. A **relay** publishes pending rows to RabbitMQ and marks them published only after the broker confirms. Delivery is **at least once**, and **every consumer is idempotent**.

- Table `outbox_events` (`id` = `eventId`, `event_type`, full `envelope` as JSON, `occurred_at`, `published_at`, `attempts`, `last_error`). Rows are not deleted during the project (DV-12).
- The relay runs inside the `core-api` process, polls with `SELECT … FOR UPDATE SKIP LOCKED`, publishes on a confirm channel to `metro.events` with routing key = `eventType` and `messageId = eventId`, and sets `published_at` after the confirmation. Without a broker it retries the connection with bounded exponential backoff and never blocks HTTP requests.
- Consumers record each processed `eventId` in their own database, in the same transaction as the effect, before acknowledging (principle 8; `conventions.md`). A redelivered event is acknowledged without a new effect.
- Consumers keep the last processed version per aggregate (e.g. `disruptionId`) and ignore older or equal versions, because ordering is not guaranteed (event contract).
- A message that does not validate against its schema is rejected to the consumer's dead-letter queue without requeue.

## Alternatives considered

| Option | Advantages | Disadvantages | Why not chosen |
|---|---|---|---|
| Transactional outbox + relay + idempotent consumers | No lost events, no events for rolled-back changes; broker outages do not block writes | Duplicates and some delay; one more table and a background loop | — (chosen) |
| Publish after commit, no outbox | Simple | An event is lost if the process stops between commit and publish | Breaks NFR-4 and the notification flow of §9.1 |
| Publish inside the transaction, before commit | Simple | Announces changes that may be rolled back ("phantom" events) | Breaks principle 6 |
| Distributed transaction (2PC/XA) between PostgreSQL and RabbitMQ | Atomic in theory | RabbitMQ does not take part in XA; heavy and fragile | Not available / unjustified |
| Change data capture (e.g. Debezium on the WAL) | No polling, no relay code | New infrastructure (Kafka Connect or similar) to run in both environments | Operational cost out of proportion (`tech-stack.md`) |
| Separate relay service | Independent scaling | One more deployable, image, pipeline job and health check | No volume to justify it; `SKIP LOCKED` already supports two Core instances (blue-green) |
| `LISTEN/NOTIFY` instead of polling | Lower latency | Notifications are lost while nobody listens, so the table and a poll are still needed | Adds complexity without removing the outbox |

## Consequences

- **Positive:** a disruption and its event are always consistent; RabbitMQ can be down while staff keep registering disruptions, and the events go out when it returns; redelivery never creates a second notification.
- **Negative / accepted cost:** events arrive with a delay of up to the poll interval (`OUTBOX_POLL_MS`, 1 s by default); duplicates are possible, so every consumer pays for deduplication; the outbox table grows for the duration of the project.
- **Follow-up:** the `notifications` spec defines the processed-events table and the version check; any new Core producer reuses the `outbox` module instead of publishing directly. No change to the steering files (principles 6 and 8 already require this).

## Verification

- `disruptions` AC-21 (a failing outbox insert rolls back the disruption and its audit row), AC-22 (an aborted transaction never publishes; a committed event is published after a relay restart) and AC-23 (with RabbitMQ stopped, registration still succeeds and the event is published later): TASK-DIS-06 and TASK-DIS-07 (to be written).
- Consumer deduplication: the `notifications` acceptance test "same event twice → one notification" (team plan, `notifications`; to be written in its spec).

## AI use

Drafted by Claude Code (Claude Opus 5.5) from D-04, the brief, the steering principles, the `disruptions` design (DD-07) and the event contract, in a session where Miguel asked the agent to work without intermediate confirmations. Miguel reviews it before the pull request is opened.
