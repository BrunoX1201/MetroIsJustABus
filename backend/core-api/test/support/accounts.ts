import { signTestToken, type Role } from '@metro/shared/auth';
import type pg from 'pg';
import { v7 as uuidv7 } from 'uuid';
import { hashPassword } from '../../src/modules/accounts/password.js';

// Computed once per process: scrypt costs tens of milliseconds (DD-08).
let passwordHash: Promise<string> | undefined;

/**
 * Inserts an account directly (DD-08) and returns a token for it, for tests of other features whose
 * operations need an existing account (audit_log.actor_id has a FK). Staff accounts are never created
 * like this outside tests (FD-07).
 */
export async function createTestAccount(pool: pg.Pool, options: { role: Role }): Promise<{ accountId: string; token: string }> {
  const accountId = uuidv7();
  passwordHash ??= hashPassword('test-account-password');
  await pool.query('INSERT INTO accounts (id, email, password_hash, role) VALUES ($1, $2, $3, $4)', [
    accountId,
    `${accountId}@example.test`,
    await passwordHash,
    options.role,
  ]);
  return { accountId, token: await signTestToken({ sub: accountId, role: options.role }) };
}
