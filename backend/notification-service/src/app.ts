import express from 'express';
import { createRouter, publicRoute } from '@metro/shared/auth';

export const app = express();

app.disable('x-powered-by');
const router = createRouter();
router.get('/health', publicRoute(), (_request, response) => {
  response.json({ status: 'ok', service: 'notification-service' });
});
app.use(router);
