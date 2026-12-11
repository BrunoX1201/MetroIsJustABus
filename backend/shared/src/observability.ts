import { randomBytes } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import type { Request, RequestHandler, Response } from 'express';

const TRACE_ID = /^(?!0{32}$)[0-9a-f]{32}$/;
const traceStorage = new AsyncLocalStorage<{ traceId: string }>();

export type ServiceName = 'core-api' | 'validation-service' | 'notification-service';
type Level = 'info' | 'warn' | 'error';
type Fields = { traceId?: string | null; method?: string; statusCode?: number; code?: string };

/** Fixed-field JSON logs keep request URLs, headers, bodies and secrets out of stdout. */
export function createLogger(service: ServiceName) {
  const write = (level: Level, msg: string, fields: Fields = {}): void => {
    console.log(JSON.stringify({
      timestamp: new Date().toISOString(),
      level,
      service,
      traceId: fields.traceId === undefined ? (traceStorage.getStore()?.traceId ?? null) : fields.traceId,
      msg,
      ...(fields.method === undefined ? {} : { method: fields.method }),
      ...(fields.statusCode === undefined ? {} : { statusCode: fields.statusCode }),
      ...(fields.code === undefined ? {} : { code: fields.code }),
    }));
  };
  return {
    info: (msg: string, fields?: Fields) => write('info', msg, fields),
    warn: (msg: string, fields?: Fields) => write('warn', msg, fields),
    error: (msg: string, fields?: Fields) => write('error', msg, fields),
  };
}

/** The current operation's effective ID for later HTTP calls and outbox producers. */
export function currentTraceId(): string | undefined {
  return traceStorage.getStore()?.traceId;
}

/** Installs a fresh, untrusted-boundary ID before routing, including errors and /health. */
export function requestTrace(service: ServiceName): RequestHandler {
  const logger = createLogger(service);
  return (request, response, next) => {
    const context = { traceId: randomBytes(16).toString('hex') };
    response.locals.traceId = context.traceId;
    response.set('X-Trace-Id', context.traceId);
    response.once('finish', () => {
      logger.info('HTTP request completed', {
        traceId: context.traceId,
        method: request.method,
        statusCode: response.statusCode,
      });
    });
    traceStorage.run(context, next);
  };
}

/** Called only by requireServiceToken() after the token has been verified. */
export function adoptServiceTrace(request: Request, response: Response): void {
  const supplied = request.get('X-Trace-Id');
  if (!supplied || !TRACE_ID.test(supplied)) return;
  const context = traceStorage.getStore();
  if (!context) return;
  context.traceId = supplied;
  response.locals.traceId = supplied;
  response.set('X-Trace-Id', supplied);
}
