import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';

// DD-01: Node's scrypt defaults (about 16 MiB per hash), stored with the hash so they can change later.
const N = 16384;
const R = 8;
const P = 1;
const SALT_BYTES = 16;
const KEY_BYTES = 64;

function derive(password: string, salt: Buffer, keyLength: number, options: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password, salt, keyLength, options, (error, key) => (error ? reject(error) : resolve(key))),
  );
}

/** `scrypt$N$r$p$<salt base64url>$<hash base64url>` with a random salt (REQ-ACC-02). */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const key = await derive(password, salt, KEY_BYTES, { N, r: R, p: P });
  return ['scrypt', N, R, P, salt.toString('base64url'), key.toString('base64url')].join('$');
}

/** Constant-time check with the parameters read from the stored value; any malformed value → false. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [n, r, p] = parts.slice(1, 4).map(Number);
  const salt = Buffer.from(parts[4]!, 'base64url');
  const expected = Buffer.from(parts[5]!, 'base64url');
  if (![n, r, p].every(Number.isSafeInteger) || salt.length === 0 || expected.length === 0) return false;
  try {
    const key = await derive(password, salt, expected.length, { N: n, r, p });
    return timingSafeEqual(key, expected);
  } catch {
    return false; // invalid parameters, or above scrypt's default memory limit
  }
}

/** Hash of a random password, verified when the email has no account so the work is the same (FD-06). */
export const DUMMY_HASH = await hashPassword(randomBytes(32).toString('base64url'));
