# ADR-0011: Trusted trace correlation and blue-green monitoring

- **Status:** Accepted on merge of this PR
- **Date:** 2026-12-10
- **Deciders:** Miguel Pereira (FD/DD review in PR #53); Gonçalo Silva (proposal); repository reviewers (acceptance)
- **Related:** NFR-6, NFR-8; `observability` FD-01 to FD-03, DD-01 to DD-04, R-07 to R-10; TASK-OBS-02; ADR-0001, ADR-0005, ADR-0010; steering principle 21

## Context

NFR-6 requires a real operation to be traceable across services and events, while NFR-8 requires failed services and deployments to be diagnosable. The current HTTP proxy strips `/api` and would expose backend `/metrics` and `/ready` unless it blocks their public paths. A client-supplied correlation header must not become trusted merely because it reaches an internal route: the Core's service-token middleware may reject the request after a trace middleware has already started logging. Blue and green containers share a Docker network; the inactive color can be stopped under the current script or left running under the simultaneous deployment prepared in PR #48. Miguel confirmed the spec decisions and identified these boundaries in PR #53; this ADR records the cross-service and infrastructure rules before code is written.

## Decision

Use a 32-character, lowercase, nonzero hexadecimal `X-Trace-Id`, generated at the first public backend. Propagate it only on an authenticated internal HTTP call and in the event envelope's `correlationId`. Write JSON logs to container stdout. Keep Prometheus targets for both colors, with the active color labeled separately, and block operational endpoints at the public proxy.

- Every backend generates a fresh ID at a public boundary. On `/v1/internal/*`, it generates an ID first and adopts a well-formed supplied ID only after `requireServiceToken()` succeeds. Rejected calls log and return the generated ID, including their `401` Problem Details body. Responses return the effective ID in `X-Trace-Id`.
- The Core writes the effective ID into new outbox events as `correlationId`; relay and redelivery preserve it. Consumers correlate logs with this field, while `eventId` remains the deduplication key. Existing v1 schemas remain permissive; new producer tests enforce the selected format.
- `/metrics` and `/ready` listen only on backend ports on the Docker network. Nginx returns `404` for their browser-facing paths on each proxied service before its general `proxy_pass`; a future validation proxy follows the same rule. The block covers all methods, optional trailing slashes and case variations accepted by the backend. The `/api/v1/internal/` block required by `auth-token.md` remains a separate obligation. A proxy rule is preferable to a separate metrics listener because it uses the existing internal service port and keeps configuration small. Grafana remains accessible through an SSH tunnel.
- Prometheus scrapes at 15-second intervals and keeps blue and green targets even when one is stopped. Deploy and rollback update a `file_sd` active-color label atomically at the same state transitions that write `/srv/metro/state/active-color`. Dashboards/alerts use `active=true` for production availability and show both colors for diagnosis. This works with either stopped or simultaneously running inactive containers.

## Alternatives considered

| Option | Advantages | Disadvantages | Why not chosen |
|---|---|---|---|
| `X-Trace-Id`, token-first trust, internal endpoints with proxy blocks, two-color scrape | Small contract; explicit trust boundary and stable targets | Requires middleware ordering and proxy/deploy tests | Chosen |
| Accept any client `X-Trace-Id` | Easier to pass through existing middleware | Lets an untrusted client choose IDs in logs, including a rejected internal request | Breaks the trust boundary in FD-01/DD-01 |
| Full W3C `traceparent` and centralized tracing | Standard trace context and richer analysis | More integration and infrastructure than the minimum NFR-6 demonstration needs | Deferred; FD-01/FD-02 select a simpler minimum |
| Expose metrics on a second internal-only port | Separates operational and application traffic | More listeners, ports and deployment configuration | Unnecessary with explicit proxy blocks and internal Docker networking |
| Discover only running containers | Smaller scrape configuration | A stopped service disappears instead of showing `up=0`; loses fixed blue/green comparison | Fails DD-03 and AC-09 |

## Consequences

- **Positive:** An untrusted caller cannot choose a logged trace ID; public monitor paths do not disclose metrics or dependency state; a stopped target remains visible as `up=0`, while the active-color label prevents a false production alert.
- **Negative / accepted cost:** Correlation is manual through container logs and does not provide spans. Proxy path lists and `file_sd` state must be maintained during deploy and rollback. New producers use a stricter format than the v1 event schemas enforce, so producer tests are required.
- **Follow-up:** TASK-OBS-03 to 08 implement the contract, proxy blocks and monitoring. `backend/contracts/observability.md`, the service OpenAPI files, `auth-token.md`, `events/README.md` and `.ai/steering/conventions.md` reference this decision.

## Verification

Not yet implemented. AC-02 tests public, authenticated internal and rejected service-token headers; AC-03/04/10/11 follow IDs through real flows and redelivery. AC-05/06/12 test internal metrics/readiness and public `404`. AC-07/09 test 15-second scrape, persistent targets and `active` updates during deploy/rollback, with either state of the inactive color. Record the observed results in `observability/validation.md`.

## AI use

Codex drafted this ADR from the human-reviewed `observability` spec (PR #53), proxy and deployment scripts, existing authentication/event contracts and PR #48. Gonçalo requested OBS-02; repository review accepts or changes this proposal before implementation.
