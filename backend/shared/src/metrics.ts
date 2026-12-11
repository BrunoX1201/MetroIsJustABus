import type { RequestHandler } from 'express';
import { collectDefaultMetrics, Counter, Histogram, Registry } from 'prom-client';
import type { ServiceName } from './observability.js';

/** One registry per process, with route templates only as labels. */
export function createHttpMetrics(service: ServiceName): { middleware: RequestHandler; handler: RequestHandler } {
  const registry = new Registry();
  collectDefaultMetrics({ register: registry });
  const labelNames = ['service', 'method', 'route', 'status_code'] as const;
  const requests = new Counter({
    name: 'http_requests_total',
    help: 'Completed HTTP requests',
    labelNames,
    registers: [registry],
  });
  const duration = new Histogram({
    name: 'http_request_duration_seconds',
    help: 'Duration of completed HTTP requests in seconds',
    labelNames,
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
    registers: [registry],
  });
  const middleware: RequestHandler = (request, response, next) => {
    // Monitoring endpoints must not generate their own traffic series.
    if (/^\/(?:metrics|ready)\/?$/i.test(request.path)) return next();
    const start = process.hrtime.bigint();
    response.once('finish', () => {
      const route = request.route?.path;
      const labels = {
        service,
        method: request.method,
        route: typeof route === 'string' ? route : 'unmatched',
        status_code: String(response.statusCode),
      };
      requests.inc(labels);
      duration.observe(labels, Number(process.hrtime.bigint() - start) / 1e9);
    });
    next();
  };
  const handler: RequestHandler = (_request, response, next) => {
    registry.metrics().then((metrics) => {
      response.type(registry.contentType).send(metrics);
    }).catch(next);
  };
  return { middleware, handler };
}
