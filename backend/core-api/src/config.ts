/**
 * core-api configuration, read once at startup (TASK-TP-03).
 *
 * DATABASE_URL is required. AUTH_JWT_SECRET becomes required with the authentication task
 * (TASK-TP-06/TP-13), when compose and CI provide it; decision of 2026-12-10 recorded in
 * `.ai/sdd/specs/ticket-purchase/validation.md`.
 */
export interface Config {
  port: number;
  host: string;
  databaseUrl: string;
}

export class ConfigError extends Error {
  override name = 'ConfigError';
}

type Env = Record<string, string | undefined>;

const REQUIRED = ['DATABASE_URL'] as const;

function readPort(value: string | undefined): number {
  if (value === undefined || value.trim() === '') return 3001;
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new ConfigError(`PORT must be a TCP port between 1 and 65535 (got "${value}")`);
  }
  return port;
}

export function loadConfig(env: Env = process.env): Config {
  const missing = REQUIRED.filter((name) => !env[name]?.trim());
  if (missing.length > 0) {
    throw new ConfigError(`Missing required environment variable(s): ${missing.join(', ')}`);
  }

  return {
    port: readPort(env.PORT),
    host: env.HOST?.trim() || '127.0.0.1',
    databaseUrl: env.DATABASE_URL!.trim(),
  };
}
