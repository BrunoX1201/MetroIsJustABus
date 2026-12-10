# ADR-0014: One active background-worker color in simultaneous blue-green deployment

- **Status:** Accepted on merge of this PR
- **Date:** 2026-12-10
- **Deciders:** Gonçalo Silva (proposal); Miguel Pereira (accepted the central decision in PR #56); repository reviewers (acceptance on merge)
- **Related:** NFR-1, NFR-3, NFR-8, D-04; ADR-0005, ADR-0008, ADR-0010; disruptions DD-07/TASK-DIS-07, notifications DD-05/TASK-NOT-09; production deployment plan; PR #48

## Context

PR #48 lets the production VM keep both application colors running after promotion. The edge proxy directs HTTP to one color, but both colors share PostgreSQL and RabbitMQ. The current disruptions design starts the outbox relay inside core-api by default, and notifications starts its consumer and retry work inside notification-service. If both colors run these loops, the old version can publish or consume events indefinitely after traffic has moved to the new version. Row locks and event idempotency prevent duplicate effects but do not choose which **version** processes an event. The deployment plan's statement that this is safe is therefore too broad.

## Decision

Keep the HTTP services of both colors available, but run background event work in **only one color at a time**. The worker owner is the color selected for production traffic after a successful promotion. In production, use separate worker containers built from the same Core and notification images. The HTTP containers have WORKERS=off; the active worker containers have WORKERS=on and are not routed through the public proxy. This avoids recreating the live HTTP containers during a color switch. For local development, the development VM and container smoke, WORKERS defaults to on in the ordinary HTTP process so event flows keep working without separate worker containers. Production sets the flag explicitly. Miguel accepted this flag and will update disruptions DD-07 and notifications DD-05 before implementing TASK-DIS-07/TASK-NOT-09.

- A new color is started and smoke-tested with its HTTP services available and its background workers stopped. The old color continues to process events until the handoff.
- To promote, stop the old worker containers gracefully before starting the target worker containers. Wait for in-flight work to finish or safely return to the queue. At no point may both colors claim new outbox rows or consume the same queues. A bounded handoff may temporarily have **zero** workers; the outbox and durable queues retain pending work (NFR-1, ADR-0005).
- Switch the HTTP proxy only after target workers pass their startup/health check. If draining or startup fails, leave HTTP on the old color, stop any target workers and restore the old worker owner. A failed public smoke after switching restores the old proxy and worker owner; state files continue to identify the old color.
- On a successful deploy, record the new HTTP and worker owner together in deployment state. Keep the old HTTP color running for rollback, but its workers stopped. On manual rollback, perform the reverse handoff; if rollback smoke fails, restore the current proxy and workers and leave the reserve HTTP color running for another attempt.
- Crash recovery must never start workers of both colors by default. If ownership is uncertain, leave workers stopped, alert an operator and reconcile the state with the HTTP proxy before resuming one color. Event handlers remain idempotent and tolerate re-delivery across the handoff.

## Alternatives considered

| Option | Advantage | Cost / reason rejected |
|---|---|---|
| Separate, explicitly controlled worker containers from the same images, in only one color | Keeps both HTTP colors warm without two versions competing for events; enables a checked handoff | Requires worker mode, Compose services and deployment/rollback orchestration; chosen |
| Leave workers in both running colors | No handoff orchestration | The old version can handle new events indefinitely; locks and idempotency do not fix version ownership |
| Restart HTTP containers to toggle worker environment flags | No separate worker process | Recreates the live HTTP service during promotion/rollback and weakens the simultaneous blue-green availability goal |
| Stop the entire previous color after promotion | Simple worker isolation | Loses the warm HTTP rollback that PR #48 and the 4 GiB VM enable |

## Consequences

- **Positive:** A warm HTTP reserve remains available, while outbox and RabbitMQ work has one version owner. Durable storage protects events during the short worker gap.
- **Negative / accepted cost:** Deployment and rollback gain a worker handoff with failure recovery. Both service owners must expose a worker mode and a health/drain mechanism; a failed handoff prevents promotion.
- **Version compatibility:** The target workers start before the HTTP proxy switches. They can therefore process outbox rows written by the old Core and events from the previous producer version. Consecutive producer/consumer versions must remain compatible within the same schemaVersion, as required by the event contract (backend/contracts/events/README.md); incompatible changes use a new schemaVersion.
- **Follow-up:** Gonçalo adds the worker containers, state handling and handoff to the production Compose and deploy/rollback scripts before event workers run in production. Miguel aligns disruptions DD-07 and notifications DD-05, implements WORKERS=on|off in TASK-DIS-07/TASK-NOT-09 and keeps the default on in local Compose, scripts/dev.mjs, the development VM and container smoke. PR #48's rollback fix is already integrated; it does not implement this ADR.

## Verification

**Minimum before enabling event workers in production:** an integration test or disposable-stack rehearsal shows both HTTP colors running with only the active worker containers processing events. Stop the old workers, start the target workers and verify that an event queued during the gap is eventually handled once, without two worker colors running together. The deploy/rollback scripts must refuse a switch if the target workers do not start and must restore the prior owner on failure. Record the command, run ID and observed container states. These checks do not exist yet.

**Follow-up tests:** automate target-worker startup failure, public smoke failure during rollback and crash/restart with uncertain ownership. They remain required to harden the deployment, but do not block the first event-enabled release once the minimum above passes and the failure paths have been reviewed.

## AI use

Codex drafted this decision from the review on PR #48, the current deployment scripts, disruptions and notifications designs and ADR-0005/0008/0010. Repository review is required before implementation.
