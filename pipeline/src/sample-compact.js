// One line per random new entry: level  en (pos, lsrc)  ru  |  first definition
// Usage: node src/sample-compact.js [perLevel=25] [seed=1]
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DATA_DIR } from './sources.js';
import { LEVELS, rng } from './lib/util.js';
const per = +process.argv[2] || 25;
const rand = rng(+process.argv[3] || 1);
const m = JSON.parse(readFileSync(join(DATA_DIR, 'manifest.json'), 'utf8'));
for (const l of LEVELS) {
  const pool = JSON.parse(readFileSync(join(DATA_DIR, m.files.levels[l]), 'utf8')).words.filter((w) => w.lsrc !== 'wordroom');
  const picked = new Set();
  while (picked.size < Math.min(per, pool.length)) picked.add(Math.floor(rand() * pool.length));
  for (const i of picked) { const w = pool[i]; console.log(`${l} ${w.en} (${w.pos},${w.lsrc}) = ${w.ru}`); }
}
