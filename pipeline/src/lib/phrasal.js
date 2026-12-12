// Phrasal verbs (spec/v3-plan.md §1.2): the 297 Wordroom 1 entries stay unchanged (id and content); new candidates come
// from English Wiktionary phrasal-verb-shaped entries, ranked by their frequency in the whole Tatoeba English corpus
// (inflected verb + particle, also separated: "turn it off"); the LLM `phrasal` answers annotate them.
import { cleanMarkup, isSensitive, mentionsTomMary } from './util.js';
import { senseOk } from './sources-load.js';
import { extraVerbs } from './expansion.js';
import { LEVEL_CODES } from './agent.js';
import { comboD, fineOf, groupOf } from './fine.js';

const TRUE = new Set('up down out off on over away back through about around along across apart ahead aside together in forward'.split(' '));
const SEPARABLE_PROBE = new Set('up down out off on over away back through around apart aside together about along across'.split(' '));
const PREP = new Set('into onto after for with at from'.split(' '));
const VULGAR = /\b(jerk|screw|fuck|suck|piss|crap|shit|wank|bang|hump|nail|knock up|blow off|beat off|get off|cum)\b/;
const AUX = new Set('be am is are was were been being will would can could shall should may might must'.split(' '));
const OBJ_START = new Set('me you him her it us them this that these those something someone somebody a an the my your his our their some any another one'.split(' '));
const DET = new Set('a an the my your his her our their this that some any another'.split(' '));
const PARTICLE_GROUP = { up: 'p:UP', down: 'p:DOWN', off: 'p:OFF', on: 'p:ON', out: 'p:OUT', in: 'p:IN', over: 'p:OVER', away: 'p:AWAY', back: 'p:BACK', through: 'p:THROUGH', about: 'p:ABOUT', around: 'p:ABOUT' };
const GRAMMAR = {
  true: 'Разделяемый. Дополнение можно поставить до или после частицы. Местоимение ставится перед ней.',
  false: 'Неразделяемый. Дополнение ставится после всей конструкции.',
  both: 'Зависит от значения. Сравни порядок слов в сочетаниях: частица может оставаться рядом с глаголом или стоять после прямого дополнения.',
  none: 'Без прямого дополнения в этом значении. Глагол и частица остаются вместе.',
};

export const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const cut = (t, n) => (t.length <= n ? t : t.slice(0, t.lastIndexOf(' ', n - 1)).replace(/[,;:\s(]+$/, '') + '…');

// weight of a candidate by its shape: true particles 1, "in"/"on" 0.5 (live in, depend on), prepositions 0.25
function shapeWeight(t) {
  if (t.length === 2) {
    const p = t[1];
    if (TRUE.has(p)) return p === 'in' ? 0.25 : p === 'on' || p === 'about' ? 0.4 : 1; // live in, depend on, talk about: mostly literal
    if (PREP.has(p)) return 0.2;
    return 0;
  }
  if (!TRUE.has(t[1])) return 0;
  const p = t[2];
  if (['with', 'for', 'of', 'on', 'from', 'at', 'about'].includes(p)) return 1;
  if (p === 'to') return t[1] === 'forward' ? 1 : 0.35;
  return TRUE.has(p) ? 0.6 : 0;
}

// -> [{w, verb, particle, c, sep, score, ex: [sentence indices]}] sorted by score (best first)
export function phrasalCandidates({ en, corpus, lemmaForms, lemmatization, log = () => {} }) {
  const isVerb = (t) => (en.byWord.get(t) || []).some((r) => r.P === 'verb' && r.s.some(senseOk));
  const cands = new Map();
  for (const [w, recs] of en.byWord) {
    if (!/^[a-z]+( [a-z]+){1,2}$/.test(w)) continue;
    const t = w.split(' ');
    if (AUX.has(t[0]) || !(shapeWeight(t) > 0)) continue;
    if (!recs.some((r) => r.P === 'verb' && r.s.some(senseOk))) continue;
    if (!isVerb(t[0])) continue;
    cands.set(w, { w, verb: t[0], particle: t[t.length === 2 ? 1 : TRUE.has(t[1]) ? 1 : 2], c: 0, sep: 0, wt: shapeWeight(t), ex: [] });
  }
  const formsOf = (v) => {
    const s = new Set([v, ...(lemmaForms.get(v) || [])]);
    for (const r of en.byWord.get(v) || []) for (const [f] of r.f || []) if (!/\s/.test(f)) s.add(f.toLowerCase());
    return s;
  };
  const surf = new Map();
  const verbForms = new Map(); // form -> Set(second tokens)
  const fcache = new Map();
  for (const c of cands.values()) {
    if (!fcache.has(c.verb)) fcache.set(c.verb, formsOf(c.verb));
    const t = c.w.split(' ');
    for (const f of fcache.get(c.verb)) {
      const k = [f, ...t.slice(1)].join(' ');
      if (!surf.has(k)) surf.set(k, c.w);
      if (!verbForms.has(f)) verbForms.set(f, new Set());
      verbForms.get(f).add(t[1]);
    }
  }
  const { toks, starts, words } = corpus;
  for (let i = 0; i < corpus.sents.length; i++) {
    const a = starts[i], b = starts[i + 1];
    for (let k = a; k < b; k++) {
      const f = words[toks[k]];
      const parts = verbForms.get(f);
      if (!parts) continue;
      let s = f;
      for (let n = 1; n <= 2 && k + n < b; n++) {
        s += ' ' + words[toks[k + n]];
        const w = surf.get(s);
        if (w) { const c = cands.get(w); c.c++; if (c.ex.length < 6 && corpus.sents[i].length <= 80 && corpus.sents[i].length >= 18) c.ex.push(i); }
      }
      // separated: verb + object (pronoun or determiner + noun) + particle
      if (k + 2 < b && OBJ_START.has(words[toks[k + 1]])) {
        for (let g = 1; g <= 3 && k + 1 + g < b; g++) {
          const p = words[toks[k + 1 + g]];
          if (SEPARABLE_PROBE.has(p) && parts.has(p)) { const w = surf.get(f + ' ' + p); if (w) cands.get(w).sep++; break; }
          if (g === 1 && !DET.has(words[toks[k + 1]])) break;
        }
      }
    }
  }
  const out = [...cands.values()].map((c) => ({ ...c, score: (c.c + 0.7 * c.sep) * c.wt })).filter((c) => c.score >= 3);
  out.sort((x, y) => y.score - x.score || (x.w < y.w ? -1 : 1));
  log(`  phrasal candidates: ${cands.size} shaped entries, ${out.length} with a corpus score ≥ 3`);
  return out;
}

// Frequency (weighted occurrences) → difficulty d of the combination itself
const dFromCount = (score) => {
  const L = Math.log10(score + 1);
  return L >= 3.5 ? Math.max(1.5, 2.5 - (L - 3.5) * 1.5) : 2.5 + (3.5 - L) * 2.3;
};

// Builds the merged phrasal.json object. Returns {phrasal, byEn, requested}.
export function buildPhrasal({ base, en, corpus, lemmaForms, lemmatization, results, requests, lock, inDict, ipaFor, pairByText, log = () => {}, requestCap = 900 }) {
  const cands = phrasalCandidates({ en, corpus, lemmaForms, lemmatization, log });
  const scoreOf = new Map(cands.map((c) => [c.w, c]));
  const legacy = base.entries;
  const legacyEn = new Set(legacy.map((p) => p.en.toLowerCase()));
  const groups = { particles: { ...base.groups.particles }, verbs: { ...base.groups.verbs } };
  const notes = { grammar: { ...base.notes.grammar }, senses: { ...base.notes.senses }, usage: { ...base.notes.usage } };
  const lexicon = { ...base.lexicon };
  const entries = [];
  const glossMap = {};

  const verbD = (v) => inDict(v)?.d ?? 6;
  const levelFor = (enText, llmLevel) => {
    const c = scoreOf.get(enText.toLowerCase());
    const vd = verbD(enText.split(' ')[0]);
    let d = c ? dFromCount(c.score) : 5;
    d = Math.max(d, Math.min(vd, 9));
    if (llmLevel) d = (d + 2 * LEVEL_CODES.indexOf(llmLevel) + 0.9) / 2;
    d = Math.max(1.5, Math.min(12, Math.round(d * 10) / 10));
    return { d, fine: fineOf(d), level: groupOf(d) };
  };
  const particleOf = (text) => { const t = text.toLowerCase().split(' '); return TRUE.has(t[1]) ? t[1] : t[t.length - 1]; };
  const pGroup = (text) => PARTICLE_GROUP[particleOf(text)] || 'p:OTHER';
  const verbCounts = new Map();
  const vGroupRaw = (text) => text.split(' ')[0].toUpperCase();

  // 1. Wordroom 1 entries: unchanged plus level/fine
  for (const p of legacy) {
    const { level, fine, d } = levelFor(p.en);
    entries.push({ ...p, level, fine, d });
    const wd = (en.byWord.get(p.en.toLowerCase()) || []).filter((r) => r.P === 'verb').flatMap((r) => r.s).find((x) => senseOk(x) && x.g);
    if (wd) glossMap[p.id] = cut(cleanMarkup(wd.g).replace(/\s+/g, ' '), 90);
  }
  // 2. LLM-annotated new entries (requests for the best-ranked candidates without an answer)
  let nReq = 0, nDone = 0, nNull = 0;
  const lockSec = lock['@phrasal'] || (lock['@phrasal'] = {});
  const usedIds = new Set(entries.map((e) => e.id));
  const added = [];
  for (const c of cands) {
    if (legacyEn.has(c.w)) continue;
    const res = results.get('phrasal', c.w);
    if (res) {
      if (res.ru === null) { nNull++; continue; }
      added.push({ c, res });
      nDone++;
      continue;
    }
    if (nReq >= requestCap || isSensitive(c.w, '') || VULGAR.test(c.w)) continue;
    const recs = (en.byWord.get(c.w) || []).filter((r) => r.P === 'verb');
    const senses = [];
    for (const r of recs) for (const s of r.s) {
      if (!senseOk(s) || senses.length >= 4) continue;
      const def = cut(cleanMarkup(s.g).replace(/\s+/g, ' '), 110);
      if (def && !senses.some((x) => x.def === def)) senses.push({ def, ...(s.ex?.[0] && s.ex[0].length <= 100 ? { ex: cleanMarkup(s.ex[0]) } : {}) });
    }
    const examples = c.ex.map((i) => corpus.sents[i]).filter((t) => !isSensitive(t, c.w)).sort((a, b) => (mentionsTomMary(a) - mentionsTomMary(b)) || a.length - b.length).slice(0, 2);
    requests.add('phrasal', { key: c.w, en: c.w, senses, ...(examples.length ? { examples } : {}) }, -c.score);
    nReq++;
  }
  const existing = new Set([...legacyEn, ...added.map(a => a.c.w)]);
  for (const item of extraVerbs()) {
    if (existing.has(item.c.w)) continue;
    existing.add(item.c.w);
    added.push(item);
  }
  for (const { c, res } of added) {
    let id = lockSec[c.w];
    if (!id) { id = 'pv-' + slug(c.w); let n = 2; while (usedIds.has(id)) id = `pv-${slug(c.w)}-${n++}`; lockSec[c.w] = id; }
    if (usedIds.has(id)) continue;
    usedIds.add(id);
    const { level, fine, d } = levelFor(c.w, res.level);
    const vkey = vGroupRaw(c.w);
    verbCounts.set(vkey, (verbCounts.get(vkey) || 0) + 1);
    entries.push({
      id, en: c.w, ru: res.ru, pos: 'фразовый глагол', groups: [pGroup(c.w), 'v:' + vkey],
      example: res.example, exampleRu: res.exampleRu, sentenceHint: res.senses?.[0]?.ru || res.ru.split('; ')[0], sentenceAnswer: c.w,
      level, fine, d, separable: res.separable,
    });
    notes.grammar[c.w] = [GRAMMAR[String(res.separable)] || GRAMMAR.both, ...(res.particleMeaning ? [res.particleMeaning] : [])];
    notes.senses[c.w] = (res.senses || []).map((s) => [s.ru, s.ex || '', s.exRu || '']);
    const forms = verbForms(c.w, en);
    const ex = [{ en: res.example, ru: res.exampleRu }];
    for (const i of c.ex) {
      if (ex.length >= 4) break;
      const pr = pairByText.get(corpus.sents[i]);
      if (pr && !isSensitive(pr.en, c.w) && !ex.some((x) => x.en === pr.en)) ex.push({ en: pr.en, id: pr.id, ...(pr.author ? { author: pr.author } : {}), ruId: pr.ruId, ...(pr.ruAuthor ? { authorRu: pr.ruAuthor } : {}), ru: pr.ru });
    }
    const ipa = ipaFor?.(c.w);
    lexicon[id] = { ...(ipa ? { ipa: [ipa] } : {}), forms, examples: ex };
    if (res.senses?.[0]?.def) glossMap[id] = cut(res.senses[0].def, 90);
  }
  // new verb groups for verbs with at least 5 phrasal verbs; the rest go to «Другие глаголы»
  for (const e of entries) {
    if (!e.groups[1].startsWith('v:') || legacyEn.has(e.en)) continue;
    const key = e.groups[1];
    if (groups.verbs[key]) continue;
    if ((verbCounts.get(key.slice(2)) || 0) >= 5) groups.verbs[key] = [key.slice(2), ''];
    else e.groups[1] = 'v:OTHER';
  }
  log(`  phrasal verbs: ${legacy.length} Wordroom 1 + ${added.length} annotated (${nNull} rejected by the LLM), ${nReq} requests`);
  return { phrasal: { groups, entries, notes, lexicon }, glossMap, requested: nReq, annotated: added.length };
}

// Forms table in the old lexicon format: Базовая / Past simple / Past participle / -ing / He / she / it
function verbForms(phrase, en) {
  const t = phrase.split(' ');
  const v = t[0];
  const rest = t.slice(1).join(' ');
  const recs = (en.byWord.get(v) || []).filter((r) => r.P === 'verb');
  const pick = (pred) => { for (const r of recs) for (const [f, tags] of r.f || []) if (f && f !== '-' && !/\s/.test(f) && pred(tags) && !tags.some((x) => /obsolete|archaic|dialectal|nonstandard|rare|alternative/.test(x))) return f; return null; };
  const past = pick((g) => g.includes('past') && !g.includes('participle')) || regular(v, 'ed');
  const pp = pick((g) => g.includes('past') && g.includes('participle')) || past;
  const ing = pick((g) => (g.includes('present') && g.includes('participle')) || g.includes('gerund')) || regular(v, 'ing');
  const third = pick((g) => g.includes('third-person') && g.includes('singular')) || regular(v, 's');
  return [['Базовая', phrase], ['Past simple', `${past} ${rest}`], ['Past participle', `${pp} ${rest}`], ['-ing', `${ing} ${rest}`], ['He / she / it', `${third} ${rest}`]];
}
function regular(v, kind) {
  if (kind === 's') return /(s|sh|ch|x|z|o)$/.test(v) ? v + 'es' : /[^aeiou]y$/.test(v) ? v.slice(0, -1) + 'ies' : v + 's';
  if (kind === 'ing') return /ie$/.test(v) ? v.slice(0, -2) + 'ying' : /[^e]e$/.test(v) ? v.slice(0, -1) + 'ing' : /^[^aeiou]*[aeiou][bdgmnprt]$/.test(v) && v.length <= 4 ? v + v.slice(-1) + 'ing' : v + 'ing';
  return /e$/.test(v) ? v + 'd' : /[^aeiou]y$/.test(v) ? v.slice(0, -1) + 'ied' : /^[^aeiou]*[aeiou][bdgmnprt]$/.test(v) && v.length <= 4 ? v + v.slice(-1) + 'ed' : v + 'ed';
}
export { comboD };
