// Turns the legacy Wordroom words into pipeline entries (contract shape, before enrichment).
import { loadLegacy, effectiveLegacyWord, legacyForms, legacyExamples, pickCardExample, legacyPos, relList } from './legacy.js';

export function legacyEntries(L = loadLegacy()) {
  const entries = [];
  L.words.forEach((w, order) => {
    const ew = effectiveLegacyWord(w, L.lexicon);
    const lex = L.lexicon[w.id] || {};
    const pos = legacyPos(ew);
    const examples = legacyExamples(ew, lex);
    const card = pickCardExample(w, examples);
    const firstRu = examples.find((e) => e.ru);
    const details = {};
    if (lex.ipa?.length) details.ipa = { us: lex.ipa[0] };
    details.senses = [{ pos, ru: ew.ru, ...(firstRu ? { ex: [{ en: firstRu.en, ru: firstRu.ru }] } : {}) }];
    if (examples.length) details.examples = examples.slice(0, 6);
    const syn = relList(lex.synonyms, 6, ew.en);
    const ant = relList(lex.antonyms, 4, ew.en);
    const fam = relList(lex.family, 8, ew.en);
    const col = relList(lex.collocations, 8, ew.en);
    if (syn.length) details.synonyms = syn;
    if (ant.length) details.antonyms = ant;
    if (fam.length) details.family = fam;
    if (col.length) details.collocations = col;
    if (lex.confusing) details.confusing = lex.confusing;
    if (lex.register?.length) details.register = lex.register;
    const forms = legacyForms(lex);
    if (forms) details.forms = forms;
    details.srcs = ['wordroom', ...(examples.some((e) => e.src === 'tatoeba') ? ['tatoeba'] : [])];
    entries.push({
      id: w.id, en: ew.en, level: w.level, lsrc: 'wordroom', pos, ru: ew.ru,
      ipa: lex.ipa?.[0] || '', topic: w.topic, audio: L.audio.byId[w.id],
      ex: card.ex, exRu: card.exRu, variants: w.variants, details, order, legacy: true,
    });
  });
  return entries;
}

// Edges between entries from their relation lists (lemma strings resolved to entry ids).
export function relationEdges(entries, resolve) {
  const out = [];
  for (const e of entries) {
    const d = e.details || {};
    for (const [field, type] of [['synonyms', 'synonym'], ['antonyms', 'antonym'], ['family', 'family'], ['hypernyms', 'hypernym'], ['related', 'related']]) {
      for (const lemma of d[field] || []) {
        const t = resolve(lemma);
        if (t && t !== e.id) out.push([e.id, t, type]);
      }
    }
  }
  return out;
}
