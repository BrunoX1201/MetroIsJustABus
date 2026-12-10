# ADR-0014: One active background-worker color in simultaneous blue-green deployment

- **Status:** Accepted on merge of this PR
- **Date:** 2026-12-10
- **Deciders:** Gonçalo Silva (proposal); Miguel Pereira and repository reviewers (acceptance)
- **Related:** NFR-1, NFR-3, NFR-8, D-04; ADR-0005, ADR-0008, ADR-0010; disruptions DD-07/TASK-DIS-07, notifications DD-05/TASK-NOT-09; production deployment plan; PR #48

## Context

PR #48 prepares the production VM to keep both application colors running after promotion. The edge proxy directs HTTP to one color, but both colors share PostgreSQL and RabbitMQ. The current disruptions design starts the outbox relay inside core-api by default, and notifications starts its consumer and retry work inside notification-service. If both colors run these loops, the old version can publish or consume events indefinitely after traffic has moved to the new version. Row locks and event idempotency prevent duplicate effects but do not choose which **version** processes an event. The deployment plan's statement that this is safe is therefore too broad.

## Decision

Keep the HTTP services of both colors available, but run background event work in **only one color at a time**. The worker owner is the color selected for production traffic after a successful promotion. Relay, RabbitMQ consumers and notification retry/delivery loops must run as separately controlled worker processes or containers, not automatically in every HTTP process. Reuse the service images and domain code, with an explicit worker mode; the HTTP mode does not start these loops. For production this changes disruptions DD-07's current in-process relay choice; Miguel must update that design before TASK-DIS-07 implementation.

- A new color is started and smoke-tested with its HTTP services available and its background workers stopped. The old color continues to process events until the handoff.
- To promote, stop the old workers from claiming new work, wait for in-flight work to finish or safely return to the queue, then start the target workers. At no point may both colors claim new outbox rows or consume the same queues. A bounded handoff may temporarily have **zero** workers; the outbox and durable queues retain pending work (NFR-1, ADR-0005).
- Switch the HTTP proxy only after target workers pass their startup/health check. If draining or startup fails, leave HTTP on the old color, stop any target workers and restore the old worker owner. A failed public smoke after switching restores the old proxy and worker owner; state files continue to identify the old color.
- On a successful deploy, record the new HTTP and worker owner together in deployment state. Keep the old HTTP color running for rollback, but its workers stopped. On manual rollback, perform the reverse handoff; if rollback smoke fails, restore the current proxy and workers and leave the reserve HTTP color running for another attempt.
- Crash recovery must never start workers of both colors by default. If ownership is uncertain, leave workers stopped, alert an operator and reconcile the state with the HTTP proxy before resuming one color. Event handlers remain idempotent and tolerate re-delivery across the handoff.

## Alternatives considered

| Option | Advantage | Cost / reason rejected |
|---|---|---|
| Separate, explicitly controlled workers in only one color | Keeps both HTTP colors warm without two versions competing for events; enables a checked handoff | Requires worker entrypoints, Compose services and deployment/rollback orchestration; chosen |
| Leave workers in both running colors | No handoff orchestration | The old version can handle new events indefinitely; locks and idempotency do not fix version ownership |
| Restart HTTP containers to toggle worker environment flags | No separate worker process | Recreates the live HTTP service during promotion/rollback and weakens the simultaneous blue-green availability goal |
| Stop the entire previous color after promotion | Simple worker isolation | Loses the warm HTTP rollback that PR #48 and the 4 GiB VM enable |

## Consequences

- **Positive:** A warm HTTP reserve remains available, while outbox and RabbitMQ work has one version owner. Durable storage protects events during the short worker gap.
- **Negative / accepted cost:** Deployment and rollback gain a worker handoff with failure recovery. Both service owners must expose a worker mode and a health/drain mechanism; a failed handoff prevents promotion.
- **Follow-up:** Gonçalo adds the worker services, state handling and handoff to the production Compose and deploy/rollback scripts before event workers run in production. Miguel aligns disruptions and notifications specs and implements separate relay/consumer modes in TASK-DIS-07 and TASK-NOT-09. PR #48's immediate rollback fix is independent; it does not by itself implement this ADR.

## Verification

Before enabling event workers in production, automated integration tests must show: (1) with both HTTP colors running, only the active worker color claims/publishes/consumes; (2) a queued event survives a bounded zero-worker handoff and is delivered once; (3) target-worker startup failure leaves HTTP and workers on the old color; (4) failed rollback smoke restores proxy and workers while keeping the reserve HTTP color running; and (5) crash/restart with uncertain ownership does not start both worker colors. Record commands, run IDs and VM observations in deployment and feature validation evidence. These tests do not exist yet.

## AI use

Codex drafted this decision from the review on PR #48, the current deployment scripts, disruptions and notifications designs and ADR-0005/0008/0010. Repository review is required before implementation.
