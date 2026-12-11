import { useAuth } from './AuthProvider.tsx';
import { CredentialsForm } from './LoginPage.tsx';

export function RegisterPage() {
  const { register, showScreen } = useAuth();
  return <CredentialsForm title="Registar" intro="Cria uma conta de passageiro. A palavra-passe tem de ter entre 8 e 128 caracteres." submitLabel="Criar conta"
    passwordAutoComplete="new-password" minPasswordLength={8} onSubmit={register}
    switchLabel="Já tens conta? Entra ↗" onSwitch={() => showScreen('login')} />;
}
