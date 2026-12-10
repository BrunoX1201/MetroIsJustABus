import express from 'express';
import { createRouter, publicRoute } from '@metro/shared/auth';
import { requestTrace } from '@metro/shared/observability';
import { createHttpMetrics } from '@metro/shared/metrics';

export const app = express();

app.disable('x-powered-by');
app.use(requestTrace('notification-service'));
const metrics = createHttpMetrics('notification-service');
app.use(metrics.middleware);
const router = createRouter();
router.get('/health', publicRoute(), (_request, response) => {
  response.json({ status: 'ok', service: 'notification-service' });
});
router.get('/metrics', publicRoute(), metrics.handler);
router.get('/ready', publicRoute(), (_request, response) => {
  response.json({ status: 'ready', service: 'notification-service' });
});
app.use(router);
