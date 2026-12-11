import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { ensureDevelopmentSecrets } from './dev-secrets.mjs';

// Development only. Read explicit secrets from .env if present, otherwise generate
// unique ephemeral secrets in memory, shared by every child of this dev session.
// Never persist or print their values; production remains strict about secrets.
if (existsSync('.env')) process.loadEnvFile('.env');
const generatedSecrets = ensureDevelopmentSecrets(process.env);
if (generatedSecrets.length > 0) {
  console.log(`Generated ephemeral development secrets for: ${generatedSecrets.join(', ')} (not saved)`);
}

const workspaces = [
  'frontend',
  'backend/core-api',
  'backend/validation-service',
  'backend/notification-service',
];

// Local development only: the credentials come from backend/infra/postgres/init.sql (design §7).
const notificationsDatabaseUrl =
  process.env.NOTIFICATIONS_DATABASE_URL ??
  'postgres://metro_notifications:metro_notifications_dev@127.0.0.1:55432/metro_notifications';

const workspaceEnv = {
  'backend/core-api': {
    DATABASE_URL: process.env.DATABASE_URL ?? 'postgres://metro_core:metro_core_dev@127.0.0.1:55432/metro_core',
    RABBITMQ_URL: process.env.RABBITMQ_URL ?? 'amqp://metro:metro_dev@127.0.0.1:5672',
  },
  'backend/notification-service': {
    DATABASE_URL: notificationsDatabaseUrl,
    RABBITMQ_URL: process.env.RABBITMQ_URL ?? 'amqp://metro:metro_dev@127.0.0.1:5672',
  },
};

/** Runs `npm run <script> --workspace <workspace> [-- <args>]` once and resolves with its exit code. */
function runOnce(workspace, script, args = []) {
  return new Promise((resolve, reject) => {
    const child = spawn('npm', ['run', script, '--workspace', workspace, ...(args.length ? ['--', ...args] : [])], {
      env: { ...process.env, ...workspaceEnv[workspace] },
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
    child.once('error', reject);
    child.once('close', (code) => resolve(code ?? 1));
  });
}

const children = new Map();
let composeProcess;
let composeTask;
let composeStarted = false;
let shutdownTask;

function runCompose(args) {
  const child = spawn('docker', ['compose', ...args], { stdio: 'inherit' });
  composeProcess = child;

  const task = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', (code) => resolve(code ?? 1));
  });

  composeTask = task;
  task.finally(() => {
    if (composeProcess === child) composeProcess = undefined;
  }).catch(() => {});
  return task;
}

function signalTree(child, signal) {
  if (!child.pid) return;

  if (process.platform === 'win32') {
    spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    return;
  }

  try {
    process.kill(-child.pid, signal);
  } catch (error) {
    if (error.code !== 'ESRCH') console.error(error);
  }
}

function waitForExit(child) {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise((resolve) => {
    child.once('close', resolve);
    setTimeout(resolve, 4000);
  });
}

function stop(exitCode = 0) {
  if (shutdownTask) return shutdownTask;
  process.exitCode = exitCode;

  shutdownTask = (async () => {
    console.log('\nA parar os serviços...');

    if (composeProcess) composeProcess.kill('SIGTERM');
    for (const child of children.values()) signalTree(child, 'SIGTERM');

    const forceTimer = setTimeout(() => {
      for (const child of children.values()) {
        if (child.exitCode === null && child.signalCode === null) {
          signalTree(child, 'SIGKILL');
        }
      }
    }, 3000);

    await Promise.all([...children.values()].map(waitForExit));
    clearTimeout(forceTimer);

    if (composeStarted) {
      try {
        await composeTask?.catch(() => {});
        const code = await runCompose(['down']);
        if (code !== 0 && process.exitCode === 0) process.exitCode = 1;
      } catch (error) {
        console.error('Não foi possível parar o Compose:', error);
        process.exitCode = 1;
      }
    }
  })();

  return shutdownTask;
}

process.on('SIGINT', () => void stop(130));
process.on('SIGTERM', () => void stop(143));

try {
  composeStarted = true;
  const code = await runCompose(['up', '-d', '--wait']);
  if (code !== 0) throw new Error(`Docker Compose terminou com código ${code}`);

  // Development only: production runs migrations as a separate deployment step (ADR-0010).
  // The core-api `migrate` script is the node-pg-migrate CLI (it also creates migrations), so it needs `up`.
  for (const [workspace, args] of [['backend/core-api', ['up']], ['backend/notification-service', []]]) {
    const migrated = await runOnce(workspace, 'migrate', args);
    if (migrated !== 0) throw new Error(`As migrações de ${workspace} terminaram com código ${migrated}`);
  }

  // Development only: installs the Metrobus network once (idempotent), so POST /v1/disruptions finds real targets.
  const seeded = await runOnce('backend/core-api', 'seed-network');
  if (seeded !== 0) throw new Error(`O seed da rede terminou com código ${seeded}`);

  if (!shutdownTask) {
    for (const workspace of workspaces) {
      const child = spawn('npm', ['run', 'dev', '--workspace', workspace], {
        env: { ...process.env, ...workspaceEnv[workspace] },
        stdio: 'inherit',
        shell: process.platform === 'win32',
        detached: process.platform !== 'win32',
      });
      children.set(workspace, child);

      child.on('error', (error) => {
        console.error(`${workspace}:`, error);
        void stop(1);
      });
      child.on('exit', (childCode, signal) => {
        if (!shutdownTask) {
          console.error(`${workspace} terminou (${signal ?? childCode}).`);
          void stop(childCode || 1);
        }
      });
    }
  }
} catch (error) {
  console.error(error);
  await stop(1);
}

