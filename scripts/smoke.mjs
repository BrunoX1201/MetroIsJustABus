const frontendBindAddress = process.env.FRONTEND_BIND_ADDRESS;
const frontendHost = frontendBindAddress && frontendBindAddress !== '0.0.0.0'
  ? frontendBindAddress
  : '127.0.0.1';
const frontendBaseUrl = (process.env.SMOKE_BASE_URL || `http://${frontendHost}:8080`).replace(/\/$/, '');

const directEndpoints = [
  ['http://127.0.0.1:3001/health', 'core-api'],
  ['http://127.0.0.1:3002/health', 'validation-service'],
  ['http://127.0.0.1:3003/health', 'notification-service'],
];
const proxyEndpoints = [
  [`${frontendBaseUrl}/health`, 'frontend'],
  [`${frontendBaseUrl}/api/health`, 'core-api'],
  [`${frontendBaseUrl}/api/notifications/health`, 'notification-service'],
];
const endpoints = process.env.SMOKE_BASE_URL ? proxyEndpoints : [...directEndpoints, ...proxyEndpoints];

for (const [url, service] of endpoints) {
  const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error(`${url} returned HTTP ${response.status}`);

  const body = await response.json();
  if (body.status !== 'ok' || body.service !== service) {
    throw new Error(`${url} returned an unexpected response: ${JSON.stringify(body)}`);
  }

  console.log(`${service}: ${url} OK`);
}

if (process.env.SMOKE_CHECK_MONITORING !== 'off') {
  for (const path of ['/api/metrics', '/api/ready/', '/api/notifications/METRICS', '/api/notifications/ready/', '/api/validation/metrics']) {
    const url = `${frontendBaseUrl}${path}`;
    const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (response.status !== 404) throw new Error(`${url} exposed monitoring with HTTP ${response.status}`);
    console.log(`monitoring blocked: ${url}`);
  }
}

const frontend = await fetch(`${frontendBaseUrl}/`, {
  signal: AbortSignal.timeout(5000),
});
if (!frontend.ok || !(await frontend.text()).includes('MetroIsJustABus')) {
  throw new Error('The frontend page is unavailable');
}
console.log('frontend page OK');
