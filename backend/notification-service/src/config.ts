/**
 * notification-service configuration, read once at startup (TASK-NOT-03; design §9).
 * DATABASE_URL, the broker URL and AUTH_JWT_SECRET are required: the service does not start without them.
 * The broker URL is RABBITMQ_URL (the name the production compose already uses, deploy/prod) or
 * AMQP_URL (the name in design §9).
 */
import { AuthConfigError, loadAuthConfig, type AuthConfig } from '@metro/shared/auth';

export interface Config {
  port: number;
  host: string;
  databaseUrl: string;
  amqpUrl: string;
  /** From `loadAuthConfig` (accounts-access DD-04); no service token in this service. */
  auth: AuthConfig;
  /** WORKERS=on|off (ADR-0014): starts the disruption-events consumer with the HTTP server. Default on. */
  workers: boolean;
}

export class ConfigError extends Error {
  override name = 'ConfigError';
}

type Env = Record<string, string | undefined>;

const REQUIRED = ['DATABASE_URL', 'AUTH_JWT_SECRET'] as const;

function readPort(value: string | undefined): number {
  if (value === undefined || value.trim() === '') return 3003;
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new ConfigError(`PORT must be a TCP port between 1 and 65535 (got "${value}")`);
  }
  return port;
}

function readWorkers(value: string | undefined): boolean {
  if (value === undefined || value.trim() === '') return true;
  const normalized = value.trim().toLowerCase();
  if (normalized === 'on') return true;
  if (normalized === 'off') return false;
  throw new ConfigError(`WORKERS must be "on" or "off" (got "${value}")`);
}

export function loadConfig(env: Env = process.env): Config {
  const missing: string[] = REQUIRED.filter((name) => !env[name]?.trim());
  const amqpUrl = env.RABBITMQ_URL?.trim() || env.AMQP_URL?.trim();
  if (!amqpUrl) missing.splice(1, 0, 'RABBITMQ_URL (or AMQP_URL)');
  if (missing.length > 0) {
    throw new ConfigError(`Missing required environment variable(s): ${missing.join(', ')}`);
  }

  let auth: AuthConfig;
  try {
    auth = loadAuthConfig(env, { serviceToken: 'none' });
  } catch (error) {
    if (error instanceof AuthConfigError) throw new ConfigError(error.message);
    throw error;
  }

  return {
    port: readPort(env.PORT),
    host: env.HOST?.trim() || '127.0.0.1',
    databaseUrl: env.DATABASE_URL!.trim(),
    amqpUrl: amqpUrl!,
    auth,
    workers: readWorkers(env.WORKERS),
  };
}
