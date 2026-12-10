import { issueAccessToken } from '@metro/shared/auth';
import { v7 as uuidv7 } from 'uuid';
import { DomainError } from '../../domain-error.js';
import type { AccountsRepository } from './accounts.repository.js';
import { DUMMY_HASH, hashPassword, verifyPassword } from './password.js';

const TOKEN_LIFETIME_SECONDS = 900; // auth-token.md §2; not configurable

export interface Credentials {
  email: string; // already normalised by the schema (FD-01)
  password: string;
}

/** Registration, login and GET /v1/me (REQ-ACC-01, 03, 04). Errors are DomainError codes the routes map. */
export function createAccountsService(repository: AccountsRepository, passwords = { hashPassword, verifyPassword }) {
  return {
    async register({ email, password }: Credentials) {
      // Hashed before the INSERT, outside any transaction (design §5.1).
      const passwordHash = await passwords.hashPassword(password);
      const row = await repository.insert({ id: uuidv7(), email, passwordHash, role: 'passenger' });
      if (!row) throw new DomainError('email-already-registered', 'The email is already registered.');
      return { accountId: row.id, email: row.email, role: row.role, createdAt: row.created_at.toISOString() };
    },

    async login({ email, password }: Credentials) {
      const account = await repository.findByEmail(email);
      // The same scrypt work with or without an account (FD-06).
      const valid = await passwords.verifyPassword(password, account?.password_hash ?? DUMMY_HASH);
      if (!account || !valid) throw new DomainError('invalid-credentials', 'Invalid credentials.');
      const accessToken = await issueAccessToken({ sub: account.id, role: account.role });
      return { accessToken, tokenType: 'Bearer', expiresIn: TOKEN_LIFETIME_SECONDS };
    },

    async me(accountId: string) {
      const account = await repository.findById(accountId);
      if (!account) throw new DomainError('unauthenticated', 'The token has no account.'); // FD-12
      return { accountId: account.id, email: account.email, role: account.role };
    },
  };
}
