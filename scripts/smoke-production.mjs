import assert from 'node:assert/strict';

const { GITHUB_SHA, IMAGE_TAG } = process.env;
if (!GITHUB_SHA || IMAGE_TAG !== `sha-${GITHUB_SHA}`) throw new Error('Commit and image tag must match');
const host = process.env.PROD_FRONTEND_BIND_ADDRESS && process.env.PROD_FRONTEND_BIND_ADDRESS !== '0.0.0.0' ? process.env.PROD_FRONTEND_BIND_ADDRESS : '127.0.0.1';
const base = `http://${host}:8080`;
for (const [path, service] of [['/health', 'frontend'], ['/api/health', 'core-api'], ['/validate/health', 'validation-service'], ['/notify/health', 'notification-service']]) {
  const response = await fetch(base + path, { signal: AbortSignal.timeout(5000) });
  assert.equal(response.status, 200, `${path} failed`);
  assert.equal((await response.json()).service, service);
}
const version = await fetch(base + '/api/version', { signal: AbortSignal.timeout(5000) });
assert.equal(version.status, 200);
const installed = await version.json();
assert.equal(installed.imageTag, IMAGE_TAG);
assert.equal(installed.commit, GITHUB_SHA);
const network = await fetch(base + '/api/v1/bus-lines', { signal: AbortSignal.timeout(5000) });
assert.equal(network.status, 200);
assert.ok((await network.json()).lines.length > 0);
console.log(`Production smoke OK: ${GITHUB_SHA}`);
