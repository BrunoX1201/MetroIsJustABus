/**
 * validation-service configuration, read once at startup (TASK-VAL-03; design §2, §9).
 *
 * DATABASE_URL, CORE_API_URL, AUTH_JWT_SECRET and SERVICE_TOKEN are required with no defaults
 * (principle 17). MIGRATE_ON_START defaults to false (ADR-0010: production runs migrations as a
 * dedicated one-shot step).
 */
import { AuthConfigError, loadAuthConfig, type AuthConfig } from '@metro/shared/auth';

export interface ValidationAuthConfig extends AuthConfig {
  serviceToken: string;
}

export interface Config {
  port: number;
  host: string;
  databaseUrl: string;
  coreApiUrl: string;
  coreTimeoutMs: number;
  auth: ValidationAuthConfig;
  migrateOnStart: boolean;
}

export class ConfigError extends Error {
  override name = 'ConfigError';
}

type Env = Record<string, string | undefined>;

const REQUIRED = ['DATABASE_URL', 'CORE_API_URL', 'AUTH_JWT_SECRET', 'SERVICE_TOKEN'] as const;

function readPort(value: string | undefined): number {
  if (value === undefined || value.trim() === '') return 3002;
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new ConfigError(`PORT must be a TCP port between 1 and 65535 (got "${value}")`);
  }
  return port;
}

function readCoreApiUrl(value: string): string {
  const trimmed = value.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new ConfigError('CORE_API_URL must be a valid http(s) URL');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new ConfigError('CORE_API_URL must use http or https protocol');
  }
  return trimmed.replace(/\/+$/, '');
}

function readCoreTimeoutMs(value: string | undefined): number {
  if (value === undefined || value.trim() === '') return 3_000;
  const timeoutMs = Number(value);
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1) {
    throw new ConfigError(`CORE_TIMEOUT_MS must be a positive integer in milliseconds (got "${value}")`);
  }
  return timeoutMs;
}

function readMigrateOnStart(value: string | undefined): boolean {
  if (value === undefined || value.trim() === '') return false;
  const normalized = value.trim().toLowerCase();
  if (normalized === 'true') return true;
  if (normalized === 'false') return false;
  throw new ConfigError(`MIGRATE_ON_START must be "true" or "false" (got "${value}")`);
}

export function loadConfig(env: Env = process.env): Config {
  const missing = REQUIRED.filter((name) => !env[name]?.trim());
  if (missing.length > 0) {
    throw new ConfigError(`Missing required environment variable(s): ${missing.join(', ')}`);
  }

  let auth: AuthConfig;
  try {
    auth = loadAuthConfig(env, { serviceToken: 'required' });
  } catch (error) {
    if (error instanceof AuthConfigError) throw new ConfigError(error.message);
    throw error;
  }

  return {
    port: readPort(env.PORT),
    host: env.HOST?.trim() || '127.0.0.1',
    databaseUrl: env.DATABASE_URL!.trim(),
    coreApiUrl: readCoreApiUrl(env.CORE_API_URL!),
    coreTimeoutMs: readCoreTimeoutMs(env.CORE_TIMEOUT_MS),
    auth: {
      jwtSecret: auth.jwtSecret,
      serviceToken: auth.serviceToken!,
    },
    migrateOnStart: readMigrateOnStart(env.MIGRATE_ON_START),
  };
}
