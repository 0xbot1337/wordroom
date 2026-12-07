// Runs npm with a cross-process lock so parallel workers never run npm at the same time.
// Usage: node tools/npm-locked.mjs install some-pkg -w web
import { mkdirSync, rmSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const lock = join(root, '.npm-lock');
const npm = process.platform === 'win32' ? 'C:/Users/PC/tools/node/npm.cmd' : 'npm';
const deadline = Date.now() + 20 * 60_000;
for (;;) {
  try { mkdirSync(lock); break; } catch {
    try { if (Date.now() - statSync(lock).mtimeMs > 15 * 60_000) rmSync(lock, { recursive: true, force: true }); } catch {}
    if (Date.now() > deadline) { console.error('npm lock timeout'); process.exit(1); }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2000);
  }
}
let code = 1;
try {
  const env = { ...process.env, PATH: `C:/Users/PC/tools/node;${process.env.PATH ?? process.env.Path ?? ''}` };
  code = spawnSync(npm, process.argv.slice(2), { cwd: root, stdio: 'inherit', shell: true, env }).status ?? 1;
} finally { rmSync(lock, { recursive: true, force: true }); }
process.exit(code);
