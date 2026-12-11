# Observability contract (TASK-OBS-02)

**Status:** proposed for review in the OBS-02 pull request. **Sources:** NFR-6, NFR-8; `observability` FD-01 to FD-03, DD-01 to DD-04, AC-01 to AC-12 and R-07 to R-10; ADR-0011. This contract applies to `core-api`, `validation-service` and `notification-service`. The HTTP service OpenAPI files describe the operational paths; this document defines the common behavior of all routes and events.

## HTTP correlation

- `X-Trace-Id` is exactly 32 lowercase hexadecimal characters and is not all zero. It is an opaque correlation value, not a user or ticket identifier. Every backend response, including errors and `/health`, `/metrics` and `/ready`, returns the effective ID in `X-Trace-Id`; a Problem Details response also contains the same `traceId` extension.
- At a public service boundary, generate a fresh ID regardless of a supplied `X-Trace-Id`. Do not log the supplied value as `traceId`. The browser-facing Nginx/Vite proxy does not make a client-supplied ID trusted.
- For `POST /v1/internal/validations` and any future `/v1/internal/*` route, first generate an ID. `requireServiceToken()` then validates `Authorization: Bearer <SERVICE_TOKEN>` under `auth-token.md` §5. **Only after successful authentication** may the request context adopt a supplied valid ID. A missing, malformed or invalid ID leaves the generated ID in place. If the service token is absent or invalid, return `401` and log/respond with the generated ID; never adopt the caller's header for that request. Defer the correlated request-start log until after this decision, or use the generated ID for any earlier log.
- On the authenticated `validation-service` → Core call, send the effective ID in `X-Trace-Id` alongside the existing service token and `Idempotency-Key`. The Core returns its effective ID. A timeout or connection failure is logged by the originating service under its own ID; the Core need not log a request it did not receive. No new retry behavior is introduced (ADR-0001).
- Logs are one JSON object per line on container stdout with `timestamp`, `level`, `service`, `traceId` and `msg`. Do not log request/response bodies, authorization headers, secrets, names or contact data. A domain error includes a stable domain code. See `.ai/steering/conventions.md`.

Example: a public validation request carrying `X-Trace-Id: aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa` receives a **new** ID, for example `4bf92f3577b34da6a3ce929d0e0e4736`. The validation service forwards that value to the Core with the service token. If the token is valid, both services and their responses use `4bf92f3577b34da6a3ce929d0e0e4736`; if it is invalid, the Core answers `401` with its own newly generated ID and its log never uses the forwarded value as `traceId`.

## Event correlation

For a new disruption event, the Core stores the current operation's effective `traceId` as `correlationId` in the outbox event. The relay publishes the stored value unchanged; redelivery preserves `eventId` and `correlationId`. The consumer uses that value to correlate its processing logs and keeps deduplication based on `eventId` (`events/README.md`, ADR-0005). It does not derive correlation from a user-controlled field of `payload`.

New producers emit the 32-character ID above. Existing v1 disruption schemas accept a nonempty string of up to 128 characters; they stay permissive for already recorded events and forward compatibility. Consumer tests must accept those valid v1 events, while producer tests assert the new format. This contract does not change `schemaVersion` or the meaning of `eventId`.

Example event excerpt: `{"eventId":"01938a60-1a2b-7c3d-8e4f-000000000001","eventType":"disruption.registered","schemaVersion":1,"producer":"core-api","correlationId":"4bf92f3577b34da6a3ce929d0e0e4736"}`. The complete payload example and schema remain in `events/examples/disruption.registered.v1.example.json` and `events/disruption.registered.v1.schema.json`.

## Operational endpoints and exposure

Each backend serves `GET /metrics` and `GET /ready` directly on its internal Docker-network address, without a version prefix. `/metrics` returns Prometheus text with `http_requests_total` (counter) and `http_request_duration_seconds` (histogram), labeled by `service`, `method`, normalized `route` template (or `unmatched`) and `status_code`. It may also include default process metrics. Labels never contain a raw URL, UUID, email or token. The monitor endpoints themselves are excluded from request series. `up` is produced by Prometheus scraping the target, not by the backend. A scrape failure leaves the blue or green target present and produces `up=0`.

`GET /ready` returns `200` with `{"status":"ready","service":"core-api"}` when its actual dependencies respond, or `503` with `{"status":"not_ready","service":"core-api","dependencies":["postgres"]}` when one fails. Dependency names are generic and never contain hostnames, credentials or URLs. The service value and dependency list vary by backend and by the clients it actually uses. `/health` remains a process-liveness endpoint and does not inherit dependency checks.

`GET /worker-health` (ADR-0014; disruptions REQ-DIS-17, notifications REQ-NOT-11) is served by the Core and the notification service on the same internal address. It reports the background workers, which `/ready` does not: `200 {"status":"ok"}` only when the outbox relay (Core: open RabbitMQ channel and last cycle without error) or the event consumer (notifications: registered on its queue) is ready; `503 {"status":"not_ready"}` otherwise, and `503 {"status":"workers_off"}` with `WORKERS=off`. The production worker containers use it as their healthcheck. The public proxy must block `/api/worker-health` and `/api/notifications/worker-health` with the same rules as `/ready`.

The production Nginx must return `404` for `/api/metrics`, `/api/ready`, `/api/notifications/metrics` and `/api/notifications/ready` before the general proxy locations. If a validation proxy is added, it must also block `/api/validation/metrics` and `/api/validation/ready`. The rule covers all HTTP methods, a trailing slash and case variations that the backend router would accept; a query string must not bypass it. These paths are intended to remain reachable only on the Docker network by monitoring or operators; Grafana is reached through SSH tunneling. `auth-token.md` separately requires the public proxy to block `/api/v1/internal/`. TASK-OBS-06 implements and tests these rules; they are **not implemented by this contract PR**.

Prometheus keeps targets for blue and green, scrapes every 15 seconds and labels the active color from a `file_sd` file updated atomically with `/srv/metro/state/active-color` during deploy and rollback. The inactive color may be stopped (`up=0`) or running (`up=1`); only `active=true` indicates the production traffic color. The script and monitoring changes belong to TASK-OBS-07.

## Contract verification still to implement

- AC-01/02: public header ignored; authenticated internal valid header preserved; malformed header replaced; invalid service token logs/responds with generated ID.
- AC-03/04/10/11: the same ID is visible across a real HTTP call or the outbox, relay and consumer, including redelivery.
- AC-05/06: internal metrics contain normalized labels; readiness reports a real failing dependency while `/health` remains alive.
- AC-12: the public proxy returns `404` for monitor endpoints, including accepted path variants, while an internal caller can reach them.

These are planned tests under TASK-OBS-03/06/08, not results from this documentation change.
