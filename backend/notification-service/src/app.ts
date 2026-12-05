import express from 'express';
import { notificationRoutes } from './notifications.js';

export const app = express();

app.disable('x-powered-by');
app.use(express.json({ limit: '16kb' }));
notificationRoutes(app);
app.get('/health', (_request, response) => {
  response.json({ status: 'ok', service: 'notification-service' });
});

