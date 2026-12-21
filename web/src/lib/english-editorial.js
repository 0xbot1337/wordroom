// In-memory corrections for Wordroom's own dictionary. Apply before public
// text edits so the latter still see the fields that the learner sees.
import { needsEnglishReview } from './english-review.js';
import { starter, contrasts } from './english-starter.js';
import { phrases } from './english-phrases.js';

const focus = (id) => starter.get(id) ?? phrases.get(id);

function level(data) {
  for (const w of data.words) {
    const card = starter.get(w.id);
    if (!card) continue;
    // The source variants include contractions ("he's" for he) and chat
    // abbreviations ("grt" for great), none is a spelling of a focus word.
    Object.assign(w, card, { variants: [] });
  }
}

function details(chunk) {
  for (const [id, d] of Object.entries(chunk)) {
    for (const coll of d.coll ?? []) {
      const phrase = phrases.get(coll.id);
      if (phrase) Object.assign(coll, { ru: phrase.ru, senseId: phrase.senseId });
    }
    const card = starter.get(id);
    if (!card) continue;
    const { senseId, pos, ru, def, ex, exRu } = card;
    d.referenceSenses = d.senses;
    d.senses = [{ senseId, pos, ru, def }, ...structuredClone(contrasts.get(id) ?? [])];
    d.examples = [{ en: ex, ru: exRu, src: 'wordroom' }];
    // These are lemma-wide and can describe a different part of speech.
    delete d.synonyms;
    delete d.antonyms;
    delete d.confusing;
    delete d.register;
  }
}

function compactRows(data, colloc) {
  const { fields, rows } = data;
  const col = Object.fromEntries(fields.map((f, i) => [f, i]));
  const registry = colloc ? phrases : starter;
  for (const row of rows) {
    const card = registry.get(row[col.id]);
    if (!card) continue;
    for (const field of ['ru', 'pos', 'ex', 'exRu']) {
      if (col[field] != null && card[field] != null) row[col[field]] = card[field];
    }
    if (colloc) row[col.senseId ?? fields.length] = card.senseId;
  }
  if (colloc && col.senseId == null) fields.push('senseId');
}

function phrasal(data) {
  for (const entry of data.entries) {
    const card = phrases.get(entry.id);
    if (!card) continue;
    const { ru, senseId, ex, exRu } = card;
    Object.assign(entry, { ru, senseId, sentenceHint: ru });
    if (ex) Object.assign(entry, { example: ex, exampleRu: exRu, sentenceAnswer: entry.en });
    const lex = data.lexicon[entry.id] ??= {};
    lex.examples = [{ en: entry.example, ru: entry.exampleRu }];
    lex.referenceSenses = lex.senses;
    lex.senses = [{ senseId, ru }];
    delete lex.synonyms;
    delete lex.antonyms;
  }
}

function placement(data) {
  for (const key of ['items', 'colloc', 'phrasal']) {
    if (!data[key]) continue;
    data[key] = data[key].filter((row) => {
      if (needsEnglishReview(row.id)) return false;
      const card = focus(row.id);
      if (!card) return true;
      // Without a sentence, a question with two different focus meanings is ambiguous.
      if (card.other && phrases.get(card.other).senseId !== card.senseId) return false;
      const ru = card.ru.split(';')[0];
      if (row.distractors?.includes(ru)) return false;
      Object.assign(row, { ru, senseId: card.senseId });
      return true;
    });
  }
}

export function applyEnglish(path, data) {
  if (path.startsWith('levels/A1.')) level(data);
  else if (path.startsWith('details/')) details(data);
  else if (path.startsWith('search.')) compactRows(data, false);
  else if (path.startsWith('colloc.')) compactRows(data, true);
  else if (path.startsWith('phrasal.')) phrasal(data);
  else if (path.startsWith('placement.')) placement(data);
  else if (path.startsWith('gloss.')) {
    for (const [id, { def }] of starter) data[id] = def;
    // Glosses keyed only by the spelling (e.g. "remove" for the aircraft)
    // are unsafe on either side of the overlap.
    for (const id of phrases.keys()) delete data[id];
  } else if (path.startsWith('rel.')) {
    const syn = data.types.indexOf('syn');
    for (const id of ['A1:the', 'A1:this', 'A1:that']) {
      if (data.adj[id]) data.adj[id] = data.adj[id].filter(([type, target]) =>
        type !== syn || (id !== 'A1:the' && target !== 'A1:the'));
    }
  }
}

// A presentation order for A1. Never move a row in the actual file, where
// the offset determines the details chunk. Preserve source order after the core.
export function studyOrder(rows, idOf) {
  const byId = new Map(rows.map((row) => [idOf(row), row]));
  const out = [];
  for (const id of starter.keys()) {
    if (!needsEnglishReview(id) && byId.has(id)) out.push(byId.get(id));
  }
  for (const row of rows) {
    if (!starter.has(idOf(row)) && !needsEnglishReview(idOf(row))) out.push(row);
  }
  return out;
}
