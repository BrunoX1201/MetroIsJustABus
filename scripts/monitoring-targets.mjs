import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ports = Object.freeze({
  'core-api': 3001,
  'validation-service': 3002,
  'notification-service': 3003,
});

/** Prometheus file_sd retains stopped containers as targets instead of hiding failures. */
export function buildMonitoringTargets(activeColor) {
  if (activeColor !== 'blue' && activeColor !== 'green') {
    throw new Error('Invalid production color; expected blue or green.');
  }
  return ['blue', 'green'].flatMap((color) =>
    Object.entries(ports).map(([service, port]) => ({
      targets: [`metro-${color}-${service}:${port}`],
      labels: { service, color, active: String(color === activeColor) },
    })));
}

/** A single rename prevents Prometheus from reading an incomplete discovery file. */
export async function publishMonitoringTargets(activeColor, output) {
  const groups = buildMonitoringTargets(activeColor);
  const targetFile = resolve(output);
  const temporary = `${targetFile}.${process.pid}.tmp`;
  await mkdir(dirname(targetFile), { recursive: true });
  try {
    await writeFile(temporary, JSON.stringify(groups, null, 2) + '\n', { mode: 0o644 });
    await rename(temporary, targetFile);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , color, file] = process.argv;
  if (!file) {
    console.error('Usage: node scripts/monitoring-targets.mjs <blue|green> <output-file>');
    process.exitCode = 2;
  } else {
    publishMonitoringTargets(color, file).catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
  }
}
