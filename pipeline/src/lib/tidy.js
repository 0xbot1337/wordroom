// Repairs of patterns found when teachers read random finished entries (audit of 26 December 2026).
// Runs on the finished entries, before sweepExamples picks a card example.
import FIXES from '../../corrections.json' with { type: 'json' };
// English example -> its Russian after an editor's check (null: the example is not shown)
import EXAMPLE_RU from '../../example-ru.json' with { type: 'json' };

// Collocations cut out of a sentence keep its past tense or lose their verb.
const COLL = { 'into account': 'take into account', 'into trouble': 'get into trouble' };
const BASE = { lost: 'lose', left: 'leave', broke: 'break', paid: 'pay', stepped: 'step', took: 'take', made: 'make', gave: 'give', got: 'get', went: 'go', came: 'come', told: 'tell', kept: 'keep', held: 'hold', pulled: 'pull', spent: 'spend', caught: 'catch', won: 'win', fell: 'fall', sent: 'send' };
const INFINITIVE = /^[а-яё-]+(ть|ться|ти|тись|чь)(?=\s|$|;)/;
export function wholeColloc(en, ru) {
  if (COLL[en]) return COLL[en];
  const [first, ...rest] = en.split(' ');
  return Object.hasOwn(BASE, first) && rest.length && INFINITIVE.test(ru) ? [BASE[first], ...rest].join(' ') : en;
}

// Examples that came with a wrong or archaic form: «dung» is not a form of ding.
const MISREAD = { sup: /\bsoup/i, sling: /\bslang/i, sync: /\bs[au]nk\b/i, bid: /\bbad\b/i, ding: /\bdung\b/i, stave: /\bstoves?\b/i, rive: /\brifts?\b/i,
  flay: /\bflew\b/i, wend: /\bwent\b/i, stamen: /\bstamina\b/i, autistic: /\bartistic/i, opus: /\boperas?\b/i, sow: /\bswine\b/i };

const OBJECT = '(?:the|his|her|him|me|us|them|my|your|their|our|its|a|an)';
const PASSIVE = "(?<!\\b(?:be|is|are|was|were|been|being|am|feel|feels|felt|get|gets|got|very|so|too|more|most|the|a|an|and|look|looks|looked|seem|seems|seemed) )";
/** «The budget constrained the team» does not show the adjective constrained. */
const activeVerb = (word) => new RegExp(PASSIVE + '\\b' + word + ' ' + OBJECT + '\\b', 'i');

const ruText = (s) => s
  .replace(/(^|[\s(«])([сС])(?= «?(?:школьн|зв[её]зд|звонк|звук|звер|штанг|шкаф|страхов|всеми|всем\b|мной))/g, '$1$2о')
  .replace(/(\S) [-–] (?=\S)/g, '$1 — ');

const low = (s) => s.toLowerCase();
const own = (o, k) => (o && Object.hasOwn(o, k) ? o[k] : undefined);

/** corrections.json on one entry; `used` collects the corrections that found their text. */
export function correct(e, fixes = FIXES, used = new Set(), checked = EXAMPLE_RU) {
  const d = e.details ?? {};
  const f = own(fixes.entries, e.id);
  const ipa = own(fixes.ipa, e.en);
  if (ipa) { d.ipa = typeof ipa === 'string' ? { uk: ipa, us: ipa } : { ...ipa }; e.ipa = d.ipa.us; used.add('ipa ' + e.en); }
  const example = (x) => {
    const mine = own(f?.ex, x.en), all = own(fixes.ru, x.ru);
    if (mine !== undefined) { used.add(`${e.id} ${x.en}`); return mine === null ? null : typeof mine === 'string' ? { ...x, ru: mine } : { ...mine }; }
    if (all !== undefined) { used.add('ru ' + x.ru); return all === null ? null : { ...x, ru: all }; }
    const read = own(checked, x.en.replace(/\s+/g, ' ').trim());
    if (read !== undefined) return read === null ? null : { ...x, ru: read };
    return x;
  };
  const list = (o, k) => { const kept = o[k]?.map(example).filter(Boolean); if (kept?.length) o[k] = kept; else delete o[k]; };
  list(d, 'examples');
  for (const s of d.senses ?? []) list(s, 'ex');
  if (e.ex) {
    const next = example({ en: e.ex, ru: e.exRu }) ?? d.examples?.find((x) => x.ru);
    if (next) { e.ex = next.en; e.exRu = next.ru; } else { delete e.ex; delete e.exRu; }
  }
  if (!f) return;
  if (f.coll && d.coll) d.coll = d.coll.flatMap((c) => {
    const to = own(f.coll, c.en);
    if (to === undefined) return [c];
    used.add(`${e.id} ${c.en}`);
    return to === null ? [] : typeof to === 'string' ? [{ ...c, ru: to }] : [{ ...to }];
  });
  for (const w of f.without ?? []) for (const k of ['synonyms', 'antonyms', 'family']) if (d[k]?.includes(w)) {
    used.add(`${e.id} ${w}`);
    d[k] = d[k].filter((x) => x !== w);
    if (!d[k].length) delete d[k];
  }
  for (const [old, to] of f.text ?? []) {
    const put = (o, k) => { if (o[k]?.includes(old)) { o[k] = o[k].replace(old, () => to); used.add(`${e.id} ${old}`); } };
    put(d, 'tip');
    for (const s of d.senses ?? []) put(s, 'ru');
    for (const x of [...(d.soundalike ?? []), ...(d.similar ?? [])]) put(x, 'note');
  }
}
export function tidyEntries(entries, colloc = null, log = () => {}) {
  const st = { misread: 0, active: 0, twice: 0, coll: 0, ru: 0 };
  const fixRu = (o, k) => { const v = o[k] && ruText(o[k]); if (v && v !== o[k]) { o[k] = v; st.ru++; } };
  const used = new Set();
  for (const e of entries) {
    correct(e, FIXES, used);
    const d = e.details ?? {};
    const wrong = [];
    if (Object.hasOwn(MISREAD, e.en)) wrong.push(['misread', MISREAD[e.en]]);
    if (/^[a-z]{3,}ed$/.test(e.en) && e.pos === 'adj' && !(d.senses ?? []).some((s) => /^v/.test(s.pos ?? ''))) wrong.push(['active', activeVerb(e.en)]);
    for (const [name, re] of wrong) {
      const bad = (x) => re.test(x.en) && (name === 'active' || !new RegExp(`\\b${e.en}`, 'i').test(x.en));
      const kept = (d.examples ?? []).filter((x) => !bad(x));
      if (name === 'active' && kept.filter((x) => x.ru).length < 2) continue;
      st[name] += (d.examples?.length ?? 0) - kept.length;
      if (kept.length) d.examples = kept; else delete d.examples;
      if (e.ex && bad({ en: e.ex })) { const next = kept.find((x) => x.ru); e.ex = next?.en; e.exRu = next?.ru; if (!next) { delete e.ex; delete e.exRu; } }
    }
    // the same sentence under a sense and again in the list of examples: once is enough
    const inSenses = new Map((d.senses ?? []).flatMap((s) => s.ex ?? []).map((x) => [low(x.en), x]));
    if (d.examples) {
      const kept = [];
      let left = d.examples.length;
      for (const x of d.examples) {
        const twin = inSenses.get(low(x.en));
        if (twin && !twin.ru && x.ru) twin.ru = x.ru;
        if (twin && !x.ru && twin.ru) x.ru = twin.ru;
        if (twin && left > 3 && x.en !== e.ex) { left--; st.twice++; continue; }
        kept.push(x);
      }
      d.examples = kept;
    }
    if (d.coll) {
      const seen = new Set(d.coll.map((c) => low(c.en)));
      d.coll = d.coll.filter((c) => {
        const en = wholeColloc(c.en, c.ru);
        if (en === c.en) return true;
        st.coll++;
        if (seen.has(low(en))) return false;
        seen.add(low(en));
        c.en = en;
        return true;
      });
    }
    fixRu(e, 'exRu');
    fixRu(d, 'tip');
    for (const x of [...(d.examples ?? []), ...(d.senses ?? []).flatMap((s) => s.ex ?? []), ...(d.coll ?? [])]) fixRu(x, 'ru');
    for (const x of [...(d.soundalike ?? []), ...(d.similar ?? [])]) fixRu(x, 'note');
  }
  if (colloc) {
    const f = Object.fromEntries(colloc.fields.map((name, i) => [name, i]));
    for (const r of colloc.rows) {
      const en = wholeColloc(r[f.en], r[f.ru]);
      if (en !== r[f.en]) { r[f.en] = en; st.coll++; }
      const ex = !r[f.ex] && own(FIXES.collocEx, r[f.id]);
      if (ex) { r[f.ex] = ex.en; r[f.exRu] = ex.ru; }
      fixRu(r, f.exRu);
    }
  }
  const all = [...Object.keys(FIXES.ipa).map((w) => 'ipa ' + w), ...Object.keys(FIXES.ru).map((x) => 'ru ' + x),
    ...Object.entries(FIXES.entries).flatMap(([id, f]) => [...Object.keys(f.ex ?? {}), ...Object.keys(f.coll ?? {}), ...(f.without ?? []), ...(f.text ?? []).map((x) => x[0])].map((x) => `${id} ${x}`))];
  const idle = all.filter((x) => !used.has(x));
  log(`  tidied: ${JSON.stringify(st)}, corrections: ${used.size}, without their text: ${idle.length}${idle.length ? ' (' + idle.slice(0, 40).join(' | ') + ')' : ''}`);
  return st;
}
