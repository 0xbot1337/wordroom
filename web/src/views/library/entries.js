// Loads Library entries per collection (cached for the session). Dictionary words come from
// search.json; phrasal verbs and picture materials through study/adapters (one item shape);
// custom words straight from the progress store.
import { getSearch, getLevel } from '../../lib/data.js';
import { loadCollection } from '../../study/adapters.js';
import { entriesFromSearch, entriesFromItems, entryFromCustom } from './search.js';

const cache = new Map(); // collection → Promise<Entry[]>
let wordsSource = null;

/** Entry[] for 'words' | 'phrasal' | 'images'. */
export function loadEntries(c) {
  if (cache.has(c)) return cache.get(c);
  let p;
  if (c === 'words') {
    p = getSearch().then((s) => {
      wordsSource = s;
      return entriesFromSearch(s);
    });
  } else {
    p = loadCollection(c).then((col) => entriesFromItems(col.items, c === 'phrasal' ? 2e7 : 2.5e7));
  }
  p = p.catch((err) => { cache.delete(c); throw err; });
  cache.set(c, p);
  return p;
}

/** Custom words from the progress map. */
export function customEntries(progressMap) {
  const out = [];
  let i = 0;
  for (const item of progressMap.values()) {
    if (item.c === 'custom' && item.en) out.push(entryFromCustom(item, 3e7 + i++));
  }
  return out;
}

/** Collections that must be loaded for a list of progress items (favorites / difficult). */
export function collectionsFor(progressMap, pick) {
  const set = new Set();
  for (const item of progressMap.values()) if (pick(item) && item.c !== 'custom') set.add(item.c);
  return [...set];
}

/** True when search.json already carries IPA (then no level files are needed for it). */
export const searchHasIpa = () => Boolean(wordsSource?.fields?.includes('ipa'));

/** True when search.json carries fine levels (v3 data): the «Тонкий уровень» filter appears then. */
export const searchHasFine = () => Boolean(wordsSource?.fields?.includes('fine'));

/**
 * Fills `ipa` (and `audio`) of word entries from a level file. Mutates the entries of that level;
 * returns the number of entries filled.
 */
export async function enrichFromLevel(entries, level) {
  const data = await getLevel(level);
  const words = data?.words ?? [];
  let n = 0;
  for (const e of entries) {
    if (e.c !== 'words' || e.level !== level || e.ipa) continue;
    const row = Number.isInteger(e.ix) ? words[e.ix] : null;
    if (row && row.id === e.id) {
      e.ipa = row.ipa ?? '';
      if (!e.audio && row.audio) e.audio = row.audio;
      n += 1;
    }
  }
  return n;
}

/** Test helper. */
export function __clearEntries() {
  cache.clear();
  wordsSource = null;
}
