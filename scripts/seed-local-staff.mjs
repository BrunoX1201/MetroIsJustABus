import { loadEnvFile } from 'node:process';
import { randomBytes, scrypt as callbackScrypt } from 'node:crypto';
import { promisify } from 'node:util';
import pg from 'pg';
import { v7 as uuidv7 } from 'uuid';

if (process.env.NODE_ENV === 'production' || process.env.CI) throw new Error('Local development only');
loadEnvFile('.env');
const email = process.env.STAFF_EMAIL;
const password = process.env.STAFF_PASSWORD;
if (!email || !password || password.length < 12) throw new Error('Set STAFF_EMAIL and STAFF_PASSWORD (at least 12 characters) in local .env');
const salt = randomBytes(16).toString('hex');
const hash = (await promisify(callbackScrypt)(password, salt, 64)).toString('hex');
const client = new pg.Client({ connectionString: process.env.CORE_DATABASE_URL ?? 'postgresql://metro_core:metro_core_dev@127.0.0.1:55432/metro_core' });
await client.connect();
try {
  await client.query('INSERT INTO accounts(id,email,password_hash,role) VALUES($1,$2,$3,$4) ON CONFLICT(email) DO UPDATE SET password_hash=EXCLUDED.password_hash,role=EXCLUDED.role', [uuidv7(), email.toLowerCase(), `${salt}:${hash}`, 'staff']);
  console.log('Conta operacional local preparada.');
} finally { await client.end(); }
