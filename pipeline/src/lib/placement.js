// placement.json (ARCHITECTURE.md §2.8): list words with Russian distractors + English-looking non-words.
import { LEVELS, rng } from './util.js';
import { FINE_LEVELS } from './fine.js';

const mainRu = (ru) => ru.split(';')[0].trim();
const stems = (s) => s.toLowerCase().replace(/ё/g, 'е').split(/[^а-яa-z]+/).filter((w) => w.length >= 3).map((w) => w.slice(0, 4));

const RU_SHAPE = {
  verb: /(ть|ти|чь)(ся|сь)?$/,
  adj: /(ый|ий|ой|ая|яя|ое|ее|ые|ие)$/,
  noun: /[а-яё]$/,
  adv: /[а-яё]$/,
};
const VERBISH = /(ать|ять|еть|ить|уть|ыть|оть|ться|чь|ти)(ся)?$/;
function goodItem(e) {
  if (e.lsrc === 'freq' || e.rank == null || !RU_SHAPE[e.pos]) return false;
  if (!/^[a-z][a-z-]*$/.test(e.en) || e.en.length < 3) return false; // single lowercase content words only
  const r = mainRu(e.ru);
  if (r.length < 2 || r.length > 24 || /[()]/.test(r) || /[a-z]/i.test(r)) return false;
  const w0 = r.split(' ')[0];
  // a noun or adverb answer must not look like a verb or an adjective (legacy cry n. = «плакать»)
  if ((e.pos === 'noun' || e.pos === 'adv') && (VERBISH.test(w0) || (e.pos === 'noun' && /(ый|ий|ой|ая|яя|ое|ее)$/.test(w0) && !/ /.test(r)))) return false;
  return RU_SHAPE[e.pos].test(w0) || (e.pos !== 'verb' && e.pos !== 'adj');
}

// v3 (spec §1.6): items carry d and fine; at least `perBand` items in each of the 12 fine bands (list words first,
// then reliably translated frequency words), pseudowords ≥ 200, optional colloc / phrasal item lists.
export function buildPlacementV3(byLevel, knownForms, { perBand = 45, pseudoCount = 240, seed = 2026, ruOk = () => true, collocRows = [], phrasal = [], exclude = new Set() } = {}) {
  const rand = rng(seed);
  const all = LEVELS.flatMap((l) => byLevel[l]).filter((e) => e.fine && goodShape(e) && !exclude.has(e.en.toLowerCase()));
  const listed = (e) => e.lsrc !== 'freq';
  const strict = all.filter((e) => listed(e) && goodItem(e));
  const lenient = all.filter((e) => !listed(e) && e.rank != null && e.ruPath === 'scored' && goodItemShape(e));
  const pool = [...strict, ...lenient];
  const items = [];
  for (const f of FINE_LEVELS) {
    let cands = strict.filter((e) => e.fine === f);
    if (cands.length < perBand) cands = pool.filter((e) => e.fine === f);
    if (!cands.length) continue;
    const n = Math.min(perBand, cands.length);
    const step = cands.length / n;
    const near = pool.filter((d) => ruOk(mainRu(d.ru)));
    for (let k = 0; k < n; k++) {
      const e = cands[Math.floor(k * step + rand() * step * 0.999)] || cands[Math.floor(k * step)];
      const picked = pickDistractors(e, near, rand);
      if (!picked) continue;
      items.push({ id: e.id, en: e.en, level: e.level, fine: e.fine, d: e.d, rank: e.rank, ru: mainRu(e.ru), distractors: picked });
    }
  }
  items.sort((a, b) => a.d - b.d || (a.rank ?? 1e9) - (b.rank ?? 1e9));
  const out = { items, pseudo: makePseudo(knownForms, pseudoCount, seed) };
  const mk = (list, label) => {
    const res = [];
    const pickN = Math.min(60, list.length);
    const step = list.length / Math.max(1, pickN);
    for (let k = 0; k < pickN; k++) {
      const x = list[Math.floor(k * step + rand() * step * 0.999)] || list[Math.floor(k * step)];
      const near = list.filter((y) => y !== x && Math.abs(y.d - x.d) <= 2.5 && stems(y.ru).every((s) => !stems(x.ru).includes(s)));
      const picked = [];
      for (let t = 0; t < 200 && picked.length < 3 && near.length; t++) { const y = near[Math.floor(rand() * near.length)]; const r = mainRu(y.ru); if (r !== mainRu(x.ru) && !picked.includes(r)) picked.push(r); }
      if (picked.length === 3) res.push({ id: x.id, en: x.en, level: x.level, fine: x.fine, d: x.d, ru: mainRu(x.ru), distractors: picked });
    }
    return res.sort((a, b) => a.d - b.d);
  };
  const cl = collocRows.filter((r) => r.d >= 4 && r.ru && !/[()]/.test(mainRu(r.ru)) && mainRu(r.ru).length <= 36);
  if (cl.length >= 20) out.colloc = mk(cl);
  const pl = phrasal.filter((p) => p.d >= 4 && p.ru && mainRu(p.ru).length <= 36 && !/[()]/.test(mainRu(p.ru)));
  if (pl.length >= 20) out.phrasal = mk(pl);
  return out;
}
const goodShape = (e) => RU_SHAPE[e.pos] && /^[a-z][a-z-]*$/.test(e.en) && e.en.length >= 3 && e.rank != null && !!e.ru;
function goodItemShape(e) {
  const r = mainRu(e.ru);
  if (r.length < 2 || r.length > 24 || /[()]/.test(r) || /[a-z]/i.test(r)) return false;
  const w0 = r.split(' ')[0];
  if ((e.pos === 'noun' || e.pos === 'adv') && VERBISH.test(w0)) return false;
  return RU_SHAPE[e.pos].test(w0) || (e.pos !== 'verb' && e.pos !== 'adj');
}
function pickDistractors(e, pool, rand) {
  const answer = mainRu(e.ru);
  const own = new Set(stems(e.ru));
  const allRu = new Set(e.ru.split(';').map((s) => s.trim()));
  const near = pool.filter((d) => d.pos === e.pos && d.id !== e.id && Math.abs(d.d - e.d) <= 2);
  const picked = [];
  const used = new Set(own);
  for (let tries = 0; picked.length < 3 && tries < 400 && near.length; tries++) {
    const d = near[Math.floor(rand() * near.length)];
    const r = mainRu(d.ru);
    if (allRu.has(r) || picked.includes(r) || r === answer) continue;
    if (stems(d.ru).some((s) => used.has(s))) continue;
    picked.push(r);
    for (const s of stems(r)) used.add(s);
  }
  return picked.length === 3 ? picked : null;
}

export function buildPlacement(byLevel, knownForms, { perLevel = 60, pseudoCount = 80, seed = 2026, ruOk = () => true } = {}) {
  const rand = rng(seed);
  const items = [];
  for (let li = 0; li < LEVELS.length; li++) {
    const L = LEVELS[li];
    const cands = byLevel[L].filter(goodItem);
    if (!cands.length) continue;
    // distractor pool: same POS, same level band (this level and its neighbours)
    const band = LEVELS.slice(Math.max(0, li - 1), li + 2).flatMap((l) => byLevel[l].filter((d) => goodItem(d) && ruOk(mainRu(d.ru))));
    const step = cands.length / Math.min(perLevel, cands.length);
    for (let k = 0; k < Math.min(perLevel, cands.length); k++) {
      const e = cands[Math.floor(k * step + rand() * step * 0.999)] || cands[Math.floor(k * step)];
      const answer = mainRu(e.ru);
      const own = new Set([...stems(e.ru)]);
      const allRu = new Set(e.ru.split(';').map((s) => s.trim()));
      const pool = band.filter((d) => d.pos === e.pos && d.id !== e.id && d.en !== e.en);
      const picked = [];
      const used = new Set(own);
      for (let tries = 0; picked.length < 3 && tries < 400; tries++) {
        const d = pool[Math.floor(rand() * pool.length)];
        if (!d) break;
        const r = mainRu(d.ru);
        if (allRu.has(r) || picked.includes(r) || r === answer) continue;
        const st = stems(d.ru);
        if (st.some((s) => used.has(s))) continue;
        picked.push(r);
        for (const s of stems(r)) used.add(s);
      }
      if (picked.length < 3) continue;
      items.push({ id: e.id, en: e.en, level: L, rank: e.rank, ru: answer, distractors: picked });
    }
  }
  return { items, pseudo: makePseudo(knownForms, pseudoCount, seed) };
}

const ONSETS = ['b', 'bl', 'br', 'c', 'cl', 'cr', 'd', 'dr', 'f', 'fl', 'fr', 'g', 'gl', 'gr', 'h', 'j', 'k', 'l', 'm', 'n', 'p', 'pl', 'pr', 'r', 's', 'sc', 'sk', 'sl', 'sm', 'sn', 'sp', 'st', 'str', 'sw', 't', 'tr', 'tw', 'v', 'w', 'z', 'th', 'sh', 'ch', 'gr', 'qu'];
const NUCLEI = ['a', 'e', 'i', 'o', 'u', 'a', 'e', 'i', 'o', 'u', 'ai', 'ea', 'ee', 'oo', 'oa'];
const CODAS = ['b', 'ck', 'd', 'ft', 'g', 'll', 'm', 'mp', 'n', 'nd', 'nk', 'nt', 'p', 'rk', 'rn', 'rt', 'sh', 'sk', 'st', 't', 'th', 'x', 'ss', 'ff', 'lt', 'rd', 'nch', 'tch'];
const ENDINGS = ['le', 'er', 'ish', 'et', 'en', 'ous', 'ment', 'y', 'ant', 'ure', 'ness', 'ate', 'ive', 'al'];

// one edit away from a real word (freanch ~ french, flean ~ clean) is too confusing for a vocabulary test
function nearKnown(w, known) {
  for (let i = 0; i < w.length; i++) {
    if (known(w.slice(0, i) + w.slice(i + 1))) return true;
    for (let c = 97; c <= 122; c++) { const v = w.slice(0, i) + String.fromCharCode(c) + w.slice(i + 1); if (v !== w && known(v)) return true; }
  }
  return false;
}

export function makePseudo(knownForms, count = 80, seed = 2026) {
  const rand = rng(seed + 1);
  const pick = (a) => a[Math.floor(rand() * a.length)];
  const out = new Set();
  const bad = /(.)\1\1|ii|uu|yy|aa|q(?!u)|[aeiouy]{3}|sex|ass|fuck|shit|cunt|dick|nig|fag|cum|tit|piss|cock|slut|hor|rap/;
  for (let tries = 0; out.size < count && tries < 200000; tries++) {
    let w, base = null;
    const shape = rand();
    if (shape < 0.4) w = pick(ONSETS) + pick(NUCLEI) + pick(CODAS);
    else if (shape < 0.75) { base = pick(ONSETS) + pick(NUCLEI) + pick(CODAS); w = base + pick(ENDINGS); if (/[bcdfghjklmnpqrstvwxz]{3}/.test(w)) continue; }
    else w = pick(ONSETS) + pick(NUCLEI) + pick(['b', 'd', 'g', 'l', 'm', 'n', 'p', 'r', 't', 'v']) + pick(NUCLEI) + pick(CODAS);
    if (w.length < 4 || w.length > 9 || bad.test(w)) continue;
    if (knownForms(w) || (base && knownForms(base)) || nearKnown(w, knownForms)) continue;
    out.add(w);
  }
  return [...out].sort();
}
