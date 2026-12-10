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
