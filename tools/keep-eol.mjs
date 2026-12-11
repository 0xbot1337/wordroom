// Restores the line endings a file has in HEAD (some files are CRLF, some LF; shell edits can flip them).
// Usage: node tools/keep-eol.mjs [files...]   (no args: every modified tracked file)
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const files = process.argv.slice(2).length ? process.argv.slice(2)
  : execFileSync('git', ['diff', '--name-only'], { encoding: 'utf8' }).split('\n').filter(Boolean);
for (const f of files) {
  if (!existsSync(f)) continue;
  let head;
  try { head = execFileSync('git', ['show', `HEAD:${f}`], { encoding: 'utf8', maxBuffer: 1 << 28 }); } catch { continue; }
  const crlf = head.includes('\r\n');
  const cur = readFileSync(f, 'utf8');
  const lf = cur.replace(/\r\n/g, '\n');
  const next = crlf ? lf.replace(/\n/g, '\r\n') : lf;
  if (next !== cur) { writeFileSync(f, next); console.log('eol fixed:', f, crlf ? 'CRLF' : 'LF'); }
}
