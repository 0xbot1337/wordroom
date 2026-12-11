// The whole English Tatoeba corpus (CC BY 2.0 FR), not only the sentences that have a Russian translation.
// Used for frequencies (everyday-word signal for fine levels, phrasal-verb ranking, collocation mining).
// Cached once as derived/tatoeba-eng.txt.gz: one sentence text per line (ids are not needed here).
import { createReadStream, existsSync, createWriteStream, mkdirSync, renameSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { createGzip } from 'node:zlib';
import { join } from 'node:path';
import bz2 from 'unbzip2-stream';
import { CACHE_DIR } from '../sources.js';
import { sourcePath, readLines } from './util.js';

export const TATOEBA_ENG = join(CACHE_DIR, 'derived', 'tatoeba-eng.txt.gz');

export async function buildTatoebaEnglish(log = console.log) {
  if (existsSync(TATOEBA_ENG)) return TATOEBA_ENG;
  const src = sourcePath('tatoeba-eng');
  if (!src) return null;
  mkdirSync(join(CACHE_DIR, 'derived'), { recursive: true });
  const t0 = Date.now();
  const gz = createGzip();
  const out = createWriteStream(TATOEBA_ENG + '.tmp');
  gz.pipe(out);
  const seen = new Set();
  let n = 0;
  const rl = createInterface({ input: createReadStream(src).pipe(bz2()), crlfDelay: Infinity });
  for await (const line of rl) {
    const text = line.split('\t')[2];
    if (!text || text.length > 200) continue;
    const t = text.replace(/\s+/g, ' ').trim();
    if (seen.has(t)) continue; // the corpus has many exact duplicates
    seen.add(t);
    if (!gz.write(t + '\n')) await new Promise((r) => gz.once('drain', r));
    n++;
  }
  gz.end();
  await new Promise((r) => out.on('close', r));
  renameSync(TATOEBA_ENG + '.tmp', TATOEBA_ENG);
  log(`  tatoeba English corpus: ${n} sentences (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  return TATOEBA_ENG;
}

// -> array of sentence strings (deduplicated, in corpus order)
export async function loadTatoebaEnglish(log = console.log) {
  const p = await buildTatoebaEnglish(log);
  if (!p) return [];
  const out = [];
  for await (const line of readLines(p)) if (line) out.push(line);
  return out;
}

if (process.argv[1]?.endsWith('tatoeba-corpus.js')) {
  buildTatoebaEnglish().then((p) => console.log('ok', p)).catch((e) => { console.error(e); process.exit(1); });
}
