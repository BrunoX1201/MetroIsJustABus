import { timingSafeEqual } from 'node:crypto';
import { METHODS } from 'node:http';
import express, { type Request, type RequestHandler, type Response, type Router } from 'express';
import { jwtVerify, SignJWT } from 'jose';
import { sendProblem } from './problem.js';
import { adoptServiceTrace } from './observability.js';

// Contract: backend/contracts/auth-token.md (§2 token, §3 middleware, §4 errors, §5 service token).
// Design: accounts-access design.md DD-03 to DD-05; ADR-0012.

export type Role = 'passenger' | 'staff';

export interface AuthContext {
  accountId: string;
  role: Role;
}

export interface AuthConfig {
  jwtSecret: string;
  serviceToken?: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Set by the markers: absent on publicRoute(), null on optionalAuth() without a token. */
      auth?: AuthContext | null;
    }
  }
}

export class AuthConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthConfigError';
  }
}

const ROLES: readonly string[] = ['passenger', 'staff'];
const MIN_SECRET_BYTES = 32;
const TOKEN_LIFETIME_SECONDS = 900;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PROBLEMS = 'https://metroisjustabus.example/problems';

// ---------- configuration (DD-04) ----------

function readSecret(env: NodeJS.ProcessEnv, variable: string): string {
  const value = env[variable];
  if (!value) throw new AuthConfigError(`${variable} is required`);
  if (Buffer.byteLength(value, 'utf8') < MIN_SECRET_BYTES) {
    throw new AuthConfigError(`${variable} must have at least ${MIN_SECRET_BYTES} bytes`);
  }
  return value;
}

/** Reads the secrets once, at startup. Error messages name the variable, never the value. */
export function loadAuthConfig(env: NodeJS.ProcessEnv, options: { serviceToken: 'required' | 'none' }): AuthConfig {
  const jwtSecret = readSecret(env, 'AUTH_JWT_SECRET');
  if (options.serviceToken === 'none') return { jwtSecret };
  const serviceToken = readSecret(env, 'SERVICE_TOKEN');
  if (serviceToken === jwtSecret) throw new AuthConfigError('SERVICE_TOKEN must differ from AUTH_JWT_SECRET');
  return { jwtSecret, serviceToken };
}

let configured: { key: Uint8Array; serviceToken?: Buffer } | undefined;

/** Called by each service in index.ts before listening. Until then the markers answer 500 (fail closed). */
export function configureAuth(config: AuthConfig): void {
  configured = {
    key: new TextEncoder().encode(config.jwtSecret),
    serviceToken: config.serviceToken === undefined ? undefined : Buffer.from(config.serviceToken, 'utf8'),
  };
}

// ---------- responses (contract §4) ----------

/** The 401 of contract §4, also for a valid token without an account (FD-12). */
export function unauthenticated(request: Request, response: Response): void {
  response.set('WWW-Authenticate', 'Bearer');
  sendProblem(request, response, {
    type: `${PROBLEMS}/unauthenticated`,
    title: 'Authentication required',
    status: 401,
    detail: 'A valid access token is required.',
  });
}

function forbidden(request: Request, response: Response): void {
  sendProblem(request, response, {
    type: `${PROBLEMS}/forbidden`,
    title: 'Forbidden',
    status: 403,
    detail: 'This account cannot perform this operation.',
  });
}

function notConfigured(request: Request, response: Response): void {
  sendProblem(request, response, {
    type: `${PROBLEMS}/internal-error`,
    title: 'Internal error',
    status: 500,
    detail: 'The request could not be processed.',
  });
}

// ---------- tokens (contract §2, DD-05) ----------

/** null when there is no Authorization header; otherwise the bearer value ('' if malformed). */
function bearer(request: Request): string | null {
  const header = request.headers.authorization;
  if (header === undefined) return null;
  return /^Bearer (.+)$/i.exec(header)?.[1] ?? ''; // the scheme is case-insensitive (RFC 7235)
}

async function verify(token: string, key: Uint8Array): Promise<AuthContext | undefined> {
  try {
    const { payload } = await jwtVerify(token, key, {
      algorithms: ['HS256'],
      requiredClaims: ['sub', 'role', 'iat', 'exp'],
    });
    if (typeof payload.sub !== 'string' || !UUID.test(payload.sub)) return undefined;
    if (typeof payload.role !== 'string' || !ROLES.includes(payload.role)) return undefined;
    return { accountId: payload.sub, role: payload.role as Role };
  } catch {
    return undefined;
  }
}

function sign(sub: string, role: string, key: Uint8Array, expiresInSeconds: number): Promise<string> {
  const iat = Math.floor(Date.now() / 1000);
  return new SignJWT({ role })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(sub)
    .setIssuedAt(iat)
    .setExpirationTime(iat + expiresInSeconds)
    .sign(key);
}

/** The login token (contract §2): signed with the configured secret, by the same code as signTestToken (DD-05). */
export function issueAccessToken(claims: { sub: string; role: Role }): Promise<string> {
  if (!configured) throw new Error('issueAccessToken needs configureAuth at startup');
  return sign(claims.sub, claims.role, configured.key, TOKEN_LIFETIME_SECONDS);
}

/** Test only: a token with the same algorithm and claims as the login's. */
export function signTestToken(options: {
  sub: string;
  role: string;
  expiresInSeconds?: number;
  secret?: string;
}): Promise<string> {
  const secret = options.secret ?? process.env.AUTH_JWT_SECRET;
  const key = secret === undefined ? configured?.key : new TextEncoder().encode(secret);
  if (!key) throw new Error('signTestToken needs a secret: pass one, call configureAuth or set AUTH_JWT_SECRET');
  return sign(options.sub, options.role, key, options.expiresInSeconds ?? TOKEN_LIFETIME_SECONDS);
}

// ---------- markers (contract §3) ----------

const MARKER = Symbol('metro.auth.marker');
const ROUTER = Symbol('metro.auth.router');
type Tagged = { [MARKER]?: true; [ROUTER]?: true };

function marker(handler: RequestHandler): RequestHandler {
  (handler as RequestHandler & Tagged)[MARKER] = true;
  return handler;
}

/** No token or an invalid one → 401; valid token with a role outside `roles` → 403. */
export function requireRole(...roles: Role[]): RequestHandler {
  return marker(async (request, response, next) => {
    if (!configured) return notConfigured(request, response);
    const token = bearer(request);
    const auth = token === null ? undefined : await verify(token, configured.key);
    if (!auth) return unauthenticated(request, response);
    if (!roles.includes(auth.role)) return forbidden(request, response);
    request.auth = auth;
    next();
  });
}

/** No Authorization header → req.auth = null; a bad token is never ignored (401). */
export function optionalAuth(): RequestHandler {
  return marker(async (request, response, next) => {
    if (!configured) return notConfigured(request, response);
    const token = bearer(request);
    if (token === null) {
      request.auth = null;
      return next();
    }
    const auth = await verify(token, configured.key);
    if (!auth) return unauthenticated(request, response);
    request.auth = auth;
    next();
  });
}

/** Public route: the token is not read. */
export function publicRoute(): RequestHandler {
  return marker((_request, _response, next) => next());
}

/** `/v1/internal/*` only: `Authorization: Bearer <SERVICE_TOKEN>`, compared in constant time. */
export function requireServiceToken(): RequestHandler {
  return marker((request, response, next) => {
    const expected = configured?.serviceToken;
    if (!expected) return notConfigured(request, response);
    const given = Buffer.from(bearer(request) ?? '', 'utf8');
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
      return unauthenticated(request, response);
    }
    adoptServiceTrace(request, response);
    next();
  });
}

// ---------- default-deny router (FD-09, DD-03, ADR-0012) ----------

/** Behaves as requireRole() with no roles: 401 without a valid token, 403 with one. */
const denyAll = requireRole();
const ROUTE_METHODS = [...METHODS.map((method) => method.toLowerCase()), 'all'];

function isMarker(value: unknown): boolean {
  return typeof value === 'function' && (value as Tagged)[MARKER] === true;
}

type Methods = Record<string, (...args: unknown[]) => unknown>;

/**
 * An express.Router whose routes deny by default: a route whose first middleware is not a marker
 * gets denyAll in front. router.get/post/.../all go through router.route(), so wrapping route() covers them.
 */
export function createRouter(): Router {
  const router = express.Router();
  const target = router as unknown as Methods & Tagged;

  const route = target.route.bind(router);
  target.route = (path: unknown) => {
    const created = route(path) as Methods;
    for (const method of ROUTE_METHODS) {
      const original = created[method];
      if (typeof original !== 'function') continue;
      created[method] = (...handlers: unknown[]) =>
        original.apply(created, isMarker(handlers.flat(Infinity)[0]) ? handlers : [denyAll, ...handlers]);
    }
    return created;
  };

  const use = target.use.bind(router);
  target.use = (...args: unknown[]) => {
    const functions = args.flat(Infinity).filter((arg) => typeof arg === 'function');
    if (functions.some((fn) => (fn as Tagged)[ROUTER] !== true)) {
      throw new TypeError('router.use only accepts routers made by createRouter() (ADR-0012)');
    }
    return use(...args);
  };

  target[ROUTER] = true;
  return router;
}
