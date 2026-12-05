import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

export const pool = new pg.Pool({ connectionString: process.env.NOTIFICATION_DATABASE_URL, connectionTimeoutMillis: 2000 });
export async function migrate() {
  if (!process.env.NOTIFICATION_DATABASE_URL) throw new Error('NOTIFICATION_DATABASE_URL is required');
  const sql = await readFile(fileURLToPath(new URL('../migrations/001_notifications.sql', import.meta.url)), 'utf8');
  await pool.query(sql);
}
