import express from 'express';
import { createRouter, publicRoute } from '@metro/shared/auth';
import { requestTrace } from '@metro/shared/observability';

export const app = express();

app.disable('x-powered-by');
app.use(requestTrace('validation-service'));
const router = createRouter();
router.get('/health', publicRoute(), (_request, response) => {
  response.json({ status: 'ok', service: 'validation-service' });
});
app.use(router);
