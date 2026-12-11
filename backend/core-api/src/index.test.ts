import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const entry = fileURLToPath(new URL('./index.ts', import.meta.url));

test('should exit with a clear message when DATABASE_URL is missing', async () => {
  const env: NodeJS.ProcessEnv = { ...process.env, PORT: '0' };
  delete env.DATABASE_URL;

  const child = spawn(process.execPath, ['--import', 'tsx', '--conditions=development', entry], { env });
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', (chunk: string) => (stderr += chunk));

  // Bounded wait for the exit condition (no fixed sleep): a server that starts instead is killed.
  const exitCode = await new Promise<number | null>((resolve) => {
    const timer = setTimeout(() => child.kill(), 10_000);
    child.once('close', (code) => {
      clearTimeout(timer);
      resolve(code);
    });
  });

  assert.equal(exitCode, 1, 'core-api must exit with code 1 instead of starting');
  assert.match(stderr, /DATABASE_URL/);
  assert.doesNotMatch(stderr, /\n\s+at /, 'the message must not be a stack trace');
});

// AC-19 (TASK-ACC-05): the core-api refuses to start with an invalid auth configuration.
const SECRET = 'a'.repeat(32);
const SERVICE = 'b'.repeat(32);
const authCases: { name: string; env: Record<string, string | undefined>; variable: string; value?: string }[] = [
  { name: 'AUTH_JWT_SECRET is missing', env: { AUTH_JWT_SECRET: undefined, SERVICE_TOKEN: SERVICE }, variable: 'AUTH_JWT_SECRET' },
  { name: 'AUTH_JWT_SECRET has 31 bytes', env: { AUTH_JWT_SECRET: 'c'.repeat(31), SERVICE_TOKEN: SERVICE }, variable: 'AUTH_JWT_SECRET', value: 'c'.repeat(31) },
  { name: 'SERVICE_TOKEN is missing', env: { AUTH_JWT_SECRET: SECRET, SERVICE_TOKEN: undefined }, variable: 'SERVICE_TOKEN' },
  { name: 'SERVICE_TOKEN equals AUTH_JWT_SECRET', env: { AUTH_JWT_SECRET: SECRET, SERVICE_TOKEN: SECRET }, variable: 'SERVICE_TOKEN', value: SECRET },
];

for (const authCase of authCases) {
  test(`should exit without listening, naming the variable and not its value, when ${authCase.name} (AC-19)`, async () => {
    const env: NodeJS.ProcessEnv = { ...process.env, PORT: '39501', HOST: '127.0.0.1', DATABASE_URL: 'postgres://u:p@127.0.0.1:1/db', ...authCase.env };
    for (const [key, value] of Object.entries(authCase.env)) if (value === undefined) delete env[key];

    const child = spawn(process.execPath, ['--import', 'tsx', '--conditions=development', entry], { env });
    let output = '';
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => (output += chunk));
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => (output += chunk));

    const exitCode = await new Promise<number | null>((resolve) => {
      const timer = setTimeout(() => child.kill(), 10_000);
      child.once('close', (code) => {
        clearTimeout(timer);
        resolve(code);
      });
    });

    assert.ok(exitCode !== null && exitCode !== 0, `core-api must exit with a non-zero code (got ${exitCode})`);
    assert.doesNotMatch(output, /listening/);
    assert.match(output, new RegExp(authCase.variable));
    if (authCase.value) assert.ok(!output.includes(authCase.value), 'the message must not contain the value');
  });
}

// AC-11 (occupancy-usage REQ-OCC-02, R-04): an invalid DEFAULT_TRIP_CAPACITY stops the start-up before the port opens.
test('should exit with code 1 without listening or a stack trace when DEFAULT_TRIP_CAPACITY=0 (AC-11)', async () => {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PORT: '39503',
    HOST: '127.0.0.1',
    DATABASE_URL: 'postgres://u:p@127.0.0.1:1/db',
    AUTH_JWT_SECRET: SECRET,
    SERVICE_TOKEN: SERVICE,
    WORKERS: 'off',
    DEFAULT_TRIP_CAPACITY: '0',
  };
  const child = spawn(process.execPath, ['--import', 'tsx', '--conditions=development', entry], { env });
  let output = '';
  let stderr = '';
  child.stdout.setEncoding('utf8').on('data', (chunk: string) => (output += chunk));
  child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
    stderr += chunk;
    output += chunk;
  });

  const exitCode = await new Promise<number | null>((resolve) => {
    const timer = setTimeout(() => child.kill(), 10_000);
    child.once('close', (code) => {
      clearTimeout(timer);
      resolve(code);
    });
  });

  assert.equal(exitCode, 1, `core-api must exit with code 1 instead of starting: ${output}`);
  assert.doesNotMatch(output, /listening/);
  assert.doesNotMatch(stderr, /\n\s+at /, 'the message must not be a stack trace');
});

// AC-39 (REQ-DIS-17, DD-15; ADR-0014): with WORKERS=on, SIGTERM stops the relay and ends the process in under 30 s.
test('should exit with code 0 within 30 s on SIGTERM while the relay waits to reconnect (AC-39)', async () => {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PORT: '39502',
    HOST: '127.0.0.1',
    DATABASE_URL: 'postgres://u:p@127.0.0.1:1/db',
    AUTH_JWT_SECRET: SECRET,
    SERVICE_TOKEN: SERVICE,
    WORKERS: 'on',
    RABBITMQ_URL: 'amqp://u:p@127.0.0.1:1',
  };
  const child = spawn(process.execPath, ['--import', 'tsx', '--conditions=development', entry], { env });
  let output = '';
  child.stderr.setEncoding('utf8').on('data', (chunk: string) => (output += chunk));
  const listening = new Promise<void>((resolve) =>
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      output += chunk;
      if (output.includes('listening')) resolve();
    }),
  );
  const closed = new Promise<number | null>((resolve) => child.once('close', resolve));
  const kill = setTimeout(() => child.kill('SIGKILL'), 40_000);

  await Promise.race([listening, closed]);
  assert.equal(child.exitCode, null, `core-api did not start: ${output}`);
  const signalled = Date.now();
  child.kill('SIGTERM');
  const exitCode = await closed;
  clearTimeout(kill);

  assert.equal(exitCode, 0, output);
  assert.ok(Date.now() - signalled < 30_000, `took ${Date.now() - signalled} ms`);
  assert.doesNotMatch(output, /\n\s+at /, 'no stack trace');
});
