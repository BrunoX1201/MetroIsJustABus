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
if (process.env.SMOKE_CHECK_VALIDATION !== 'off') {
  proxyEndpoints.push([`${frontendBaseUrl}/api/validation/health`, 'validation-service']);
}
const endpoints = process.env.SMOKE_BASE_URL ? proxyEndpoints : [...directEndpoints, ...proxyEndpoints];

// OBS-08/AC-06: actual backend readiness is different from liveness.
// Check direct container-network ports only in the ephemeral/local full-stack smoke.
if (!process.env.SMOKE_BASE_URL) {
  for (const [healthUrl, service] of directEndpoints) {
    const readyUrl = healthUrl.replace(/\\/health$/, '/ready');
    const response = await fetch(readyUrl, { signal: AbortSignal.timeout(5000) });
    if (response.status !== 200) throw new Error(`${service} readiness returned HTTP ${response.status}`);
    const data = await response.json();
    if (data.status !== 'ready' || data.service !== service) {
      throw new Error(`${service} readiness reported ${JSON.stringify(data)}`);
    }
    const trace = response.headers.get('x-trace-id') ?? '';
    if (!/^(?!0{32}$)[0-9a-f]{32}$/.test(trace)) {
      throw new Error(`${service} readiness did not return a valid trace ID`);
    }
    console.log(`${service}: ${readyUrl} ready, trace observed`);
  }
}

for (const [url, service] of endpoints) {
  const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error(`${url} returned HTTP ${response.status}`);

  const body = await response.json();
  if (body.status !== 'ok' || body.service !== service) {
    throw new Error(`${url} returned an unexpected response: ${JSON.stringify(body)}`);
  }

  console.log(`${service}: ${url} OK`);
}

// The previous deployment image may not block these paths. During rollback,
// SMOKE_CHECK_VALIDATION=off skips only the new proxy/internal-route assertions.
if (process.env.SMOKE_CHECK_VALIDATION !== 'off') {
  for (const path of ['/api/v1/internal', '/api/v1/internal/', '/api/v1/internal/validations', '/api/v1/INTERNAL/validations', '/api/v1/internal/validations?test=1']) {
    const url = `${frontendBaseUrl}${path}`;
    const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (response.status !== 404) throw new Error(`${url} exposed a private Core route with HTTP ${response.status}`);
    console.log(`internal route blocked: ${url}`);
  }
}

if (process.env.SMOKE_CHECK_MONITORING !== 'off') {
  for (const path of ['/api/metrics', '/api/ready/', '/api/notifications/METRICS', '/api/notifications/ready/', '/api/validation/metrics', '/api/validation/metrics?query=1', '/api/validation/METRICS/', '/api/validation/ready/', '/api/validation/READY?test=1', '/api/worker-health', '/api/notifications/WORKER-HEALTH/']) {
    const url = `${frontendBaseUrl}${path}`;
    const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (response.status !== 404) throw new Error(`${url} exposed monitoring with HTTP ${response.status}`);
    console.log(`monitoring blocked: ${url}`);
  }
}
// Reads the database: fails when the core-api migrations did not run (TASK-TP-13).
const ticketTypesUrl = `${frontendBaseUrl}/api/v1/ticket-types`;
const ticketTypes = await fetch(ticketTypesUrl, { signal: AbortSignal.timeout(5000) });
if (ticketTypes.status !== 200) throw new Error(`${ticketTypesUrl} returned HTTP ${ticketTypes.status}`);
console.log(`core-api: ${ticketTypesUrl} OK`);

// Disruptions: the public list reads the disruptions tables; registering needs a staff token.
const disruptionsUrl = `${frontendBaseUrl}/api/v1/disruptions`;
const disruptions = await fetch(disruptionsUrl, { signal: AbortSignal.timeout(5000) });
if (disruptions.status !== 200 || !Array.isArray((await disruptions.json()).items)) throw new Error(`${disruptionsUrl} returned HTTP ${disruptions.status}`);
const anonymousRegister = await fetch(disruptionsUrl, { method: 'POST', signal: AbortSignal.timeout(5000) });
if (anonymousRegister.status !== 401) throw new Error(`POST ${disruptionsUrl} without a token returned HTTP ${anonymousRegister.status}, expected 401`);
console.log(`core-api: ${disruptionsUrl} OK`);

const frontend = await fetch(`${frontendBaseUrl}/`, {
  signal: AbortSignal.timeout(5000),
});
if (!frontend.ok || !(await frontend.text()).includes('MetroIsJustABus')) {
  throw new Error('The frontend page is unavailable');
}
console.log('frontend page OK');
