// Second pass over the enrich answers a cheaper model marked "hard": packs those words into dense batches for a
// stronger model, checks one answer file, and merges checked answers back into agent-data/results/enrich-NNNN.json.
// Usage: node pipeline/src/enrich-recheck.js pack | check <NNN> | merge
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkResult } from './lib/agent.js';

const AGENT = join(dirname(fileURLToPath(import.meta.url)), '..', 'agent-data');
const REQ = join(AGENT, 'requests'), RES = join(AGENT, 'results'), RE = join(AGENT, 'recheck');
const BATCH = 20;
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const files = () => readdirSync(RES).filter((f) => /^enrich-\d{4}\.json$/.test(f)).sort();
const [cmd, arg] = process.argv.slice(2);
mkdirSync(RE, { recursive: true });

if (cmd === 'pack') {
  // Words already packed keep their file; new hard words get new numbers.
  const packed = new Set();
  let n = 0;
  for (const f of readdirSync(RE).filter((x) => /^req-\d+\.json$/.test(x))) {
    n = Math.max(n, +f.match(/\d+/)[0] + 1);
    for (const it of read(join(RE, f)).items) packed.add(it.key);
  }
  const items = [];
  let instructions = '';
  for (const f of files()) {
    const req = read(join(REQ, f));
    instructions = req.instructions;
    read(join(RES, f)).items.forEach((draft, i) => {
      if (draft.hard === true && !packed.has(draft.key)) items.push({ ...req.items[i], file: f, draft });
    });
  }
  const from = n;
  for (let i = 0; i < items.length; i += BATCH) {
    writeFileSync(join(RE, `req-${String(n++).padStart(3, '0')}.json`), JSON.stringify({ kind: 'enrich', instructions, items: items.slice(i, i + BATCH) }, null, 1));
  }
  console.log(`${items.length} hard words in files ${from}..${n - 1}`);
} else if (cmd === 'check') {
  const errs = checkResult(read(join(RE, `res-${arg}.json`)), read(join(RE, `req-${arg}.json`)));
  for (const it of read(join(RE, `res-${arg}.json`)).items) if (it.hard === true) errs.push(`${it.key}: hard must be false after the re-check`);
  console.log(errs.length ? errs.slice(0, 40).join('\n') : `res-${arg}: ok`);
  process.exitCode = errs.length ? 1 : 0;
} else if (cmd === 'merge') {
  const fixed = new Map();
  const bad = [];
  for (const f of readdirSync(RE).filter((x) => /^res-\d+\.json$/.test(x)).sort()) {
    let res, req;
    try { res = read(join(RE, f)); req = read(join(RE, f.replace('res', 'req'))); } catch (e) { bad.push(`${f}: ${e.message}`); continue; }
    const errs = checkResult(res, req);
    if (errs.length) { bad.push(`${f}: ${errs[0]} (${errs.length})`); continue; }
    res.items.forEach((it, i) => fixed.set(it.key, { file: req.items[i].file, it }));
  }
  let n = 0;
  for (const f of files()) {
    const cur = read(join(RES, f));
    let touched = false;
    cur.items = cur.items.map((x) => {
      const r = fixed.get(x.key);
      if (!r || r.file !== f || x.hard !== true) return x;
      touched = true; n++;
      return r.it;
    });
    if (!touched) continue;
    const errs = existsSync(join(REQ, f)) ? checkResult(cur, read(join(REQ, f))) : [];
    if (errs.length) bad.push(`${f} after merge: ${errs[0]}`);
    else writeFileSync(join(RES, f), JSON.stringify(cur, null, 1) + '\n');
  }
  console.log(`merged ${n} words; problems: ${bad.length}`); bad.forEach((b) => console.log('  ' + b));
} else { console.error('pack | check <NNN> | merge'); process.exitCode = 1; }
