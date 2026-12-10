// Data for the «Случайные слова» cards and the «Лента»: one entry → word, definition, example.
import { getGloss } from '../../lib/data.js';
import { resolveItem } from '../../study/adapters.js';
import { loadDetails } from '../../study/details.js';

/** Pure: the best example of an item: its own `ex`, else the first detail example. */
export function pickExample(item, details) {
  if (item?.ex) return { en: item.ex, ru: item.exRu || '' };
  const e = details?.examples?.find((x) => x?.en);
  if (e) return { en: e.en, ru: e.ru || '' };
  const s = details?.senses?.flatMap((x) => x.ex ?? []).find((x) => x?.en);
  return s ? { en: s.en, ru: s.ru || '' } : null;
}

/** Pure: short English definition: gloss.json first, else the first sense with a definition. */
export function pickDefinition(gloss, id, details) {
  if (gloss?.[id]) return String(gloss[id]);
  const s = details?.senses?.find((x) => x?.def);
  return s ? String(s.def) : '';
}

const cache = new Map();

/** { item, def, ex } for a Library entry (cached; never rejects — a failed load gives item: null). */
export function loadCard(entry) {
  if (cache.has(entry.key)) return cache.get(entry.key);
  const p = (async () => {
    const item = await resolveItem(entry.key);
    if (!item) return { item: null, def: '', ex: null };
    const details = await loadDetails(item);
    const gloss = await getGloss().catch(() => null);
    return { item, def: pickDefinition(gloss, entry.id, details), ex: pickExample(item, details) };
  })().catch(() => ({ item: null, def: '', ex: null }));
  cache.set(entry.key, p);
  return p;
}

/** Test helper. */
export const __clearCards = () => cache.clear();
