import { spawnSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = await mkdtemp(path.join(tmpdir(), 'lg-unit-'));
const bundles = [
  { entry: 'flow.test.ts', out: 'flow.test.mjs' },
  { entry: 'engine.test.ts', out: 'engine.test.mjs' },
  { entry: 'store.test.ts', out: 'store.test.mjs' },
  { entry: 'music.test.ts', out: 'music.test.mjs' },
];

try {
  for (const bundle of bundles) {
    await build({
      entryPoints: [path.join(root, 'tests', bundle.entry)],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: path.join(outDir, bundle.out),
      logLevel: 'silent',
    });
  }
  const result = spawnSync(
    process.execPath,
    ['--test', path.join(root, 'tests', 'updates.test.mjs'), ...bundles.map((bundle) => path.join(outDir, bundle.out))],
    { stdio: 'inherit', cwd: root },
  );
  process.exitCode = result.status ?? 1;
} finally {
  await rm(outDir, { recursive: true, force: true });
}
