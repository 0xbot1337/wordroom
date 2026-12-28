// Validates web/public/data against ARCHITECTURE.md §2. Exit code 1 on any contract violation.
// Usage: node src/validate.js [--quiet]
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { DATA_DIR, OUT_DIR, LICENSES_DIR, CACHE_DIR } from './sources.js';
import { LEVELS, POS_CODES, CHUNK_SIZE, sha } from './lib/util.js';
import { loadLegacy, effectiveLegacyWord } from './lib/legacy.js';
import { loadSenses } from './lib/learner-senses.js';

const senses = loadSenses(); // headlines written by hand (pipeline/senses.txt)

const errors = [];
const warnings = [];
let checks = 0;
const fail = (msg) => { if (errors.length < 200) errors.push(msg); else if (errors.length === 200) errors.push('… more errors suppressed'); };
const ok = (cond, msg) => { checks++; if (!cond) fail(msg); return cond; };
const MB = 1048576;
const LSRC = new Set(['wordroom', 'cefrj', 'octanove', 'freq']);
const FINE = LEVELS.flatMap((l) => [l, l + '+']);
const REL_TYPES = ['hyper', 'hypo', 'part', 'whole', 'assoc', 'syn', 'ant', 'colloc', 'family'];
const COLLOC_FIELDS = ['id', 'en', 'ru', 'head', 'level', 'fine', 'pattern', 'ex', 'exRu', 'n'];
const COLLOC_PATTERNS = ['adj+noun', 'verb+noun', 'noun+noun', 'verb+prep', 'adv+adj', 'verb+adv', 'noun+prep', 'prep+noun', 'phrase', 'idiom'];
const CYR = /[А-Яа-яЁё]/;
const EDGE_TYPES = ['synonym', 'antonym', 'family', 'hypernym', 'related'];
const read = (rel) => JSON.parse(readFileSync(join(DATA_DIR, rel), 'utf8'));

function main() {
  const manifestPath = join(DATA_DIR, 'manifest.json');
  if (!ok(existsSync(manifestPath), 'manifest.json missing')) return;
  const m = JSON.parse(readFileSync(manifestPath, 'utf8'));

  // ---- manifest ----
  ok(typeof m.version === 'string' && m.version.length >= 10, 'manifest.version missing');
  ok(JSON.stringify(m.levels) === JSON.stringify(LEVELS), 'manifest.levels must be A1..C2');
  for (const l of LEVELS) ok(typeof m.levelNames?.[l] === 'string' && m.levelNames[l], `levelNames.${l} missing`);
  ok(m.chunkSize === CHUNK_SIZE, `chunkSize must be ${CHUNK_SIZE}`);
  for (const k of ['total', 'listed', 'estimated', 'phrasal', 'images', 'graphNodes', 'graphEdges', ...LEVELS]) ok(Number.isInteger(m.counts?.[k]), `counts.${k} missing`);
  ok(Array.isArray(m.sources) && m.sources.length >= 8, 'sources list too short');
  for (const s of m.sources || []) ok(s.id && s.name && s.url && s.license && s.usedFor, `source entry incomplete: ${JSON.stringify(s)}`);

  // ---- files: existence, hashes, sizes, staleness ----
  const listed = [];
  for (const l of LEVELS) listed.push(m.files.levels[l], ...m.files.details[l]);
  for (const k of ['search', 'graph', 'phrasal', 'images', 'audio', 'placement']) listed.push(m.files[k]);
  for (const k of ['colloc', 'rel', 'forms', 'gloss']) if (ok(typeof m.files[k] === 'string', `manifest.files.${k} missing`)) listed.push(m.files[k]);
  let lessonsIndex = null;
  if (m.files.lessons) {
    listed.push(m.files.lessons);
    try {
      lessonsIndex = read(m.files.lessons);
      for (const t of ['grammar', 'speaking']) for (const x of lessonsIndex[t] || []) { if (x.file) listed.push(x.file); if (x.practice) listed.push(x.practice); }
    } catch (e) { fail('lessons index unreadable: ' + e.message); }
  }
  if (m.files.exams) {
    listed.push(m.files.exams);
    try {
      for (const x of read(m.files.exams).exams) for (const t of [...x.topics, ...x.tests]) listed.push(t.file);
    } catch (e) { fail('exams index unreadable: ' + e.message); }
  }
  if (m.files.reading) {
    listed.push(m.files.reading);
    try {
      const { files, texts } = read(m.files.reading);
      listed.push(...Object.values(files));
      ok(texts.length === Object.values(files).reduce((n, f) => n + read(f).length, 0), 'reading: the index and the level files differ');
    } catch (e) { fail('reading index unreadable: ' + e.message); }
  }
  if (m.files.extra) listed.push(m.files.extra);
  if (m.files.prepositions) listed.push(m.files.prepositions);
  let total = statSync(manifestPath).size;
  let compressed=gzipSync(readFileSync(manifestPath)).length, lazy=0;
  const fileSet = new Set();
  for (const rel of listed) {
    if (!ok(typeof rel === 'string' && existsSync(join(DATA_DIR, rel)), `manifest file missing: ${rel}`)) continue;
    fileSet.add(rel);
    const body = readFileSync(join(DATA_DIR, rel));
    const h = rel.match(/\.([0-9a-f]{10})\.json$/)?.[1];
    ok(h && sha(body).slice(0, 10) === h, `hash mismatch: ${rel}`);
    const size = body.length;
    total += size;
    compressed+=gzipSync(body).length;
    if(rel.startsWith('details/')){
      lazy+=size;
      ok(size<=1.25*MB, rel+' exceeds 1.25 MiB per on-demand chunk');
    }
    const limit = rel === m.files.graph ? 8 * MB : rel === m.files.rel ? 4 * MB : rel === m.files.colloc ? 3 * MB : 5 * MB;
    ok(size <= limit, `${rel} is ${(size / MB).toFixed(2)} MB (limit ${limit / MB} MB)`);
    ok(!body.includes('\n  "'), `${rel} looks pretty-printed`);
    try { JSON.parse(body); } catch (e) { fail(`${rel}: invalid JSON`); }
  }
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else {
        const rel = relative(DATA_DIR, p).replace(/\\/g, '/');
        if (rel !== 'manifest.json') ok(fileSet.has(rel), `stale file not in manifest: ${rel}`);
      }
    }
  };
  walk(DATA_DIR);
  // Nothing here is precached: a page loads one 1.25 MiB chunk (about 350 KB gzipped) at most, and only a learner who
  // saves all six levels for offline use stores the total. The budgets cover the enriched word pages, the glossary of
  // related words and the exam materials.
  ok(total-lazy<=70*MB,'non-detail data over 70 MiB');
  ok(total<=140*MB,'offline data over 140 MiB');
  ok(compressed<=42*MB,'gzip transfer over 42 MiB');
  console.log('Data MiB (total / lazy details / gzip):',...[total,lazy,compressed].map(n=>(n/MB).toFixed(2)));

  // ---- levels ----
  const byId = new Map();
  const counts = { total: 0, listed: 0, estimated: 0 };
  const levelWords = {};
  const fineCount = {};
  for (const l of LEVELS) {
    const lv = read(m.files.levels[l]);
    ok(lv.level === l && Array.isArray(lv.words), `levels/${l}: bad shape`);
    levelWords[l] = lv.words;
    ok(lv.words.length === m.counts[l], `counts.${l} ${m.counts[l]} != ${lv.words.length}`);
    let seenEstimated = false;
    let lastRank = { listed: -1, est: -1 };
    lv.words.forEach((w, ix) => {
      ok(typeof w.id === 'string' && w.id.includes(':'), `${l}[${ix}] bad id`);
      ok(!byId.has(w.id), `duplicate id ${w.id}`);
      byId.set(w.id, { ...w, level: l, ix });
      ok(typeof w.en === 'string' && w.en.trim() === w.en && w.en.length > 0, `${w.id}: bad en`);
      ok(POS_CODES.includes(w.pos), `${w.id}: bad pos ${w.pos}`);
      ok(typeof w.ru === 'string' && w.ru.trim().length > 0, `${w.id}: empty ru`);
      ok(!/́/.test(w.ru), `${w.id}: ru has stress marks`);
      ok(typeof w.ipa === 'string' && !/[/[\]]/.test(w.ipa), `${w.id}: ipa must be a bare string`);
      ok(w.rank === null || (Number.isInteger(w.rank) && w.rank > 0), `${w.id}: bad rank`);
      ok(LSRC.has(w.lsrc), `${w.id}: bad lsrc ${w.lsrc}`);
      ok(FINE.includes(w.fine) && w.fine[0] + w.fine[1] === l, `${w.id}: bad fine ${w.fine} for group ${l}`);
      ok(typeof w.d === 'number' && w.d >= 0 && w.d <= 12 && Math.round(w.d * 10) === w.d * 10, `${w.id}: bad d ${w.d}`);
      if (typeof w.d === 'number' && FINE.includes(w.fine) && w.lsrc !== 'wordroom') { const i = FINE.indexOf(w.fine); ok(w.d >= i - 0.05 && w.d <= i + 1.05, `${w.id}: d ${w.d} outside fine ${w.fine}`); }
      fineCount[w.fine] = (fineCount[w.fine] || 0) + 1;
      if (w.variants !== undefined) ok(Array.isArray(w.variants) && w.variants.every((v) => typeof v === 'string' && v), `${w.id}: bad variants`);
      if (w.exRu !== undefined) ok(typeof w.ex === 'string', `${w.id}: exRu without ex`);
      const est = w.lsrc === 'freq';
      if (est) seenEstimated = true;
      else ok(!seenEstimated, `${l}: listed word ${w.id} after estimated words`);
      const r = w.rank ?? 1e9;
      const key = est ? 'est' : 'listed';
      ok(r >= lastRank[key], `${l}: ${w.id} not ordered by frequency`);
      lastRank[key] = r;
      counts.total++;
      if (est) counts.estimated++; else counts.listed++;
    });
  }
  for (const k of ['total', 'listed', 'estimated']) ok(counts[k] === m.counts[k], `counts.${k} ${m.counts[k]} != ${counts[k]}`);
  for (const f of FINE) ok(m.counts.fine?.[f] === (fineCount[f] || 0), `counts.fine.${f} ${m.counts.fine?.[f]} != ${fineCount[f] || 0}`);
  const ranks = [...byId.values()].map((w) => w.rank).filter((r) => r != null);
  ok(new Set(ranks).size === ranks.length, 'ranks are not unique');

  // ---- legacy ids, ru and levels (stable forever; a translation changes only through overrides.json with `legacy: true`) ----
  const L = loadLegacy();
  const overrides = JSON.parse(readFileSync(new URL('../overrides.json', import.meta.url), 'utf8'));
  ok(L.words.length === 4058, `legacy has ${L.words.length} words, expected 4058`);
  for (const w of L.words) {
    const e = byId.get(w.id);
    if (!ok(!!e, `legacy id missing: ${w.id}`)) continue;
    const eff = effectiveLegacyWord(w, L.lexicon);
    ok(e.level === w.level, `${w.id}: level ${e.level} != legacy ${w.level}`);
    if (!overrides[e.en]?.legacy && !senses.has(w.id)) ok(e.ru === eff.ru, `${w.id}: ru "${e.ru}" != legacy "${eff.ru}"`);
    ok(e.lsrc === 'wordroom', `${w.id}: lsrc must be wordroom`);
    ok(e.en === eff.en, `${w.id}: en "${e.en}" != legacy "${eff.en}"`);
  }
  for (const e of byId.values()) {
    if (e.lsrc === 'wordroom') continue;
    ok(typeof e.id === 'string' && LEVELS.includes(e.id.split(':')[0]) && e.id.slice(3) === e.en, `${e.id}: new id must be <LEVEL>:<lemma>`);
  }
  // ids.lock.json covers every new id
  const lockPath = join(DATA_DIR, '..', '..', '..', 'pipeline', 'ids.lock.json');
  if (existsSync(lockPath)) {
    const lock = JSON.parse(readFileSync(lockPath, 'utf8'));
    for (const e of byId.values()) if (e.lsrc !== 'wordroom') ok(Object.hasOwn(lock, e.en) && lock[e.en] === e.id, `${e.id} not in ids.lock.json`);
    const keys = Object.keys(lock).filter((k) => !k.startsWith('@'));
    for (const sec of Object.keys(lock).filter((k) => k.startsWith('@'))) ok(['@colloc', '@phrasal'].includes(sec) && lock[sec] && typeof lock[sec] === 'object', `ids.lock.json: unknown section ${sec}`);
    ok(keys.every((k, i) => i === 0 || keys[i - 1] < k), 'ids.lock.json keys not sorted');
  } else if ([...byId.values()].some((e) => e.lsrc !== 'wordroom')) fail('pipeline/ids.lock.json missing');

  // ---- details ----
  for (const l of LEVELS) {
    const words = levelWords[l];
    ok(m.files.details[l].length === Math.ceil(words.length / CHUNK_SIZE), `${l}: wrong number of detail chunks`);
    m.files.details[l].forEach((rel, c) => {
      if (!existsSync(join(DATA_DIR, rel))) return;
      const chunk = read(rel);
      const expect = words.slice(c * CHUNK_SIZE, (c + 1) * CHUNK_SIZE).map((w) => w.id);
      ok(Object.keys(chunk).length === expect.length, `${rel}: ${Object.keys(chunk).length} entries, expected ${expect.length}`);
      for (const id of expect) {
        const d = chunk[id];
        if (!ok(d && typeof d === 'object', `${rel}: missing ${id}`)) continue;
        ok(Array.isArray(d.senses) && d.senses.length > 0, `${id}: no senses`);
        const perPos = {};
        for (const s of d.senses || []) {
          ok(POS_CODES.includes(s.pos), `${id}: sense pos ${s.pos}`);
          perPos[s.pos] = (perPos[s.pos] || 0) + 1;
          if (s.def !== undefined) ok(typeof s.def === 'string' && s.def.length <= 160, `${id}: def too long`);
          if (s.ru !== undefined) ok(typeof s.ru === 'string' && s.ru.length > 0 && !/́/.test(s.ru), `${id}: bad sense ru`);
          if (s.ex !== undefined) ok(Array.isArray(s.ex) && s.ex.every((x) => x.en), `${id}: bad sense ex`);
        }
        ok(Object.values(perPos).every((n) => n <= 5), `${id}: more than 5 senses for one POS`);
        if (d.examples !== undefined) {
          ok(Array.isArray(d.examples) && d.examples.length >= 1 && d.examples.length <= 10, `${id}: examples count ${d.examples?.length}`);
          for (const x of d.examples || []) {
            ok(typeof x.en === 'string' && x.en.length > 0, `${id}: example without en`);
            if (x.src === 'tatoeba') ok(Number.isInteger(x.sid), `${id}: tatoeba example without sid`);
          }
        }
        for (const [k, max] of [['synonyms', 10], ['antonyms', 6], ['family', 10], ['related', 8], ['collocations', 8]]) {
          if (d[k] === undefined) continue;
          ok(Array.isArray(d[k]) && d[k].length > 0 && d[k].length <= max && d[k].every((x) => typeof x === 'string' && x), `${id}: ${k} invalid (max ${max}, absent when empty)`);
        }
        if (d.ipa !== undefined) ok(Object.keys(d.ipa).every((k) => k === 'us' || k === 'uk') && Object.values(d.ipa).every((v) => typeof v === 'string' && !/[/[\]]/.test(v)), `${id}: bad ipa`);
        if (d.forms !== undefined) ok(Object.keys(d.forms).every((k) => ['plural', 'past', 'pp', 'ing', 'third', 'comparative', 'superlative'].includes(k)), `${id}: bad forms keys`);
        for (const k of ['soundalike', 'similar']) {
          if (d[k] === undefined) continue;
          ok(Array.isArray(d[k]) && d[k].length > 0 && d[k].length <= 5 && d[k].every((x) => x && typeof x.en === 'string' && x.en && typeof x.ru === 'string' && x.ru), `${id}: ${k} invalid`);
        }
        if (d.relRu !== undefined) ok(d.relRu && typeof d.relRu === 'object' && Object.values(d.relRu).every((v) => typeof v === 'string' && v), `${id}: relRu invalid`);
        if (d.tip !== undefined) ok(typeof d.tip === 'string' && d.tip.length > 0 && d.tip.length <= 260, `${id}: tip invalid`);
        ok(Array.isArray(d.srcs) && d.srcs.length > 0, `${id}: srcs missing`);
      }
    });
  }

  // ---- search ----
  const search = read(m.files.search);
  ok(JSON.stringify(search.fields) === JSON.stringify(['id', 'en', 'ru', 'level', 'pos', 'ix', 'lsrc', 'fine', 'd']), 'search.fields mismatch');
  ok(search.rows.length === counts.total, `search has ${search.rows.length} rows, expected ${counts.total}`);
  for (const [id, en, ru, level, pos, ix, lsrc, fine, dd] of search.rows) {
    const row = levelWords[level]?.[ix];
    if (!ok(row && row.id === id, `search row ${id} does not resolve to ${level}[${ix}]`)) continue;
    ok(row.fine === fine && row.d === dd, `search row ${id}: fine/d differ`);
    ok(row.en === en && row.ru === ru && row.pos === pos && row.lsrc === lsrc, `search row ${id} differs from level row`);
    ok(m.files.details[level][Math.floor(ix / CHUNK_SIZE)], `search row ${id}: no detail chunk`);
  }

  // ---- graph ----
  const g = read(m.files.graph);
  ok(JSON.stringify(g.edgeTypes) === JSON.stringify(EDGE_TYPES), 'graph.edgeTypes mismatch');
  ok(Array.isArray(g.clusters) && g.clusters.length > 0 && g.clusters.every((c) => typeof c === 'string' && /[А-Яа-яЁё]/.test(c)), 'graph.clusters must be Russian labels');
  ok(g.nodes.length === counts.total, `graph has ${g.nodes.length} nodes, expected all ${counts.total} entries`);
  ok(g.nodes.length === m.counts.graphNodes && g.edges.length === m.counts.graphEdges, 'graph counts differ from manifest');
  const nodeIds = new Set();
  for (const n of g.nodes) {
    const [id, x, y, size, li, ci] = n;
    const e = byId.get(id);
    ok(!!e, `graph node ${id} not a word`);
    ok(!nodeIds.has(id), `duplicate graph node ${id}`);
    nodeIds.add(id);
    ok(Number.isFinite(x) && Number.isFinite(y) && Math.round(x * 10) === x * 10 && Math.round(y * 10) === y * 10, `graph node ${id}: x/y must be rounded to 1 decimal`);
    ok(Number.isFinite(size) && size > 0, `graph node ${id}: bad size`);
    ok(e && LEVELS[li] === e.level, `graph node ${id}: level index mismatch`);
    ok(Number.isInteger(ci) && ci >= 0 && ci < g.clusters.length, `graph node ${id}: bad cluster index`);
  }
  const pairs = new Set();
  for (const [a, b, t] of g.edges) {
    ok(Number.isInteger(a) && Number.isInteger(b) && a >= 0 && b >= 0 && a < g.nodes.length && b < g.nodes.length, `graph edge [${a},${b}] out of range`);
    ok(a !== b, `graph self loop ${a}`);
    ok(Number.isInteger(t) && t >= 0 && t < EDGE_TYPES.length, `graph edge type ${t}`);
    const k = a < b ? `${a}|${b}` : `${b}|${a}`;
    ok(!pairs.has(k), `duplicate graph edge ${k}`);
    pairs.add(k);
  }

  // ---- phrasal, images, audio (legacy shapes, ids unchanged) ----
  const ph = read(m.files.phrasal);
  ok(ph.groups?.particles && ph.groups?.verbs, 'phrasal.groups missing');
  ok(ph.entries?.length >= L.phrasal.entries.length && L.phrasal.entries.every((p, i) => p.id === ph.entries[i]?.id && ph.entries[i].ru === p.ru), 'legacy phrasal entries changed');
  const phIds = new Set();
  for (const p of ph.entries) {
    ok(typeof p.id === 'string' && p.id.startsWith('pv-') && !phIds.has(p.id), `phrasal ${p.id}: bad or duplicate id`);
    phIds.add(p.id);
    ok(p.en && p.ru && CYR.test(p.ru), `phrasal ${p.id}: en/ru missing`);
    ok(LEVELS.includes(p.level) && FINE.includes(p.fine) && p.fine[0] + p.fine[1] === p.level && typeof p.d === 'number', `phrasal ${p.id}: bad level/fine/d`);
    for (const g of p.groups || []) ok(/^[pv]:/.test(g) && ph.groups[g[0] === 'p' ? 'particles' : 'verbs'][g], `phrasal ${p.id}: unknown group ${g}`);
  }
  ok(ph.notes?.grammar && ph.notes?.senses && ph.notes?.usage, 'phrasal.notes missing');
  ok(ph.lexicon && Object.keys(ph.lexicon).every((k) => k.startsWith('pv-')) && Object.keys(ph.lexicon).length >= Object.keys(L.lexicon).filter((k) => k.startsWith('pv-')).length, 'phrasal.lexicon mismatch');
  ok(m.counts.phrasal === ph.entries.length, 'counts.phrasal mismatch');
  const im = read(m.files.images);
  ok(im.entries?.length === L.images.entries.length && im.entries.every((x, i) => x.id === L.images.entries[i].id && /^image:[0-9a-f]{16}$/.test(x.id)), 'image ids changed');
  ok(JSON.stringify(Object.keys(im)) === JSON.stringify(Object.keys(L.images)), 'images.json shape changed');
  ok(m.counts.images === im.entries.length, 'counts.images mismatch');
  const au = read(m.files.audio);
  ok(au.voices && au.byId && au.byText && au.sample, 'audio.json shape');
  ok(JSON.stringify(au) === JSON.stringify(L.audio), 'audio.json must equal the legacy audio manifest');
  for (const e of byId.values()) if (e.audio) ok(/^[0-9a-f]{20}$/.test(e.audio), `${e.id}: bad audio hash`);

  // ---- placement ----
  const pl = read(m.files.placement);
  const per = {};
  const perFine = {};
  const enSet = new Set([...byId.values()].map((w) => w.en.toLowerCase()));
  for (const it of pl.items || []) {
    const e = byId.get(it.id);
    if (!ok(!!e, `placement item ${it.id} not a word`)) continue;
    ok(['wordroom', 'cefrj', 'octanove'].includes(e.lsrc), `placement item ${it.id} is not a list word`);
    ok(it.en === e.en && it.level === e.level && it.rank === e.rank, `placement item ${it.id} fields differ`);
    ok(it.fine === e.fine && it.d === e.d, `placement item ${it.id}: fine/d differ`);
    perFine[it.fine] = (perFine[it.fine] || 0) + 1;
    ok(typeof it.ru === 'string' && it.ru && e.ru.split(';').map((s) => s.trim()).includes(it.ru), `placement item ${it.id}: ru not from the word`);
    ok(Array.isArray(it.distractors) && it.distractors.length === 3 && new Set(it.distractors).size === 3 && !it.distractors.includes(it.ru) && it.distractors.every((d) => typeof d === 'string' && d), `placement item ${it.id}: needs 3 distinct distractors`);
    per[it.level] = (per[it.level] || 0) + 1;
  }
  for (const l of LEVELS) ok((per[l] || 0) >= 40, `placement: ${per[l] || 0} items for ${l}, need >= 40`);
  for (const f of FINE) ok((perFine[f] || 0) >= 40, `placement: ${perFine[f] || 0} items for ${f}, need >= 40`);
  for (const [k, pre] of [['colloc', 'c:'], ['phrasal', 'pv-']]) for (const it of pl[k] || []) {
    ok(it.id?.startsWith(pre) && it.en && it.ru && FINE.includes(it.fine) && typeof it.d === 'number', `placement.${k} item ${it.id}: bad shape`);
    ok(Array.isArray(it.distractors) && it.distractors.length === 3 && new Set(it.distractors).size === 3 && !it.distractors.includes(it.ru), `placement.${k} item ${it.id}: needs 3 distinct distractors`);
  }
  ok(Array.isArray(pl.pseudo) && pl.pseudo.length >= 200 && new Set(pl.pseudo).size === pl.pseudo.length, `placement: need >= 200 unique pseudo-words (${pl.pseudo?.length})`);
  let heads = null;
  const hp = join(CACHE_DIR, 'derived', 'en-headwords.txt.gz');
  if (existsSync(hp)) heads = new Set(gunzipSync(readFileSync(hp)).toString('utf8').split('\n'));
  else warnings.push('en-headwords cache missing: pseudo-words checked against the dictionary only');
  for (const p of pl.pseudo || []) {
    ok(/^[a-z]{3,12}$/.test(p), `pseudo-word ${p}: must be lowercase letters`);
    ok(!enSet.has(p), `pseudo-word ${p} is a dictionary word`);
    if (heads) ok(!heads.has(p), `pseudo-word ${p} is a Wiktionary headword`);
  }

  // ---- colloc, rel, forms, gloss, coll in details, lessons ----
  const co = read(m.files.colloc);
  ok(JSON.stringify(co.fields) === JSON.stringify(COLLOC_FIELDS), 'colloc.fields mismatch');
  ok(co.patterns && COLLOC_PATTERNS.every((p) => typeof co.patterns[p] === 'string' && CYR.test(co.patterns[p])) , 'colloc.patterns incomplete');
  ok(m.counts.colloc === co.rows.length, 'counts.colloc mismatch');
  const cIds = new Set();
  const cLock = existsSync(lockPath) ? JSON.parse(readFileSync(lockPath, 'utf8'))['@colloc'] || {} : {};
  const cLockIds = new Set(Object.values(cLock));
  for (const r of co.rows) {
    const [id, en, ru, head, level, fine, pattern, ex, exRu, n] = r;
    ok(r.length === COLLOC_FIELDS.length && /^c:[a-z0-9-]+$/.test(id) && !cIds.has(id), `colloc ${id}: bad or duplicate id`);
    cIds.add(id);
    ok(cLockIds.has(id), `colloc ${id} not in ids.lock.json @colloc`);
    ok(typeof en === 'string' && en.length > 0 && en === en.trim() && typeof ru === 'string' && CYR.test(ru) && !/́/.test(ru), `colloc ${id}: bad en/ru`);
    ok(byId.has(head), `colloc ${id}: head ${head} is not a word`);
    ok(LEVELS.includes(level) && FINE.includes(fine) && fine[0] + fine[1] === level, `colloc ${id}: bad level/fine`);
    ok(COLLOC_PATTERNS.includes(pattern), `colloc ${id}: bad pattern ${pattern}`);
    ok(typeof ex === 'string' && typeof exRu === 'string' && ex.trim().length > 0 && CYR.test(exRu), `colloc ${id}: ex/exRu`);
    ok(Number.isInteger(n) && n >= 0, `colloc ${id}: bad n`);
  }
  const rel = read(m.files.rel);
  ok(JSON.stringify(rel.types) === JSON.stringify(REL_TYPES), 'rel.types mismatch');
  for (const [id, list] of Object.entries(rel.adj)) {
    ok(byId.has(id) && Array.isArray(list) && list.length > 0 && list.length <= 24, `rel: ${id} bad entry (≤ 24 edges)`);
    for (const [t, to, w] of list) ok(Number.isInteger(t) && t >= 0 && t < REL_TYPES.length && byId.has(to) && to !== id && w >= 0 && w <= 1, `rel: ${id} -> ${to}: bad edge`);
  }
  const forms = read(m.files.forms);
  for (const [f, id] of Object.entries(forms)) { ok(f === f.toLowerCase() && byId.has(id), `forms: ${f} -> ${id} invalid`); }
  ok(forms.went === 'A1:go' || Object.hasOwn(forms, 'went') , 'forms: «went» missing');
  const gloss = read(m.files.gloss);
  for (const [id, g] of Object.entries(gloss)) ok((byId.has(id) || cIds.has(id) || phIds.has(id)) && typeof g === 'string' && g.length > 0 && g.length <= 90, `gloss: ${id} invalid`);
  ok(Object.keys(gloss).length >= counts.total * 0.5, 'gloss covers less than half of the words');
  let collN = 0;
  for (const l of LEVELS) for (const rel2 of m.files.details[l]) {
    if (!existsSync(join(DATA_DIR, rel2))) continue;
    for (const [id, d] of Object.entries(read(rel2))) {
      if (d.coll === undefined) continue;
      collN++;
      ok(Array.isArray(d.coll) && d.coll.length > 0 && d.coll.every((c) => c.en && typeof c.ru === 'string' && CYR.test(c.ru) && (c.id === undefined || cIds.has(c.id))), `${id}: bad coll`);
    }
  }
  ok(collN > 0, 'no word has coll');
  if (lessonsIndex) {
    ok(Array.isArray(lessonsIndex.grammar) && Array.isArray(lessonsIndex.speaking) && 'order' in lessonsIndex, 'lessons index shape');
    for (const g of lessonsIndex.grammar) ok(g.id && g.n && g.title && g.file && (g.practice === null || typeof g.practice === 'string') && Number.isInteger(g.exercises), `lesson ${g.id}: bad index row`);
    for (const g of lessonsIndex.speaking) ok(g.id && g.n && g.title && g.file, `speaking ${g.id}: bad index row`);
  }

  // ---- server seed, licenses ----
  const seed = join(OUT_DIR, 'words.ndjson');
  if (existsSync(seed)) {
    const lines = readFileSync(seed, 'utf8').split('\n').filter(Boolean);
    ok(lines.length === counts.total, `words.ndjson has ${lines.length} rows, expected ${counts.total}`);
    const r0 = JSON.parse(lines[0]);
    ok(['id', 'en', 'level', 'pos', 'ru', 'ipa', 'rank', 'details'].every((k) => k in r0), 'words.ndjson row misses fields');
    const seedIds = new Set(lines.map((l) => JSON.parse(l).id));
    ok([...byId.keys()].every((id) => seedIds.has(id)), 'words.ndjson misses ids');
  } else warnings.push('pipeline/out/words.ndjson not found (generated by the build; not committed)');
  const lic = join(LICENSES_DIR, 'DATA-LICENSES.md');
  if (ok(existsSync(lic), 'web/public/licenses/DATA-LICENSES.md missing')) {
    const text = readFileSync(lic, 'utf8');
    for (const s of m.sources) ok(text.includes(s.name), `DATA-LICENSES.md does not mention ${s.name}`);
    ok(/CC BY-SA 4\.0/.test(text), 'DATA-LICENSES.md must state CC BY-SA 4.0');
  }

  const lsrc = {};
  for (const e of byId.values()) lsrc[`${e.level}/${e.lsrc}`] = (lsrc[`${e.level}/${e.lsrc}`] || 0) + 1;
  if (!process.argv.includes('--quiet')) {
    console.log(`entries ${counts.total} (listed ${counts.listed}, estimated ${counts.estimated}); data ${(total / MB).toFixed(1)} MB`);
    console.log('by level/lsrc', JSON.stringify(lsrc));
    console.log(`graph ${g.nodes.length} nodes, ${g.edges.length} edges; placement ${pl.items.length} items, ${pl.pseudo.length} pseudo-words`);
  }
}

try { main(); } catch (e) { fail('validator crashed: ' + (e.stack || e.message)); }
for (const w of warnings) console.warn('warning:', w);
if (errors.length) {
  console.error(`FAILED: ${errors.length} problem(s) in ${checks} checks`);
  for (const e of errors) console.error('  - ' + e);
  process.exit(1);
}
console.log(`OK: ${checks} checks passed`);
