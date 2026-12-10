import type { Role } from '@metro/shared/auth';
import type pg from 'pg';

export interface AccountRow {
  id: string;
  email: string;
  role: Role;
  password_hash: string;
  created_at: Date;
}

export interface AccountsRepository {
  /** undefined when the email already exists (ON CONFLICT DO NOTHING, DD-02, AC-04). */
  insert(account: { id: string; email: string; passwordHash: string; role: Role }): Promise<AccountRow | undefined>;
  findByEmail(email: string): Promise<AccountRow | undefined>;
  findById(id: string): Promise<AccountRow | undefined>;
}

const COLUMNS = 'id, email, role, password_hash, created_at';

export function accountsRepository(pool: pg.Pool): AccountsRepository {
  return {
    async insert(account) {
      const result = await pool.query<AccountRow>(
        `INSERT INTO accounts (id, email, password_hash, role) VALUES ($1, $2, $3, $4)
         ON CONFLICT (email) DO NOTHING RETURNING ${COLUMNS}`,
        [account.id, account.email, account.passwordHash, account.role],
      );
      return result.rows[0];
    },
    async findByEmail(email) {
      return (await pool.query<AccountRow>(`SELECT ${COLUMNS} FROM accounts WHERE email = $1`, [email])).rows[0];
    },
    async findById(id) {
      return (await pool.query<AccountRow>(`SELECT ${COLUMNS} FROM accounts WHERE id = $1`, [id])).rows[0];
    },
  };
}
