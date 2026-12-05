import express from 'express';

export const app = express();

app.disable('x-powered-by');
app.use(express.json({ limit: '16kb' }));
app.post('/v1/validation-attempts', async (request, response) => {
  const origin = process.env.CORE_API_URL;
  if (!origin) { response.status(503).json({ title: 'Core não configurado' }); return; }
  const timeout = Number(process.env.CORE_REQUEST_TIMEOUT_MS ?? 3000);
  try {
    const upstream = await fetch(`${origin}/v1/validation-attempts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: request.header('Authorization') ?? '',
        'Idempotency-Key': request.header('Idempotency-Key') ?? '',
        'X-Request-Id': request.header('X-Request-Id') ?? crypto.randomUUID()
      },
      body: JSON.stringify(request.body),
      signal: AbortSignal.timeout(timeout)
    });
    response.status(upstream.status);
    for (const header of ['content-type', 'idempotency-replayed', 'retry-after']) {
      const value = upstream.headers.get(header);
      if (value) response.set(header, value);
    }
    response.send(await upstream.text());
  } catch {
    response.set('Retry-After', '5').status(503).type('application/problem+json').json({ title: 'Core temporariamente indisponível; repete com a mesma chave', status: 503 });
  }
});
app.get('/health', (_request, response) => {
  response.json({ status: 'ok', service: 'validation-service' });
});

