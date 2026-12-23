import { spawnSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = await mkdtemp(path.join(tmpdir(), 'lg-unit-'));
const bundled = path.join(outDir, 'flow.test.mjs');

try {
  await build({
    entryPoints: [path.join(root, 'tests', 'flow.test.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: bundled,
    logLevel: 'silent',
  });
  const result = spawnSync(
    process.execPath,
    ['--test', path.join(root, 'tests', 'updates.test.mjs'), bundled],
    { stdio: 'inherit', cwd: root },
  );
  process.exitCode = result.status ?? 1;
} finally {
  await rm(outDir, { recursive: true, force: true });
}