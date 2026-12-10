import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DomainError } from '../../domain-error.js';
import { createAccountsService } from './accounts.service.js';
import { DUMMY_HASH } from './password.js';

// FD-06, R-13: an unknown email costs the same scrypt verification, against the dummy hash.
test('should verify once against the dummy hash and answer invalid-credentials when the email has no account (FD-06)', async () => {
  const calls: [string, string][] = [];
  const service = createAccountsService(
    {
      insert: async () => assert.fail('login must not insert'),
      findByEmail: async () => undefined,
      findById: async () => undefined,
    },
    {
      hashPassword: async () => assert.fail('login must not hash'),
      verifyPassword: async (password, stored) => {
        calls.push([password, stored]);
        return false;
      },
    },
  );

  await assert.rejects(
    service.login({ email: 'ninguem@example.test', password: 'pw-valida-1' }),
    (error: unknown) => error instanceof DomainError && error.code === 'invalid-credentials',
  );
  assert.deepEqual(calls, [['pw-valida-1', DUMMY_HASH]]);
});
