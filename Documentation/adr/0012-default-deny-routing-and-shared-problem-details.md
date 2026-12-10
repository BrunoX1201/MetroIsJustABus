# ADR-0012: Default-deny route registration and shared Problem Details

- **Status:** Accepted
- **Date:** 2026-12-10
- **Deciders:** Bruno Sampaio (author); accepted by the approval of its pull request
- **Related:** FR-18, FR-22, NFR-5 (`Documentation/Requirements.md`); DV-10, DV-17 (`Documentation/plans/duvidas.md`); contract `backend/contracts/auth-token.md` §3 and §4; spec `accounts-access` (FD-09, DD-03, DD-06, REQ-ACC-05, REQ-ACC-06, R-03, R-04, R-08, R-18); `.ai/steering/conventions.md` (*HTTP routes*, *Error format*, *Authentication and authorization*); steering principles 15 and 21; ADR-0011

## Context

The accepted contract `auth-token.md` §3 and `conventions.md` require that a route without an explicit authentication marker is rejected by default, and leave the mechanism to the `accounts-access` design. In Express the opposite is true: a handler registered with `app.get(...)` or `express.Router()` runs for anyone unless someone remembers to add middleware, and today the three backends register `/health` that way. Errors have the same problem: `ticket-purchase` and `notifications` each planned their own `problem.ts`, so the `401`/`403` bodies of the shared middleware (contract §4) and the domain errors of each service could diverge, and the `instance` field depends on the public prefix that the proxy strips, which differs per service. Both rules apply to all three backends and to every feature, so they are recorded here instead of only in one spec (`Documentation/adr/README.md`, "ADR ou DD?").

## Decision

Every backend registers HTTP routes only through `createRouter()` from `@metro/shared/auth`, which denies (`401`/`403`, FD-09) any route whose first middleware is not an authentication marker, and an ESLint rule forbids registering routes any other way; every backend writes error responses only through `sendProblem` from `@metro/shared/problem`, configured once with its public path prefix.

- The markers are `requireRole(...roles)`, `optionalAuth()`, `publicRoute()` and `requireServiceToken()` (contract §3). A route without one gets `denyAll` in front of it, which behaves as `requireRole()` with no roles: no token or an invalid token → `401`, any valid token → `403`; the handler never runs.
- `createRouter()` returns an `express.Router` whose route methods for every verb in `http.METHODS` (lowercased, as Express exposes them, including `head` and `options`) and `all`, and the same methods of `route(path)`, check the first middleware after flattening arrays. `router.use(...)` only accepts other routers created by `createRouter()` and throws at startup if given a function.
- `no-restricted-syntax` in `eslint.config.mjs` forbids, in `backend/*/src` (except `backend/shared/src/auth.ts`): `express.Router()`, `Router()`, `app.get/post/put/patch/delete/all/head/options(...)`, `app.route(...)`, and `app.use(...)` with an inline function of fewer than four parameters. Middleware obtained from a call (`app.use(express.json())`) and four-parameter error handlers remain allowed (R-18).
- `configureProblem({ publicPathPrefix })` is called at startup with the prefix the proxy strips for that service (`/api` for `core-api`, `/api/notifications` for `notification-service`; `validation-service` follows its contract, see Follow-up). `sendProblem(req, res, { type, title, status, detail })` sets `instance` to that prefix plus the request path, without the query string, and without a prefix on `/v1/internal/*`, which must not pass through the proxy (blocked by the platform, `auth-token.md` §5; `requireServiceToken()` protects these routes meanwhile). It adds `traceId` when observability has set it, uses `Content-Type: application/problem+json`, and the middleware's `401` adds `WWW-Authenticate: Bearer`.

## Alternatives considered

| Option | Advantages | Disadvantages | Why not chosen |
|---|---|---|---|
| `createRouter()` with `denyAll`, plus an ESLint rule | Unmarked routes fail closed with the contract's `401`/`403`; the lint rule stops routes created outside it before review | Needs a wrapper over the Express router and a syntax rule with known blind spots (see Consequences) | — (chosen) |
| Check at startup and refuse to boot if a route has no marker | Simple to explain; nothing unmarked ever runs | Fails late (at deploy time) and does not give the `401`/`403` response that FD-09 requires | Not observable as FD-09 asks; slower feedback |
| A global middleware in front of all routes | One line per service | Runs before Express selects the route, so it cannot know which marker the route has | Cannot implement the rule |
| Code review only | No code | Not verifiable by a machine; one missed review opens a route | Fails principle 15 silently |
| One `problem.ts` per service | Each service owns its format | Bodies of the shared middleware and of each service diverge; `instance` built differently | Contract §4 needs one format |

## Consequences

- **Positive:** a forgotten marker produces `401`/`403` instead of an open endpoint; all three backends return one Problem Details format, including the middleware's errors; the rule is checked by tests and by `npm run lint` in CI.
- **Negative / accepted cost:** every route, including `/health` and the observability endpoints `/metrics` and `/ready` (ADR-0011), is created with `createRouter()` and an explicit marker (normally `publicRoute()`). The syntax rule cannot tell a function passed by name (`app.use(handler)`) from a router, and it only recognises the Express application by the name `app` (as in the three `app.ts` today; `const server = express(); server.get(...)` is not caught); both cases are left to code review. Middleware that must run before the routes, such as the trace middleware of ADR-0011, is mounted as `app.use(factory())` or `app.use(name)`.
- **Follow-up:** `conventions.md` (*Authentication and authorization*) lists the four markers and references this ADR, in this PR. `ticket-purchase`, `notifications`, `disruptions` (`design.md:39`), `ticket-validation` (`design.md:58`, PR #45) and `network-consultation` (`design.md:31`, PR #46) use `sendProblem` instead of a `http/problem.ts` of their own, and any local copy of `@metro/shared/auth` is replaced by the one from TASK-ACC-04 (follow-ups in `accounts-access/tasks.md`). The public prefix of `validation-service` is not fixed here: `frontend/nginx.conf` has no location for it today, and the path is being changed from `/api/v1/validations` (contract §7) to `/api/validation/v1/validations` (`ticket-validation` R-01, PR #45); the contract changes first (principle 4), then `configureProblem` uses that prefix.

## Verification

None of this exists yet; it is written in TASK-ACC-03 (tests first, red) and TASK-ACC-04 (`backend/shared/src/auth.test.ts`, `problem.test.ts`):

- `accounts-access` AC-17: unmarked routes created with `get`, `route('/x').get(...)`, `all` and `options` answer `401` without a token and `403` with a valid one, and the handler never runs.
- AC-12 to AC-15: each marker behaves as contract §3, with the `401`/`403` bodies of contract §4.
- `problem.test.ts`: `instance` is the configured prefix plus the path, without the query string, and without a prefix on `/v1/internal/*`; `Content-Type` is `application/problem+json`.
- ESLint check in TASK-ACC-04: temporary files with `express.Router()`, `app.use('/x', (req, res) => …)`, `app.route('/x').get(...)` and `app.options(...)` are reported, and a third with `app.use(express.json())` and a four-parameter error handler is not; result recorded in `accounts-access/validation.md`. After that, `npm run lint` in the `source-checks` CI job keeps enforcing the rule.

## AI use

Drafted with Claude Code (desktop) / Claude Opus 5.5 from `accounts-access` `design.md` (DD-03, DD-06), `requirements.md` (FD-09, AC-12 to AC-17), `review.md` (R-03, R-04, R-08, R-18), `backend/contracts/auth-token.md`, `.ai/steering/conventions.md`, `frontend/nginx.conf`, ADR-0011 and the `ticket-validation` review in PR #45. The ESLint selector for `app.use` was run against the repository's ESLint on sample code before writing. Bruno Sampaio confirmed the context, decision, alternatives and the handling of the contradictions (validation prefix left to its contract; conventions sentence; `problem.test.ts`) before the file was written. Miguel Pereira's review of the pull request (also AI-assisted) found routes that escaped both checks (`app.route`, `head`, `options`, an application not named `app`), missing follow-ups and the wording on `/v1/internal/*`; all were fixed before merge, and the extended selector was run again against the repository's ESLint.
