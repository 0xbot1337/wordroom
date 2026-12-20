// Merges the LLM "enrich" answers (pipeline/agent-data/results/enrich-*.json, requests by src/enrich-requests.js)
// into word details. Fills what is missing and adds to lists; it never replaces a translation a source already gave.
//   senses[i].ru      — Russian for senses that have none
//   senses[i].ex      — an example (en + ru) for senses that have none; translates an untranslated sense example
//   examples          — new translated examples (src "llm"), up to MAX_EXAMPLES in total
//   synonyms/antonyms/family — strings merged (sources first), relRu: { en: ru } for every listed word
//   soundalike/similar — [{ en, ru, note }] words that sound alike / are easily confused in meaning
//   coll              — more collocations [{ en, ru }]
//   tip               — a short Russian usage tip
export const MAX_EXAMPLES = 10;
export const LIST_MAX = { synonyms: 10, antonyms: 6, family: 10 };
const MAX_COLL = 16;

const clean = (s) => (typeof s === 'string' ? s.replace(/́/g, '').replace(/\s+/g, ' ').trim() : '');
const low = (s) => clean(s).toLowerCase();
const okRu = (s) => /[а-яё]/i.test(s);

export function applyEnrich({ entries, results, log = () => {} }) {
  const st = { words: 0, skipped: 0, senseRu: 0, senseEx: 0, examples: 0, syn: 0, ant: 0, fam: 0, sound: 0, similar: 0, coll: 0, tips: 0 };
  for (const e of entries) {
    const r = results.get('enrich', e.id);
    if (!r) continue;
    if (r.skip) { st.skipped++; continue; }
    st.words++;
    const d = e.details;
    const self = low(e.en);
    // senses
    (d.senses || []).forEach((s, i) => {
      const a = r.senses?.[i];
      if (!a) return;
      const ru = clean(a.ru);
      if (!s.ru && ru && okRu(ru)) { s.ru = ru; st.senseRu++; }
      const ex = clean(a.ex), exRu = clean(a.exRu);
      if (ex && exRu && okRu(exRu)) {
        if (!s.ex?.length) { s.ex = [{ en: ex, ru: exRu }]; st.senseEx++; }
        else if (!s.ex[0].ru && low(s.ex[0].en) === low(ex)) s.ex[0].ru = exRu;
      }
    });
    // examples
    const exs = d.examples ? d.examples.slice() : [];
    const seenEx = new Set(exs.map((x) => low(x.en)));
    for (const x of r.examples || []) {
      if (exs.length >= MAX_EXAMPLES) break;
      const en = clean(x.en), ru = clean(x.ru);
      if (!en || !ru || !okRu(ru) || seenEx.has(low(en))) continue;
      seenEx.add(low(en));
      exs.push({ en, ru, src: 'llm' });
      st.examples++;
    }
    if (exs.length) d.examples = exs;
    // relation lists + Russian for every listed word
    const relRu = { ...(d.relRu || {}) };
    for (const [field, key] of [['synonyms', 'syn'], ['antonyms', 'ant'], ['family', 'fam']]) {
      const cur = (d[field] || []).slice();
      const seen = new Set(cur.map(low));
      for (const x of r[field] || []) {
        const en = clean(x.en), ru = clean(x.ru);
        if (!en || low(en) === self) continue;
        if (ru && okRu(ru)) relRu[en] = relRu[en] || ru;
        if (seen.has(low(en)) || cur.length >= LIST_MAX[field]) continue;
        seen.add(low(en));
        cur.push(en);
        st[key]++;
      }
      if (cur.length) d[field] = cur.slice(0, LIST_MAX[field]);
    }
    if (Object.keys(relRu).length) d.relRu = relRu;
    // sound-alikes and easily confused words
    for (const [field, key] of [['soundalike', 'sound'], ['similar', 'similar']]) {
      const out = [];
      const seen = new Set();
      for (const x of r[field] || []) {
        const en = clean(x.en), ru = clean(x.ru), note = clean(x.note);
        if (!en || !ru || !okRu(ru) || low(en) === self || seen.has(low(en))) continue;
        seen.add(low(en));
        out.push(note ? { en, ru, note } : { en, ru });
      }
      if (out.length) { d[field] = out.slice(0, 5); st[key] += out.length; }
    }
    // collocations
    const coll = (d.coll || []).slice();
    const seenC = new Set(coll.map((c) => low(c.en)));
    for (const x of r.coll || []) {
      if (coll.length >= MAX_COLL) break;
      const en = clean(x.en), ru = clean(x.ru);
      if (!en || !ru || !okRu(ru) || seenC.has(low(en))) continue;
      seenC.add(low(en));
      coll.push({ en, ru });
      st.coll++;
    }
    if (coll.length) d.coll = coll;
    const tip = clean(r.tip);
    if (tip && okRu(tip)) { d.tip = tip; st.tips++; }
    if (!d.srcs?.includes('llm')) d.srcs = [...(d.srcs || []), 'llm'];
  }
  log(`  enrich: ${JSON.stringify(st)}`);
  return st;
}
