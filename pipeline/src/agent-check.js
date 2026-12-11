// Checks one LLM result file against its request file (spec/v3-plan.md §1.8).
// Usage: node src/agent-check.js <pipeline/agent-data/results/<kind>-<NNN>.json> [more files…]
//   a bare file name (word-001.json) is looked up in agent-data/results/
// Prints concrete errors; exit code 1 when any file has errors.
import { existsSync, readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { checkResult, REQUESTS_DIR, RESULTS_DIR } from './lib/agent.js';

const files = process.argv.slice(2);
if (!files.length) {
  console.error('usage: node src/agent-check.js <result file> [...]');
  process.exit(2);
}
let bad = 0;
for (const f of files) {
  const path = existsSync(f) ? resolve(f) : join(RESULTS_DIR, basename(f));
  const name = basename(path);
  if (!existsSync(path)) { console.log(`${name}: file not found`); bad++; continue; }
  let res;
  try { res = JSON.parse(readFileSync(path, 'utf8').replace(/^﻿/, '')); } catch (e) { console.log(`${name}: not valid JSON (${e.message})`); bad++; continue; }
  const reqPath = join(REQUESTS_DIR, name);
  let req = null;
  if (existsSync(reqPath)) req = JSON.parse(readFileSync(reqPath, 'utf8'));
  else console.log(`${name}: warning: no request file ${reqPath}, only the format is checked`);
  const errs = checkResult(res, req);
  if (req && !errs.length && req.kind !== res.kind) errs.push('kind differs from the request');
  if (errs.length) {
    bad++;
    console.log(`${name}: ${errs.length} error(s)`);
    for (const e of errs.slice(0, 40)) console.log('  - ' + e);
    if (errs.length > 40) console.log(`  … and ${errs.length - 40} more`);
  } else console.log(`${name}: ok (${res.items.length} items, ${res.items.filter((i) => i.ru === null).length} null)`);
}
process.exit(bad ? 1 : 0);
