import { randomBytes } from 'node:crypto';

const DEV_SECRET_NAMES = ['AUTH_JWT_SECRET', 'SERVICE_TOKEN'];

/**
 * Local `npm run dev` only. Generate a fresh 256-bit value when a secret was
 * not provided. Never replace a supplied (even invalid) non-empty value:
 * production and backend startup validation must still reject bad secrets.
 *
 * The caller owns `env`; values stay in memory and are inherited by the
 * Core and notification service as part of the same dev session.
 */
export function ensureDevelopmentSecrets(env, generateBytes = randomBytes) {
  const generated = [];
  for (const name of DEV_SECRET_NAMES) {
    if (env[name] === undefined || env[name] === '') {
      env[name] = generateBytes(32).toString('hex');
      generated.push(name);
    }
  }
  return generated;
}
