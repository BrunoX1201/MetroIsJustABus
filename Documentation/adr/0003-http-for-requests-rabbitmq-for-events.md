# ADR-0003: HTTP/JSON for requests that need an answer, RabbitMQ for events

- **Status:** Accepted
- **Date:** 2026-12-07
- **Deciders:** Miguel Pereira (author); accepted by the approval of its pull request
- **Related:** D-02 (`Documentation/Requirements.md` §8.2, §8.3); SYS-COMM-01, SYS-COMM-02; NFR-1, NFR-2, NFR-3; DV-05, DV-09; steering principles 3, 4, 9, 10; `.ai/steering/tech-stack.md` (Messaging and events); ADR-0001, ADR-0005, ADR-0008; specs `disruptions` (DD-07, DD-08), `ticket-validation`, `notifications`

## Context

The brief requires both "*synchronous communication through appropriate APIs*" and "*asynchronous/event-based communication for appropriate operations*", and asks teams to justify the mechanisms, protocols and data formats (brief v1.1, p. 8–9; SYS-COMM-01/02). Milestone 1 proposed D-02: REST/HTTP JSON where an immediate answer is needed and RabbitMQ to decouple notifications and projections, with the trade-offs in `Requirements.md` §8.2. This ADR records that decision before the first code that depends on it: the shared messaging library (`disruptions` TASK-DIS-04) and the validation call (`ticket-validation`). Without it, each feature could pick its own mechanism, and the notification boundary required by the brief (p. 8) could end up as a synchronous call.

## Decision

Interactions where the caller needs the result to continue use **HTTP with JSON bodies**, described in OpenAPI 3.1 before they are implemented. State changes that other components react to, without the producer waiting for them, are published as **events on RabbitMQ**.

- HTTP: web → `core-api` (queries and commands), web → `notification-service` (subscriptions, preferences, inbox), `validation-service` → `core-api` (validation decision). Contracts in `backend/contracts/openapi/`.
- Events: `core-api` → `notification-service` for disruptions (`disruption.registered`, `.updated`, `.ended`; DV-09). One durable topic exchange, `metro.events`; routing key = `eventType`; persistent messages; JSON Schema per event type and version in `backend/contracts/events/`; envelope from `conventions.md`.
- Every synchronous call between backends has an explicit timeout. For validation → Core, the policy is NFR-2 (one attempt, 3 s, no automatic retry with another key, no circuit breaker; ADR-0001).
- Delivery on RabbitMQ is at least once. Events are published through the transactional outbox (ADR-0005) and consumers are idempotent.
- No service reads another service's database, and the Core never calls the `notification-service` (ADR-0008).

## Alternatives considered

| Option | Advantages | Disadvantages | Why not chosen |
|---|---|---|---|
| HTTP for requests, RabbitMQ for events | Immediate, explicit answer where needed; producers do not depend on consumers being up; both are directly testable against contracts | Two mechanisms to run and test; RabbitMQ is one more component | — (chosen) |
| Events only (asynchronous request/reply for validation and queries) | One mechanism; full temporal decoupling | The validator and the web need an immediate decision or page; request/reply over queues adds correlation, timeouts and reply queues for no gain | Validation needs a bounded, immediate answer (NFR-2; `Requirements.md` §8.2) |
| HTTP only, including Core → notification-service | Simplest stack, no broker | A notification failure would delay or fail the disruption operation; retries and duplicates would be handled ad hoc | Violates NFR-1 and the independent notification boundary (brief p. 8; D-07) |
| gRPC for internal calls | Typed contracts, efficient | New tooling and code generation; the web still needs HTTP/JSON; no performance requirement justifies it (DV-13) | Unjustified complexity for the project |
| Kafka instead of RabbitMQ | Replayable log, high throughput | Much higher operational cost; the volume does not need it | Rejected in `tech-stack.md` (Messaging and events) |

## Consequences

- **Positive:** each interaction has an explicit contract that can be tested on both sides; a stopped `notification-service` or broker does not stop queries, validations or disruption registration.
- **Negative / accepted cost:** validation is temporally coupled to the Core (bounded by NFR-2); events may arrive late, duplicated or out of order, so consumers must deduplicate and tolerate delay; RabbitMQ has to be deployed, monitored and included in CI.
- **Follow-up:** none in the steering files (the decision matches principles 3, 4 and 10, with the NFR-2 exception recorded in ADR-0001, still in the backlog of `Documentation/adr/README.md`). The `notifications` spec must cite the event contract instead of calling the Core.

## Verification

- OpenAPI linting and contract tests for the HTTP interfaces: `disruptions` TASK-DIS-02 and the `ticket-validation` contract task (to be written in its `tasks.md`).
- `@metro/shared/events` integration test publishing and consuming on `metro.events` with the CI RabbitMQ: `disruptions` TASK-DIS-04 (to be written).
- Every published disruption event validates against its JSON Schema: `disruptions` TASK-DIS-13 (to be written).
- NFR-1 system test (notification-service stopped, queries and validation keep working): `notifications` spec (to be written).

## AI use

Drafted by Claude Code (Claude Opus 5.5) from `Requirements.md` §8.2–8.3, the brief, `tech-stack.md` and the event contract, in a session where Miguel asked the agent to work without intermediate confirmations; the decision is the one recorded in D-02. Miguel reviews it before the pull request is opened.
