import { SignJWT } from 'jose';

/**
 * Test-only token issuer with the signature of `signTestToken` in `backend/contracts/auth-token.md` §3.
 * It only signs tokens (HS256, `sub`, `role`, `iat`, `exp`); it never validates them.
 * Replace with the export of `@metro/shared/auth` when `accounts-access` provides it.
 */
export async function signTestToken(options: {
  sub: string;
  role: string;
  expiresInSeconds?: number;
  secret?: string;
}): Promise<string> {
  const secret = options.secret ?? process.env.AUTH_JWT_SECRET;
  if (!secret) throw new Error('AUTH_JWT_SECRET must be set before signing test tokens');

  const iat = Math.floor(Date.now() / 1000);
  return new SignJWT({ role: options.role })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(options.sub)
    .setIssuedAt(iat)
    .setExpirationTime(iat + (options.expiresInSeconds ?? 900))
    .sign(new TextEncoder().encode(secret));
}
