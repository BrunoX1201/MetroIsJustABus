import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, before, test } from 'node:test';
import express, { type RequestHandler } from 'express';
import { decodeJwt, decodeProtectedHeader, SignJWT, UnsecuredJWT } from 'jose';
import {
  configureAuth,
  createRouter,
  issueAccessToken,
  loadAuthConfig,
  optionalAuth,
  publicRoute,
  requireRole,
  requireServiceToken,
  signTestToken,
} from './auth.js';
import { configureProblem } from './problem.js';

// Test-only values (accounts-access requirements.md §7, common data): S signs user tokens, T is the service token.
const S = 'test-jwt-secret-0123456789abcdef-0123456789';
const T = 'test-service-token-0123456789abcdef-012345';
const OTHER = 'another-jwt-secret-0123456789abcdef-0123456';
const ID_A = '01a25706-e780-76e9-be30-e36bb274bfe0';
const ID_ST = '01a25706-e780-76e9-be30-e36bb274bfe1';

const unauthenticated = {
  type: 'https://metroisjustabus.example/problems/unauthenticated',
  title: 'Authentication required',
  status: 401,
  detail: 'A valid access token is required.',
};
const forbidden = {
  type: 'https://metroisjustabus.example/problems/forbidden',
  title: 'Forbidden',
  status: 403,
  detail: 'This account cannot perform this operation.',
};

let handlerRuns = 0;
const echo: RequestHandler = (request, response) => {
  handlerRuns += 1;
  response.json({ auth: request.auth === undefined ? 'absent' : request.auth });
};

let server: Server;
let baseUrl: string;
let tA: string;
let tST: string;

before(async () => {
  configureAuth({ jwtSecret: S, serviceToken: T });
  configureProblem({ publicPathPrefix: '/api' });

  const router = createRouter();
  router.get('/passenger', requireRole('passenger'), echo);
  router.get('/staff', requireRole('staff'), echo);
  router.get('/optional', optionalAuth(), echo);
  router.get('/public', publicRoute(), echo);
  router.post('/v1/internal/ping', requireServiceToken(), echo);
  // Unmarked routes (AC-17): createRouter() must deny them.
  router.get('/unmarked/get', echo);
  router.route('/unmarked/route').get(echo);
  router.all('/unmarked/all', echo);
  router.options('/unmarked/options', echo);

  const app = express();
  app.use(router);
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Invalid test address');
  baseUrl = `http://127.0.0.1:${address.port}`;

  tA = await signTestToken({ sub: ID_A, role: 'passenger', secret: S });
  tST = await signTestToken({ sub: ID_ST, role: 'staff', secret: S });
});

after(() => new Promise<void>((resolve) => server.close(() => resolve())));

async function call(path: string, options: { authorization?: string; method?: string } = {}) {
  const headers: Record<string, string> = {};
  if (options.authorization !== undefined) headers.authorization = options.authorization;
  const response = await fetch(`${baseUrl}${path}`, { method: options.method ?? 'GET', headers });
  const text = await response.text();
  return { status: response.status, headers: response.headers, body: text ? JSON.parse(text) : undefined };
}

/** HS256 token signed with `secret` and exactly the given claims (to build invalid ones). */
function rawToken(claims: Record<string, unknown>, secret: string): Promise<string> {
  return new SignJWT(claims).setProtectedHeader({ alg: 'HS256', typ: 'JWT' }).sign(new TextEncoder().encode(secret));
}

const now = () => Math.floor(Date.now() / 1000);

function withoutRequestFields(body: Record<string, unknown>) {
  const rest = { ...body };
  delete rest.instance;
  delete rest.traceId;
  return rest;
}

test('should answer 401 with the contract body when the token is missing or invalid (AC-12)', async () => {
  const iat = now();
  const cases: Record<string, string | undefined> = {
    'no Authorization': undefined,
    'Bearer abc': 'Bearer abc',
    'other secret': `Bearer ${await signTestToken({ sub: ID_A, role: 'passenger', secret: OTHER })}`,
    expired: `Bearer ${await signTestToken({ sub: ID_A, role: 'passenger', secret: S, expiresInSeconds: -1 })}`,
    'alg none': `Bearer ${new UnsecuredJWT({ role: 'passenger' }).setSubject(ID_A).setIssuedAt(iat).setExpirationTime(iat + 900).encode()}`,
    'role admin': `Bearer ${await rawToken({ sub: ID_A, role: 'admin', iat, exp: iat + 900 }, S)}`,
    'no exp': `Bearer ${await rawToken({ sub: ID_A, role: 'passenger', iat }, S)}`,
    'sub not a UUID': `Bearer ${await rawToken({ sub: 'not-a-uuid', role: 'passenger', iat, exp: iat + 900 }, S)}`,
  };
  const runsBefore = handlerRuns;
  for (const [name, authorization] of Object.entries(cases)) {
    const response = await call('/passenger', { authorization });
    assert.equal(response.status, 401, name);
    assert.equal(response.headers.get('www-authenticate'), 'Bearer', name);
    assert.deepEqual(withoutRequestFields(response.body), unauthenticated, name);
  }
  assert.equal(handlerRuns, runsBefore, 'the handler must not run');
});

test('should answer 403 for a passenger and pass a staff token when the route requires staff (AC-13)', async () => {
  const runsBefore = handlerRuns;
  const denied = await call('/staff', { authorization: `Bearer ${tA}` });
  assert.equal(denied.status, 403);
  assert.deepEqual(withoutRequestFields(denied.body), forbidden);
  assert.equal(handlerRuns, runsBefore, 'the handler must not run');

  const allowed = await call('/staff', { authorization: `Bearer ${tST}` });
  assert.equal(allowed.status, 200);
  assert.deepEqual(allowed.body, { auth: { accountId: ID_ST, role: 'staff' } });
});

test('should treat optional and public routes as the contract says when called with and without tokens (AC-14)', async () => {
  const anonymous = await call('/optional');
  assert.equal(anonymous.status, 200);
  assert.deepEqual(anonymous.body, { auth: null });

  const passenger = await call('/optional', { authorization: `Bearer ${tA}` });
  assert.equal(passenger.status, 200);
  assert.deepEqual(passenger.body, { auth: { accountId: ID_A, role: 'passenger' } });

  const expired = await signTestToken({ sub: ID_A, role: 'passenger', secret: S, expiresInSeconds: -1 });
  assert.equal((await call('/optional', { authorization: `Bearer ${expired}` })).status, 401);

  for (const authorization of [undefined, 'Bearer abc']) {
    const open = await call('/public', { authorization });
    assert.equal(open.status, 200);
    assert.deepEqual(open.body, { auth: 'absent' });
  }
});

test('should accept only the service token when the route requires it (AC-15)', async () => {
  const ok = await call('/v1/internal/ping', { method: 'POST', authorization: `Bearer ${T}` });
  assert.equal(ok.status, 200);

  for (const authorization of [`Bearer ${OTHER}`, undefined, `Bearer ${tA}`]) {
    const denied = await call('/v1/internal/ping', { method: 'POST', authorization });
    assert.equal(denied.status, 401);
    assert.deepEqual(withoutRequestFields(denied.body), unauthenticated);
  }

  assert.equal((await call('/passenger', { authorization: `Bearer ${T}` })).status, 401);
});

test('should accept a signTestToken token when the route requires its role (AC-16)', async () => {
  const sub = '01a25706-e780-76e9-be30-e36bb274bfe2';
  const token = await signTestToken({ sub, role: 'passenger', secret: S });
  const response = await call('/passenger', { authorization: `Bearer ${token}` });
  assert.equal(response.status, 200);
  assert.equal(response.body.auth.accountId, sub);
});

test('should deny every unmarked route when it is created with createRouter (AC-17)', async () => {
  const routes = [
    { path: '/unmarked/get', method: 'GET' },
    { path: '/unmarked/route', method: 'GET' },
    { path: '/unmarked/all', method: 'PUT' },
    { path: '/unmarked/options', method: 'OPTIONS' },
  ];
  const runsBefore = handlerRuns;
  for (const { path, method } of routes) {
    assert.equal((await call(path, { method })).status, 401, `${method} ${path} without token`);
    assert.equal((await call(path, { method, authorization: `Bearer ${tA}` })).status, 403, `${method} ${path} with tA`);
    assert.equal((await call(path, { method, authorization: `Bearer ${tST}` })).status, 403, `${method} ${path} with tST`);
  }
  assert.equal(handlerRuns, runsBefore, 'the handler must not run');
});

test('should throw at startup when router.use receives a plain function (DD-03)', () => {
  const router = createRouter();
  assert.throws(() => router.use((_request, _response, next) => next()), /createRouter/);
  assert.doesNotThrow(() => router.use('/nested', createRouter()));
});

test('should reject a missing, short or reused secret without echoing it when loading the config (AC-19)', () => {
  const secret = 'a'.repeat(32);
  const token = 'b'.repeat(32);
  const short = 'c'.repeat(31);
  const cases: Array<{ env: NodeJS.ProcessEnv; variable: string; value?: string }> = [
    { env: { SERVICE_TOKEN: token }, variable: 'AUTH_JWT_SECRET' },
    { env: { AUTH_JWT_SECRET: short, SERVICE_TOKEN: token }, variable: 'AUTH_JWT_SECRET', value: short },
    { env: { AUTH_JWT_SECRET: secret }, variable: 'SERVICE_TOKEN' },
    { env: { AUTH_JWT_SECRET: secret, SERVICE_TOKEN: secret }, variable: 'SERVICE_TOKEN', value: secret },
  ];
  for (const { env, variable, value } of cases) {
    assert.throws(
      () => loadAuthConfig(env, { serviceToken: 'required' }),
      (error: Error) => {
        assert.equal(error.name, 'AuthConfigError');
        assert.match(error.message, new RegExp(variable));
        if (value) assert.ok(!error.message.includes(value), 'the message must not contain the value');
        return true;
      },
      variable,
    );
  }

  assert.deepEqual(loadAuthConfig({ AUTH_JWT_SECRET: secret, SERVICE_TOKEN: token }, { serviceToken: 'required' }), {
    jwtSecret: secret,
    serviceToken: token,
  });
  assert.deepEqual(loadAuthConfig({ AUTH_JWT_SECRET: secret }, { serviceToken: 'none' }), { jwtSecret: secret });
});

test('should accept the Bearer scheme in any letter case (RFC 7235, review of #59)', async () => {
  for (const scheme of ['bearer', 'BEARER', 'bEaReR']) {
    const response = await call('/passenger', { authorization: `${scheme} ${tA}` });
    assert.equal(response.status, 200, scheme);
  }
});

test('should issue the login token of the contract with the configured secret (auth-token.md §2, AC-06)', async () => {
  const token = await issueAccessToken({ sub: ID_A, role: 'passenger' });

  assert.equal(token.split('.').length, 3, 'a compact JWS');
  assert.deepEqual(decodeProtectedHeader(token), { alg: 'HS256', typ: 'JWT' });
  const payload = decodeJwt(token);
  assert.deepEqual(Object.keys(payload).sort(), ['exp', 'iat', 'role', 'sub']);
  assert.equal(payload.sub, ID_A);
  assert.equal(payload.role, 'passenger');
  assert.equal(payload.exp, payload.iat! + 900);
  const response = await call('/passenger', { authorization: `Bearer ${token}` });
  assert.equal(response.status, 200);
});
