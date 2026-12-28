// Examples a school student should not meet. The open sentence corpora are not moderated: next to «Two oversize bags»
// they hold obscene, hateful and political lines. Two filters: words that never fit, and the sentences read and
// rejected by hand (pipeline/unsuitable.json). Written examples (src "llm", "wordroom") are neutral even for words
// such as «condom» or «rape», so the word filter does not touch them.
import LIST from '../../unsuitable.json' with { type: 'json' };

const DROP = new Set(LIST.drop);
const OBSCENE = /\b(masturbat\w*|orgasm\w*|clit|boners?|tits|titt(y|ies)|boobs?|bullshit|(ass|arse)(holes?|es)?|fuck\w*|motherfuck\w*|shit\w*|bitch\w*|whores?|sluts?|piss(ed|ing|es)?|crap|horny|porn\w*|half-retard|negro(es)?|nigg\w*|faggots?|fags?|cunts?|wank\w*|blowjobs?)\b/i;
const UNFIT = /\b(farts?|farted|farting|retards?|rap(e|es|ed|ing|ists?)|panties|cleavage|spank\w*|breasts|nipples?|genitals?|erections?|condoms?|penis\w*|vagina\w*|semen|prostitut\w*|brothels?|pimps?|erotic\w*|virginity|sex with|(have|has|had|having) sex|(make|makes|made|making) love|sexual (partners?|slavery|advances|acts?)|trump's|(donald|president) trump|putin\w*|biden|zelensk\w*|lukashenk\w*|crimea\w*|donbass?|isis|hamas|zionis\w*)\b/i;

/** A sentence of an open source that is not shown, whatever the headword. */
export const unsuitable = (en) => DROP.has(en) || OBSCENE.test(en) || UNFIT.test(en);
const written = (x) => x.src === 'llm' || x.src === 'wordroom';
const rejected = (x) => (written(x) ? DROP.has(x.en) || OBSCENE.test(x.en) : unsuitable(x.en));
const words = (s) => s.split(/\s+/).length;
const stems = (s) => (s.toLowerCase().replace(/ё/g, 'е').match(/[а-я]{3,}/g) ?? []).map((w) => w.slice(0, Math.max(3, Math.min(5, w.length - 2))));
/** The Russian sentence holds a word of the translation, in any form. */
export const agrees = (ru, sentence) => { const have = ' ' + sentence.toLowerCase().replace(/ё/g, 'е').replace(/[^а-я]+/g, ' '); return stems(ru).some((s) => have.includes(' ' + s)); };

/** Cleans the finished entries and the rows of collocations; picks a new card example where the old one is gone. */
export function sweepExamples(entries, colloc = null, log = () => {}) {
  const st = { examples: 0, defs: 0, senses: 0, cards: 0, filled: 0, better: 0, colloc: 0, replaced: 0 };
  for (const e of entries) {
    const d = e.details ?? {};
    if (d.examples) {
      const kept = d.examples.filter((x) => !rejected(x));
      st.examples += d.examples.length - kept.length;
      if (kept.length) d.examples = kept; else delete d.examples;
    }
    const gone = Object.hasOwn(LIST.senses, e.en) ? LIST.senses[e.en] : null;
    if (gone && d.senses?.length > 1) {
      const kept = d.senses.filter((s) => !gone.some((start) => s.def?.startsWith(start)));
      if (kept.length) { st.defs += d.senses.length - kept.length; d.senses = kept; }
    }
    for (const s of d.senses ?? []) {
      if (!s.ex) continue;
      const kept = s.ex.flatMap((x) => {
        if (Object.hasOwn(LIST.replace, x.en)) { st.replaced++; return [{ ...LIST.replace[x.en] }]; }
        if (!DROP.has(x.en) && !OBSCENE.test(x.en)) return [x];
        st.senses++;
        return [];
      });
      if (kept.length) s.ex = kept; else delete s.ex;
    }
    if (e.ex && unsuitable(e.ex)) { st.cards++; delete e.ex; delete e.exRu; }
    // The card shows one translated sentence with the meaning the card teaches. Original words keep their chosen one.
    const own = e.ex && e.exRu, shows = own && agrees(e.ru ?? '', e.exRu);
    if (!own || (!shows && e.lsrc !== 'wordroom')) {
      const good = [...(d.examples ?? []), ...(d.senses ?? []).flatMap((s) => s.ex ?? [])].filter((x) => x.ru && x.en.length <= 110 && words(x.en) >= 4);
      const next = good.find((x) => agrees(e.ru ?? '', x.ru)) ?? (own ? null : good[0]);
      if (next) { e.ex = next.en; e.exRu = next.ru; st[own ? 'better' : 'filled']++; }
    }
  }
  if (colloc) {
    const ex = colloc.fields.indexOf('ex'), exRu = colloc.fields.indexOf('exRu');
    for (const r of colloc.rows) {
      if (!r[ex] || !(DROP.has(r[ex]) || OBSCENE.test(r[ex]))) continue;
      const other = LIST.colloc[r[ex]]; // without one the validator stops the build: a collocation needs an example
      r[ex] = other?.en ?? '';
      r[exRu] = other?.ru ?? '';
      st.colloc++;
    }
  }
  log(`  unsuitable examples removed: ${JSON.stringify(st)}`);
  return st;
}
