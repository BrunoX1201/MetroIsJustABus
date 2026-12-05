const frontendBindAddress = process.env.FRONTEND_BIND_ADDRESS;
const frontendHost = frontendBindAddress && frontendBindAddress !== '0.0.0.0'
  ? frontendBindAddress
  : '127.0.0.1';
const frontendBaseUrl = `http://${frontendHost}:8080`;

const endpoints = [
  ['http://127.0.0.1:3001/health', 'core-api'],
  ['http://127.0.0.1:3002/health', 'validation-service'],
  ['http://127.0.0.1:3003/health', 'notification-service'],
  [`${frontendBaseUrl}/health`, 'frontend'],
  [`${frontendBaseUrl}/api/health`, 'core-api'],
  [`${frontendBaseUrl}/notify/health`, 'notification-service'],
  [`${frontendBaseUrl}/validate/health`, 'validation-service'],
];

for (const [url, service] of endpoints) {
  const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error(`${url} returned HTTP ${response.status}`);

  const body = await response.json();
  if (body.status !== 'ok' || body.service !== service) {
    throw new Error(`${url} returned an unexpected response: ${JSON.stringify(body)}`);
  }

  console.log(`${service}: ${url} OK`);
}

const frontend = await fetch(`${frontendBaseUrl}/`, {
  signal: AbortSignal.timeout(5000),
});
if (!frontend.ok || !(await frontend.text()).includes('MetroIsJustABus')) {
  throw new Error('The frontend page is unavailable');
}
console.log('frontend page OK');

const network = await fetch(`${frontendBaseUrl}/api/v1/bus-lines`, { signal: AbortSignal.timeout(5000) });
if (!network.ok) throw new Error(`Network returned HTTP ${network.status}`);
const lines = (await network.json()).lines;
if (!Array.isArray(lines) || !lines.some((line) => line.number === '7' && line.stops[0]?.name === 'Solum')) {
  throw new Error('Public network data is missing or unordered');
}
const saturday = await fetch(`${frontendBaseUrl}/api/v1/trips?date=2026-12-05`, { signal: AbortSignal.timeout(5000) });
if (!saturday.ok || !(await saturday.json()).trips.some((trip) => trip.id === 'trip-sat-7')) {
  throw new Error('Saturday schedule is unavailable');
}
console.log('public network and Saturday schedule OK');

const catalogue = await fetch(`${frontendBaseUrl}/api/v1/ticket-types`, { signal: AbortSignal.timeout(5000) });
if (!catalogue.ok || !(await catalogue.json()).items.some((item) => item.code === 'single' && item.priceCents === 200)) {
  throw new Error('Public ticket catalogue is unavailable');
}
console.log('public ticket catalogue OK');
