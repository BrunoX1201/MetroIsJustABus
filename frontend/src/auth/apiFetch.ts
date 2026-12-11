// Web session (accounts-access DD-10): the token lives in sessionStorage only, never in cookies or localStorage.
export type AccessToken = { accessToken: string; tokenType: 'Bearer'; expiresIn: number };
export type Session = { accessToken: string; expiresAt: string };

const STORAGE_KEY = 'metro.session';
const listeners = new Set<() => void>();

export function readSession(now = Date.now()): Session | null {
  const raw = sessionStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  try {
    const session = JSON.parse(raw) as Session;
    if (typeof session.accessToken === 'string' && Date.parse(session.expiresAt) > now) return session;
  } catch {
    // Corrupt value: treated as no session.
  }
  sessionStorage.removeItem(STORAGE_KEY);
  return null;
}

export function saveSession(token: AccessToken, now = Date.now()): Session {
  const session = { accessToken: token.accessToken, expiresAt: new Date(now + token.expiresIn * 1000).toISOString() };
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  return session;
}

export function clearSession(): void {
  sessionStorage.removeItem(STORAGE_KEY);
}

/** Called when an authenticated call gets 401; returns the unsubscribe function. */
export function onSessionEnded(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** fetch with `Authorization: Bearer` when signed in; a 401 on an authenticated call ends the session. */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  // A session that expired while the page was open is dropped by readSession, but the UI must still end it.
  const signedIn = sessionStorage.getItem(STORAGE_KEY) !== null;
  const session = readSession();
  const headers = new Headers(init.headers);
  if (session) headers.set('Authorization', `Bearer ${session.accessToken}`);
  const response = await fetch(path, { ...init, headers });
  if (response.status === 401 && signedIn) {
    clearSession();
    listeners.forEach((listener) => listener());
  }
  return response;
}
