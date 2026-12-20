// Orchestrates the v3 data steps that run after the word entries and their details exist (spec/v3-plan.md §1):
// phrasal verbs, collocations (+ `coll` in word details), relations, forms, gloss, and the LLM work lists for
// collocation strings and example translations. Everything works with no or partial answers in agent-data/results.
import { readFileSync } from 'node:fs';
import { buildPhrasal } from './phrasal.js';
import { buildColloc, collocJson } from './colloc.js';
import { buildRelations } from './relations.js';
import { buildForms, buildGloss } from './forms.js';
import { loadDatamuse } from '../datamuse.js';
import { legacyExtras } from './common.js';
import { applyEnrich } from './enrich.js';

const mainRu = (ru) => String(ru || '').split(';')[0].trim();

export async function buildV3({ log, entries, L, en, corpus, pairs, lemmaForms, lemmatization, freq, results, requests, lock, inDict, oewn, ipaFor, caps = {} }) {
  const pairByText = new Map();
  for (const p of pairs) if (!pairByText.has(p.en)) pairByText.set(p.en, p);
  const datamuse = loadDatamuse();
  log(`  datamuse cache: rel_trg ${datamuse.rel_trg.size}, rel_jjb ${datamuse.rel_jjb.size}, rel_jja ${datamuse.rel_jja.size}`);

  // ---- phrasal verbs ----
  const ph = buildPhrasal({ base: legacyExtras(L).phrasal, en, corpus, lemmaForms, lemmatization, results, requests, lock, inDict, ipaFor, pairByText, log, requestCap: caps.phrasal ?? 900 });

  // ---- collocations ----
  const col = await buildColloc({ entries, en, corpus, lemmaForms, lemmatization, pairByText, datamuse, results, requests, lock, inDict, log, caps });
  const rows = col.rows;
  const examples = Object.assign({}, ...[0, 1, 2, 3].map(i =>
    JSON.parse(readFileSync(new URL(`../../colloc-examples-${i}.json`, import.meta.url), 'utf8'))));
  for (const row of rows) {
    const pair = examples[row.id];
    if (!pair) continue;
    [row.ex, row.exRu] = pair;
    if (pair[2]) row.ru = pair[2];
  }
  const byWord = new Map();
  const push = (id, r, head) => { let a = byWord.get(id); if (!a) byWord.set(id, (a = [])); a.push({ r, head }); };
  for (const r of rows) for (const id of new Set([r.head, ...r.parts])) push(id, r, id === r.head);
  const rowByEn = col.byEn;
  let nOld = 0, nOldRu = 0, nReqList = 0, nWordsColl = 0, nKeepOld = 0;
  const seenReq = new Set();
  for (const e of entries) {
    const d = e.details;
    const coll = [];
    const seen = new Set();
    const addItem = (en2, ru, id) => { const k = en2.toLowerCase(); if (seen.has(k)) return; seen.add(k); coll.push({ en: en2, ru, ...(id ? { id } : {}) }); };
    let allOld = true;
    for (const s of d.collocations || []) {
      nOld++;
      const row = rowByEn.get(s.toLowerCase());
      const res = results.get('collocation-list', s);
      if (row) { addItem(row.en, row.ru, row.id); nOldRu++; }
      else if (res?.ru) { addItem(s, res.ru); nOldRu++; }
      else {
        allOld = false;
        if (!res && !seenReq.has(s)) {
          seenReq.add(s);
          requests.add('collocation-list', { key: s, en: s, word: e.en, wordRu: mainRu(e.ru) }, e.d + (e.rank ?? 5e4) / 1e5 + (e.legacy ? -0.5 : 0));
          nReqList++;
        }
      }
    }
    const mined = (byWord.get(e.id) || []).slice().sort((x, y) => (y.head - x.head) + (Math.log2(y.r.n + 1) - Math.log2(x.r.n + 1)) * 0.25 || x.r.d - y.r.d);
    for (const { r } of mined) { if (coll.length >= 12) break; addItem(r.en, r.ru, r.id); }
    if (coll.length) { d.coll = coll.slice(0, 12); nWordsColl++; }
    if (allOld && d.collocations) delete d.collocations; else if (d.collocations) nKeepOld++;
  }
  log(`  coll: ${nWordsColl} words with coll; old collocation strings ${nOld} (${nOldRu} translated, ${nReqList} requested); ${nKeepOld} words keep the old field`);

  // ---- LLM request lists: colloc-gen heads, example translations ----
  const haveOf = (e) => [...new Set([...(byWord.get(e.id) || []).map((x) => x.r.en), ...(e.details.collocations || [])])].slice(0, 8);
  const NOT_HEAD = /^(be|am|is|are|was|were|been|being|have|has|had|having|do|does|did|done|doing|will|would|can|could|shall|should|may|might|must)$/;
  const heads = entries.filter((e) => ['noun', 'verb', 'adj'].includes(e.pos) && e.d < 8 && !/\s/.test(e.en) && !NOT_HEAD.test(e.en) && !/^(форма|множественное|вспомогательный)/.test(e.ru) && !results.has('colloc-gen', e.id))
    .sort((a, b) => a.d - b.d || (a.rank ?? 1e9) - (b.rank ?? 1e9)).slice(0, caps['colloc-gen'] ?? 2400);
  heads.forEach((e, i) => requests.add('colloc-gen', { key: e.id, head: e.en, pos: e.pos, ru: mainRu(e.ru), level: e.level, have: haveOf(e) }, i));
  let nExApplied = 0, nExReq = 0;
  const seenEx = new Set();
  for (const e of entries) {
    const exs = e.details.examples || [];
    for (const x of exs) {
      if (x.ru) continue;
      const r = results.get('example', x.en);
      if (r?.ru) { x.ru = r.ru; nExApplied++; continue; }
      if (r || x.en.length > 130 || seenEx.has(x.en)) continue;
      seenEx.add(x.en);
      requests.add('example', { key: x.en, en: x.en, word: e.en, wordRu: mainRu(e.ru) }, e.d + (e.rank ?? 5e4) / 1e5);
      nExReq++;
    }
    if (e.ex && !e.exRu) { const r = results.get('example', e.ex); if (r?.ru) e.exRu = r.ru; }
  }
  log(`  examples: ${nExApplied} translations applied, ${nExReq} requests (A1–B2 examples without Russian)`);

  // ---- relations, forms, gloss ----
  // Raw n-grams also contain accidental neighbours. Retain them only in the
  // source and editorial request queue, never as learner-facing phrases.
  for (const e of entries) delete e.details.collocations;
  // ---- full word pages from the LLM enrich answers (before relations: new synonyms/family feed rel.json) ----
  applyEnrich({ entries, results, log });
  const rel = buildRelations({ entries, oewn, datamuse, collocRows: rows, inDict, log });
  const forms = buildForms({ entries, en, lemmaForms, freq, inDict, corpus, log });
  const gloss = buildGloss({ entries, collocRows: rows, extra: ph.glossMap, log });
  return { phrasal: ph.phrasal, colloc: collocJson(rows), collocRows: rows, rel, forms, gloss, stats: { phrasal: ph, colloc: col.stats } };
}
