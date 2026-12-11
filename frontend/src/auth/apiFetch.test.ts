import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { installSessionStorage, json, stubFetch } from '../testSupport.ts';
import { apiFetch, clearSession, onSessionEnded, readSession, saveSession } from './apiFetch.ts';

let storage: Map<string, string>;
beforeEach(() => { storage = installSessionStorage(); });

test('should keep the token in sessionStorage with its expiry when the login succeeds (DD-10)', () => {
  const now = Date.parse('2026-12-11T10:00:00.000Z');
  const session = saveSession({ accessToken: 'tkn', tokenType: 'Bearer', expiresIn: 900 }, now);
  assert.deepEqual(session, { accessToken: 'tkn', expiresAt: '2026-12-11T10:15:00.000Z' });
  assert.deepEqual(readSession(now), session);
  assert.equal(storage.size, 1);
});

test('should forget a session whose expiry has passed when it is read (DD-10)', () => {
  const now = Date.parse('2026-12-11T10:00:00.000Z');
  saveSession({ accessToken: 'tkn', tokenType: 'Bearer', expiresIn: 900 }, now);
  assert.equal(readSession(now + 900_000), null);
  assert.equal(storage.size, 0);
});

test('should send the Bearer token when a session exists (REQ-ACC-12)', async () => {
  saveSession({ accessToken: 'tkn', tokenType: 'Bearer', expiresIn: 900 });
  const calls = stubFetch(json(200, {}));
  await apiFetch('/api/v1/me');
  assert.equal(calls[0].url, '/api/v1/me');
  assert.equal(new Headers(calls[0].init.headers).get('Authorization'), 'Bearer tkn');
});

test('should not send Authorization when there is no session', async () => {
  const calls = stubFetch(json(200, {}));
  await apiFetch('/api/v1/ticket-types', { headers: { Accept: 'application/json' } });
  const headers = new Headers(calls[0].init.headers);
  assert.equal(headers.get('Authorization'), null);
  assert.equal(headers.get('Accept'), 'application/json');
});

test('should end the session and notify when an authenticated call gets 401 (AC-23)', async () => {
  saveSession({ accessToken: 'expired', tokenType: 'Bearer', expiresIn: 900 });
  let ended = 0;
  const stop = onSessionEnded(() => { ended += 1; });
  stubFetch(json(401, { status: 401 }));
  const response = await apiFetch('/api/v1/me');
  stop();
  assert.equal(response.status, 401);
  assert.equal(readSession(), null);
  assert.equal(ended, 1);
});

test('should not end anything when an anonymous call gets 401 (wrong password on login)', async () => {
  let ended = 0;
  const stop = onSessionEnded(() => { ended += 1; });
  stubFetch(json(401, { status: 401 }));
  await apiFetch('/api/v1/auth/login', { method: 'POST' });
  stop();
  assert.equal(ended, 0);
});

test('should forget the token when the user signs out (AC-23)', () => {
  saveSession({ accessToken: 'tkn', tokenType: 'Bearer', expiresIn: 900 });
  clearSession();
  assert.equal(readSession(), null);
  assert.equal(storage.size, 0);
});

// Review of PR #72 (Miguel): a session that expired on its own while the page was open must also end in the UI.
test('should end the session when the stored session expired and the call gets 401', async () => {
  installSessionStorage();
  saveSession({ accessToken: 'tkn', tokenType: 'Bearer', expiresIn: 900 }, Date.now() - 901_000);
  let ended = 0;
  const stop = onSessionEnded(() => { ended += 1; });
  stubFetch(json(401, { status: 401 }));
  await apiFetch('/api/v1/me/tickets');
  stop();
  assert.equal(ended, 1);
});
