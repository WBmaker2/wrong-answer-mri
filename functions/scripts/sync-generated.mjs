import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(scriptDir, '../..');
const generated = path.join(root, 'functions', 'src', 'generated');

function keep(source) {
  if (source.endsWith('vitePlugin.ts')) return false;
  if (source.endsWith('.test.ts') || source.endsWith('.test.js')) return false;
  if (source.endsWith('.DS_Store')) return false;
  return true;
}

async function main() {
  await fs.rm(generated, { recursive: true, force: true });
  await fs.mkdir(generated, { recursive: true });
  await fs.cp(path.join(root, 'server'), path.join(generated, 'server'), {
    recursive: true,
    filter: keep,
  });
  await fs.cp(path.join(root, 'shared'), path.join(generated, 'shared'), {
    recursive: true,
    filter: keep,
  });
  console.log(`[sync-generated] copied server + shared into ${path.relative(root, generated)}`);
}

main().catch((error) => {
  console.error('[sync-generated] failed', error);
  process.exitCode = 1;
});
