// Dictionary build. `node src/build.js --legacy-only` converts only the Wordroom 1 data;
// `node src/build.js` runs the full open-source build (see README.md).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { OUT_DIR, SOURCES } from './sources.js';
import { loadLegacy } from './lib/legacy.js';
import { legacyEntries, relationEdges } from './lib/legacy-entries.js';
import { layoutLevels, writeData, writeSeed } from './lib/output.js';
import { buildGraph } from './lib/graph.js';
import { buildPlacement } from './lib/placement.js';
import { loadWordfreq, phraseZipf } from './lib/wordfreq.js';
import { sourcePath, readLines, LEVELS } from './lib/util.js';
import { writeLicenses } from './lib/licenses.js';
import { legacyExtras, assignRanks } from './lib/common.js';

const args = process.argv.slice(2);
const T0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - T0) / 1000).toFixed(0).padStart(4)}s]`, ...a);

const POS_CLUSTER = { noun: 'Существительные', verb: 'Глаголы', adj: 'Признаки', adv: 'Наречия', modal: 'Глаголы' };


async function legacyOnly() {
  log('loading legacy data');
  const L = loadLegacy();
  const entries = legacyEntries(L);
  log(`legacy words: ${entries.length}`);

  // frequency (optional, from wordfreq if present) -> rank and node size
  const wfPath = sourcePath('wordfreq-en');
  const freq = wfPath ? loadWordfreq(wfPath) : new Map();
  for (const e of entries) e.zipf = phraseZipf(freq, e.en);
  assignRanks(entries);
  for (const e of entries) e.cluster = POS_CLUSTER[e.pos] || 'Служебные слова';

  const byLevel = layoutLevels(entries);

  // graph: edges from legacy synonyms/antonyms/family that resolve to legacy words
  const exact = new Map(), lower = new Map();
  for (const e of entries) { if (!exact.has(e.en)) exact.set(e.en, e.id); if (!lower.has(e.en.toLowerCase())) lower.set(e.en.toLowerCase(), e.id); }
  const resolve = (s) => exact.get(s) ?? lower.get(s.toLowerCase());
  const nodes = LEVELS.flatMap((l) => byLevel[l]);
  const graph = buildGraph(nodes, relationEdges(entries, resolve), { log });

  // pseudo-words must be absent from every list we have at hand
  const known = new Set(freq.keys());
  for (const e of entries) known.add(e.en.toLowerCase());
  for (const id of ['kaikki-simple', 'kaikki-ruwikt']) {
    const p = sourcePath(id);
    if (!p) continue;
    for await (const line of readLines(p)) {
      const m = line.match(/"word": ?"([^"]+)"/);
      if (m) known.add(m[1].toLowerCase());
    }
  }
  const lem = sourcePath('lemmatization');
  if (lem) for await (const line of readLines(lem)) for (const w of line.split('\t')) known.add(w.trim().toLowerCase());
  const isKnown = (w) => [w, w + 's', w + 'e', w.replace(/e$/, ''), w.replace(/(s|es|ed|er|ing|ly)$/, '')].some((x) => known.has(x));
  const placement = buildPlacement(byLevel, isKnown);

  const extras = legacyExtras(L);
  const sources = SOURCES.filter((s) => ['wordroom', 'cefrj', 'frequencywords', 'wikdict', 'tatoeba', 'wordnet', 'unimorph', 'cmudict', 'kokoro', 'wordfreq'].includes(s.id));
  const { manifest, sizes, removed } = writeData({
    byLevel, graph, placement, sources, ...extras,
    counts: { phrasal: extras.phrasal.entries.length, images: extras.images.entries.length },
  });
  writeLicenses(sources);
  const seed = await writeSeed(byLevel);
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(join(OUT_DIR, 'LEGACY_READY'), manifest.version + '\n');
  const totalBytes = Object.values(sizes).reduce((a, b) => a + b, 0);
  log('counts', JSON.stringify(manifest.counts));
  log(`placement items ${placement.items.length}, pseudo ${placement.pseudo.length}`);
  log(`data ${(totalBytes / 1048576).toFixed(2)} MB in ${Object.keys(sizes).length} files; removed ${removed.length} stale; seed ${seed.n} rows`);
}

if (args.includes('--legacy-only')) {
  legacyOnly().catch((e) => { console.error(e); process.exit(1); });
} else {
  import('./full.js').then((m) => m.fullBuild({ log, args })).catch((e) => { console.error(e); process.exit(1); });
}
