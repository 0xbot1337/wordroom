// Datamuse API (https://www.datamuse.com/api/, attribution «Datamuse API»): word associations (rel_trg) and
// adjective–noun pairs (rel_jjb: adjectives for a noun, rel_jja: nouns for an adjective).
// The build never calls the API: it reads the cache in pipeline/cache/datamuse/<rel>.jsonl (one line per query,
// {"w": word, "r": [[word, score], …]}). This script fills the cache, resumable (queries already cached are skipped).
// Limits: ≤ 8 requests/s, User-Agent "wordroom-pipeline", at most 30 000 requests in total (counted in budget.json,
// every attempt counts).
// Query list: pipeline/out/datamuse-wanted.json (written by the build), else derived from the current search.json.
// Usage: node src/datamuse.js [--max N] [--dry]
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { CACHE_DIR, OUT_DIR, DATA_DIR } from './sources.js';

export const DATAMUSE_DIR = join(CACHE_DIR, 'datamuse');
export const DATAMUSE_WANTED = join(OUT_DIR, 'datamuse-wanted.json');
export const DATAMUSE_RELS = ['rel_trg', 'rel_jjb', 'rel_jja'];
export const DATAMUSE_BUDGET = 30000;
const BUDGET_FILE = join(DATAMUSE_DIR, 'budget.json');
const MIN_GAP_MS = 130; // ≈ 7.7 requests per second
const MAX = { rel_trg: 40, rel_jjb: 40, rel_jja: 40 };
const LEVEL_ORDER = ['A1', 'A2', 'B1', 'B2', 'C1'];

// -> { rel_trg: Map(word -> [[w, score]...]), rel_jjb: Map, rel_jja: Map }
export function loadDatamuse() {
  const out = {};
  for (const rel of DATAMUSE_RELS) {
    const m = new Map();
    const p = join(DATAMUSE_DIR, rel + '.jsonl');
    if (existsSync(p)) {
      for (const line of readFileSync(p, 'utf8').split('\n')) {
        if (!line) continue;
        try { const o = JSON.parse(line); if (o && typeof o.w === 'string' && Array.isArray(o.r)) m.set(o.w, o.r); } catch { /* torn last line */ }
      }
    }
    out[rel] = m;
  }
  return out;
}

// Queries in priority order: [[rel, word]]. rows: [{en, level, pos, rank}] (single lowercase words only are asked).
export function wantedQueries(rows) {
  const ok = rows.filter((r) => LEVEL_ORDER.includes(r.level) && /^[a-z]+$/.test(r.en) && ['noun', 'verb', 'adj'].includes(r.pos));
  ok.sort((a, b) => LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level) || (a.rank ?? 1e9) - (b.rank ?? 1e9) || (a.en < b.en ? -1 : 1));
  const q = [];
  const seen = new Set();
  const add = (rel, w) => { const k = rel + ' ' + w; if (!seen.has(k)) { seen.add(k); q.push([rel, w]); } };
  for (const r of ok) {
    if (r.pos === 'noun') add('rel_jjb', r.en);
    if (r.pos === 'adj') add('rel_jja', r.en);
    add('rel_trg', r.en);
  }
  return q;
}

function wantedFromSearch() {
  const m = JSON.parse(readFileSync(join(DATA_DIR, 'manifest.json'), 'utf8'));
  const s = JSON.parse(readFileSync(join(DATA_DIR, m.files.search), 'utf8'));
  const f = s.fields;
  const rows = s.rows.map((r) => Object.fromEntries(f.map((k, i) => [k, r[i]])));
  return wantedQueries(rows.map((r) => ({ en: r.en, level: r.level, pos: r.pos, rank: r.ix })));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function fetchDatamuse(queries, { max = Infinity, log = console.log, dry = false } = {}) {
  mkdirSync(DATAMUSE_DIR, { recursive: true });
  const cache = loadDatamuse();
  const budget = existsSync(BUDGET_FILE) ? JSON.parse(readFileSync(BUDGET_FILE, 'utf8')) : { requests: 0, errors: 0 };
  // a killed run may not have saved its counter: every cached line was at least one request
  const cachedLines = DATAMUSE_RELS.reduce((n, rel) => n + cache[rel].size, 0);
  if (budget.requests < cachedLines + (budget.errors || 0)) budget.requests = cachedLines + (budget.errors || 0);
  const todo = queries.filter(([rel, w]) => !cache[rel].has(w));
  const left = DATAMUSE_BUDGET - budget.requests;
  log(`datamuse: ${queries.length} wanted, ${queries.length - todo.length} cached, ${todo.length} to fetch; budget used ${budget.requests}/${DATAMUSE_BUDGET}`);
  if (dry) return { fetched: 0, todo: todo.length };
  const plan = todo.slice(0, Math.max(0, Math.min(max, left)));
  if (plan.length < todo.length) log(`datamuse: only ${plan.length} fit in the budget / --max`);
  let next = 0, fetched = 0, lastSlot = 0, stop = false;
  const save = () => { budget.updated = new Date().toISOString(); writeFileSync(BUDGET_FILE, JSON.stringify(budget, null, 1) + '\n'); };
  const slot = async () => {
    const now = Date.now();
    const at = Math.max(now, lastSlot + MIN_GAP_MS);
    lastSlot = at;
    if (at > now) await sleep(at - now);
  };
  async function worker() {
    while (!stop && next < plan.length) {
      const [rel, w] = plan[next++];
      let done = false;
      for (let attempt = 1; attempt <= 3 && !done && !stop; attempt++) {
        if (budget.requests >= DATAMUSE_BUDGET) { stop = true; break; }
        await slot();
        budget.requests++;
        try {
          const url = `https://api.datamuse.com/words?${rel}=${encodeURIComponent(w)}&max=${MAX[rel]}`;
          const res = await fetch(url, { headers: { 'user-agent': 'wordroom-pipeline' }, signal: AbortSignal.timeout(20000) });
          if (res.status === 429) { budget.errors++; log('datamuse: 429, waiting 60 s'); await sleep(60000); continue; }
          if (!res.ok) throw new Error('HTTP ' + res.status);
          const arr = await res.json();
          const r = (Array.isArray(arr) ? arr : []).filter((x) => x && typeof x.word === 'string').map((x) => [x.word, x.score ?? 0]);
          appendFileSync(join(DATAMUSE_DIR, rel + '.jsonl'), JSON.stringify({ w, r }) + '\n');
          fetched++;
          done = true;
        } catch (e) {
          budget.errors++;
          log(`datamuse: ${rel} ${w} attempt ${attempt} failed: ${e.message}`);
          await sleep(2000 * attempt);
        }
      }
      if (done && fetched % 25 === 0) save();
      if (done && fetched % 500 === 0) log(`datamuse: ${fetched}/${plan.length} fetched, budget ${budget.requests}`);
      if (budget.errors > 300) { log('datamuse: too many errors, stopping'); stop = true; }
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  save();
  log(`datamuse: fetched ${fetched}, budget used ${budget.requests}/${DATAMUSE_BUDGET}, errors ${budget.errors}`);
  return { fetched, todo: todo.length - fetched };
}

if (process.argv[1]?.endsWith('datamuse.js')) {
  const args = process.argv.slice(2);
  const mi = args.indexOf('--max');
  const max = mi >= 0 ? +args[mi + 1] : Infinity;
  const queries = existsSync(DATAMUSE_WANTED) ? JSON.parse(readFileSync(DATAMUSE_WANTED, 'utf8')) : wantedFromSearch();
  fetchDatamuse(queries, { max, dry: args.includes('--dry') }).catch((e) => { console.error(e); process.exit(1); });
}
