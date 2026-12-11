import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { apiFetch, clearSession, onSessionEnded, readSession, saveSession, type AccessToken, type Session } from './apiFetch.ts';

export type Me = { accountId: string; email: string; role: 'passenger' | 'staff' };
export type AuthScreen = 'login' | 'register' | null;

type Auth = {
  me: Me | null;
  session: Session | null;
  screen: AuthScreen;
  /** Message shown on the Entrar page (session ended, account created). */
  notice: string;
  lastEmail: string;
  showScreen: (screen: AuthScreen) => void;
  /** Resolve to an error message in European Portuguese, or null on success. */
  login: (email: string, password: string) => Promise<string | null>;
  register: (email: string, password: string) => Promise<string | null>;
  logout: () => void;
};

const AuthContext = createContext<Auth | null>(null);
const UNAVAILABLE = 'O serviço está indisponível. Tenta de novo dentro de momentos.';

async function post(path: string, body: unknown): Promise<Response | null> {
  try {
    return await apiFetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(() => readSession());
  const [me, setMe] = useState<Me | null>(null);
  const [screen, setScreen] = useState<AuthScreen>(null);
  const [notice, setNotice] = useState('');
  const [lastEmail, setLastEmail] = useState('');

  const endSession = useCallback((message: string) => {
    clearSession();
    setSession(null);
    setMe(null);
    setNotice(message);
    setScreen('login');
  }, []);

  useEffect(() => onSessionEnded(() => endSession('A sessão terminou. Entra de novo.')), [endSession]);

  // The account (email, role) always comes from /v1/me, never from the token.
  useEffect(() => {
    if (!session) return;
    let active = true;
    apiFetch('/api/v1/me', { headers: { Accept: 'application/json' } })
      .then(async (response) => { if (active && response.ok) setMe(await response.json() as Me); })
      .catch(() => {});
    return () => { active = false; };
  }, [session]);

  const showScreen = useCallback((next: AuthScreen) => { setNotice(''); setScreen(next); }, []);

  const login = useCallback(async (email: string, password: string) => {
    setLastEmail(email);
    const response = await post('/api/v1/auth/login', { email, password });
    if (!response) return UNAVAILABLE;
    if (response.status === 200) {
      setSession(saveSession(await response.json() as AccessToken));
      setNotice('');
      setScreen(null);
      return null;
    }
    if (response.status === 401) return 'Email ou palavra-passe incorretos.';
    if (response.status === 400) return 'Verifica o email e a palavra-passe.';
    return UNAVAILABLE;
  }, []);

  const register = useCallback(async (email: string, password: string) => {
    setLastEmail(email);
    const response = await post('/api/v1/auth/register', { email, password });
    if (!response) return UNAVAILABLE;
    if (response.status === 201) {
      setNotice('Conta criada. Entra com o teu email e a tua palavra-passe.');
      setScreen('login');
      return null;
    }
    if (response.status === 409) {
      // A lost 201 also ends here: the account exists, so the next step is to sign in (design §7).
      setNotice('Esta conta já existe. Entra com o teu email.');
      setScreen('login');
      return null;
    }
    if (response.status === 400) return 'Verifica o email e usa uma palavra-passe com 8 a 128 caracteres.';
    return UNAVAILABLE;
  }, []);

  const logout = useCallback(() => endSession(''), [endSession]);

  return <AuthContext.Provider value={{ me, session, screen, notice, lastEmail, showScreen, login, register, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth(): Auth {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('useAuth outside AuthProvider');
  return auth;
}
