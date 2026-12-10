/**
 * Creates the staff account from STAFF_EMAIL and STAFF_PASSWORD (FD-07, DD-09), the only way a staff
 * account is born. Idempotent: an existing staff email changes nothing. Never prints the email or the
 * password. Exit codes: 0 created or already staff; 1 invalid configuration or password; 2 passenger email.
 *
 *   npm run create-staff --workspace backend/core-api     (or: node dist/scripts/create-staff.js)
 */
import { v7 as uuidv7 } from 'uuid';
import { ConfigError, loadConfig } from '../config.js';
import { createPool } from '../infra/db.js';
import { accountsRepository } from '../modules/accounts/accounts.repository.js';
import { registerSchema } from '../modules/accounts/accounts.schemas.js';
import { hashPassword } from '../modules/accounts/password.js';

function fail(code: number, message: string): never {
  console.error(`create-staff: ${message}`);
  process.exit(code);
}

let databaseUrl: string;
try {
  databaseUrl = loadConfig().databaseUrl;
} catch (error) {
  if (!(error instanceof ConfigError)) throw error;
  fail(1, error.message);
}
for (const name of ['STAFF_EMAIL', 'STAFF_PASSWORD']) {
  if (!process.env[name]) fail(1, `${name} is required`);
}
// Same normalisation and policy as the public registration (FD-01, FD-02).
const parsed = registerSchema.safeParse({ email: process.env.STAFF_EMAIL, password: process.env.STAFF_PASSWORD });
if (!parsed.success) fail(1, 'STAFF_EMAIL or STAFF_PASSWORD does not meet the account rules (FD-01, FD-02)');

const pool = createPool({ connectionString: databaseUrl });
try {
  const accounts = accountsRepository(pool);
  const { email, password } = parsed.data;
  const created = await accounts.insert({ id: uuidv7(), email, passwordHash: await hashPassword(password), role: 'staff' });
  if (created) {
    console.log('create-staff: staff account created');
  } else if ((await accounts.findByEmail(email))?.role === 'staff') {
    console.log('create-staff: the staff account already exists; nothing changed');
  } else {
    process.exitCode = 2; // accounts are never promoted (FD-07)
    console.error('create-staff: the email belongs to a passenger account; nothing changed');
  }
} finally {
  await pool.end();
}
