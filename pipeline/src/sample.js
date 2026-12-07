// Prints random entries for manual quality review.
// Usage: node src/sample.js [perLevel=10] [seed=1] [--all] [--word w1,w2]
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DATA_DIR } from './sources.js';
import { LEVELS, rng, CHUNK_SIZE } from './lib/util.js';

const args = process.argv.slice(2);
const per = +args[0] || 10;
const rand = rng(+args[1] || 1);
const words = args.includes('--word') ? args[args.indexOf('--word') + 1].split(',') : null;
const m = JSON.parse(readFileSync(join(DATA_DIR, 'manifest.json'), 'utf8'));
const chunks = new Map();
const detail = (l, ix, id) => {
  const f = m.files.details[l][Math.floor(ix / CHUNK_SIZE)];
  if (!chunks.has(f)) chunks.set(f, JSON.parse(readFileSync(join(DATA_DIR, f), 'utf8')));
  return chunks.get(f)[id];
};
const show = (l, w) => {
  const d = detail(l, w.ix, w.id);
  const s0 = d.senses?.[0];
  console.log(`${w.id}  [${w.pos}, ${w.lsrc}, rank ${w.rank}]  ${w.ipa ? '/' + w.ipa + '/' : ''}`);
  console.log(`   ru: ${w.ru}`);
  for (const s of (d.senses || []).slice(0, 3)) console.log(`   - (${s.pos}) ${s.def || ''}${s.ru ? '  => ' + s.ru : ''}`);
  if (w.ex) console.log(`   ex: ${w.ex}${w.exRu ? '  |  ' + w.exRu : ''}`);
  if (d.synonyms) console.log(`   syn: ${d.synonyms.join(', ')}`);
  if (d.antonyms) console.log(`   ant: ${d.antonyms.join(', ')}`);
  if (d.family) console.log(`   fam: ${d.family.join(', ')}`);
  if (d.forms) console.log(`   forms: ${JSON.stringify(d.forms)}`);
  void s0;
};
for (const l of LEVELS) {
  const lv = JSON.parse(readFileSync(join(DATA_DIR, m.files.levels[l]), 'utf8')).words.map((w, ix) => ({ ...w, ix }));
  if (words) { for (const w of lv) if (words.includes(w.en)) show(l, w); continue; }
  const pool = args.includes('--all') ? lv : lv.filter((w) => w.lsrc !== 'wordroom');
  if (!pool.length) continue;
  console.log(`\n===== ${l} (${pool.length} candidates) =====`);
  const picked = new Set();
  while (picked.size < Math.min(per, pool.length)) picked.add(Math.floor(rand() * pool.length));
  for (const i of picked) show(l, pool[i]);
}
