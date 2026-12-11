import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const entry = fileURLToPath(new URL('./index.ts', import.meta.url));
const migrateCli = fileURLToPath(new URL('./migrate-cli.ts', import.meta.url));

const SECRET = 'a'.repeat(32);
const SERVICE = 'b'.repeat(32);

function runScript(scriptPath: string, env: NodeJS.ProcessEnv): Promise<{ code: number | null; output: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--import', 'tsx', '--conditions=development', scriptPath], { env });
    let output = '';
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => (output += chunk));
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => (output += chunk));

    const timer = setTimeout(() => child.kill(), 10_000);
    child.once('close', (code) => {
      clearTimeout(timer);
      resolve({ code, output });
    });
  });
}

const invalidCases: {
  name: string;
  env: Record<string, string | undefined>;
  variable: string;
  value?: string;
}[] = [
  { name: 'DATABASE_URL is missing', env: { DATABASE_URL: undefined }, variable: 'DATABASE_URL' },
  { name: 'CORE_API_URL is missing', env: { CORE_API_URL: undefined }, variable: 'CORE_API_URL' },
  { name: 'AUTH_JWT_SECRET is missing', env: { AUTH_JWT_SECRET: undefined }, variable: 'AUTH_JWT_SECRET' },
  { name: 'AUTH_JWT_SECRET has 31 bytes', env: { AUTH_JWT_SECRET: 'c'.repeat(31) }, variable: 'AUTH_JWT_SECRET', value: 'c'.repeat(31) },
  { name: 'SERVICE_TOKEN is missing', env: { SERVICE_TOKEN: undefined }, variable: 'SERVICE_TOKEN' },
  { name: 'SERVICE_TOKEN equals AUTH_JWT_SECRET', env: { SERVICE_TOKEN: SECRET }, variable: 'SERVICE_TOKEN', value: SECRET },
];

for (const testCase of invalidCases) {
  test(`should exit without listening, naming the variable and not its value, when ${testCase.name}`, async () => {
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      PORT: '39503',
      HOST: '127.0.0.1',
      DATABASE_URL: 'postgres://u:p@127.0.0.1:1/metro_validation',
      CORE_API_URL: 'http://127.0.0.1:3001',
      AUTH_JWT_SECRET: SECRET,
      SERVICE_TOKEN: SERVICE,
      MIGRATE_ON_START: 'false',
      ...testCase.env,
    };
    for (const [key, value] of Object.entries(testCase.env)) {
      if (value === undefined) delete env[key];
    }

    const { code, output } = await runScript(entry, env);

    assert.equal(code, 1, `validation-service must exit with code 1 (got ${code}): ${output}`);
    assert.doesNotMatch(output, /listening/);
    assert.match(output, new RegExp(testCase.variable));
    assert.doesNotMatch(output, /\n\s+at /, 'startup error must not print a stack trace');
    if (testCase.value) {
      assert.ok(!output.includes(testCase.value), 'startup error must never print secret values');
    }
  });
}

test('should exit with a clear message when migrate-cli runs without DATABASE_URL', async () => {
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env.DATABASE_URL;

  const { code, output } = await runScript(migrateCli, env);

  assert.equal(code, 1, `migrate-cli must exit with code 1 (got ${code}): ${output}`);
  assert.match(output, /DATABASE_URL/);
  assert.doesNotMatch(output, /\n\s+at /, 'migrate-cli error must not print a stack trace');
});
