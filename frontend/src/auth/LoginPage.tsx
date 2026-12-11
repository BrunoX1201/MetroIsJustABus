import { useState, type FormEvent } from 'react';
import { useAuth } from './AuthProvider.tsx';

type Props = {
  title: string;
  intro: string;
  submitLabel: string;
  passwordAutoComplete: 'current-password' | 'new-password';
  minPasswordLength: number;
  onSubmit: (email: string, password: string) => Promise<string | null>;
  switchLabel: string;
  onSwitch: () => void;
};

/** Shared by Entrar and Registar: email + password, error shown in an alert region. */
export function CredentialsForm(props: Props) {
  const { notice, lastEmail } = useAuth();
  const [email, setEmail] = useState(lastEmail);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError((await props.onSubmit(email.trim(), password)) ?? '');
    setBusy(false);
  }

  return <section className="section-block auth-page" aria-labelledby="auth-title">
    <form className="panel auth-card" onSubmit={submit}>
      <span className="eyebrow">A TUA CONTA</span>
      <h2 id="auth-title">{props.title}</h2>
      <p>{props.intro}</p>
      {notice && <p className="auth-notice" role="status">{notice}</p>}
      <label className="form-field">Email
        <input type="email" required maxLength={254} autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} />
      </label>
      <label className="form-field">Palavra-passe
        <input type="password" required minLength={props.minPasswordLength} maxLength={128} autoComplete={props.passwordAutoComplete} value={password} onChange={(event) => setPassword(event.target.value)} />
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="primary-button" type="submit" disabled={busy}>{busy ? 'Aguarda…' : props.submitLabel}</button>
      <p className="session-note">A sessão dura 15 minutos. Depois disso, entra de novo.</p>
      <button type="button" className="text-link" onClick={props.onSwitch}>{props.switchLabel}</button>
    </form>
  </section>;
}

export function LoginPage() {
  const { login, showScreen } = useAuth();
  return <CredentialsForm title="Entrar" intro="Entra para comprar bilhetes e ver a tua carteira." submitLabel="Entrar"
    passwordAutoComplete="current-password" minPasswordLength={1} onSubmit={login}
    switchLabel="Ainda não tens conta? Regista-te ↗" onSwitch={() => showScreen('register')} />;
}
