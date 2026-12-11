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
  /** Standard capacity of every trip, DEFAULT_TRIP_CAPACITY (occupancy-usage FD-01, DD-04). */
  defaultTripCapacity: number;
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

// Up to 2147483647 (PostgreSQL integer) so that 85 * capacity stays an exact integer (FD-01).
function readTripCapacity(value: string | undefined): number {
  if (value === undefined || value.trim() === '') return 50;
  const capacity = /^\d+$/.test(value) ? Number(value) : NaN;
  if (!(capacity >= 1 && capacity <= 2147483647)) {
    throw new ConfigError(`DEFAULT_TRIP_CAPACITY must be a decimal integer between 1 and 2147483647 (got "${value}")`);
  }
  return capacity;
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
    defaultTripCapacity: readTripCapacity(env.DEFAULT_TRIP_CAPACITY),
  };
}

/**
 * Background workers of the core-api: the outbox relay (disruptions DD-07, design §9). ADR-0014:
 * WORKERS=on|off, on by default (development, smoke); production HTTP containers set it off.
 * With workers on, RABBITMQ_URL (or AMQP_URL, the name in disruptions design §9) is required.
 */
export type WorkersConfig = { enabled: false } | { enabled: true; amqpUrl: string; outboxPollMs: number };

export function loadWorkersConfig(env: Env = process.env): WorkersConfig {
  const workers = env.WORKERS?.trim().toLowerCase() || 'on';
  if (workers === 'off') return { enabled: false };
  if (workers !== 'on') throw new ConfigError(`WORKERS must be "on" or "off" (got "${env.WORKERS}")`);

  const amqpUrl = env.RABBITMQ_URL?.trim() || env.AMQP_URL?.trim();
  if (!amqpUrl) throw new ConfigError('Missing required environment variable(s): RABBITMQ_URL (or AMQP_URL), or set WORKERS=off');
  const poll = env.OUTBOX_POLL_MS?.trim();
  const outboxPollMs = poll ? Number(poll) : 1_000;
  if (!Number.isInteger(outboxPollMs) || outboxPollMs < 10) {
    throw new ConfigError(`OUTBOX_POLL_MS must be an integer of at least 10 milliseconds (got "${poll}")`);
  }
  return { enabled: true, amqpUrl, outboxPollMs };
}
