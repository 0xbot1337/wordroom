// Pure logic for «С картинок»: decks, categories, corrections, comparisons, photo URLs.
// images.json keeps the old WORDROOM_IMAGE_MATERIALS shape (ARCHITECTURE §2.8):
//   { decks: [{ id: 'photo:45', title, category, image }], categories, entries, comparisons, corrections }

export const KIND_LABELS = {
  synonyms: 'Синонимы',
  antonyms: 'Антонимы',
  differences: 'Не путать',
};
export const KIND_ORDER = ['synonyms', 'antonyms', 'differences'];

/** Deck slug in the URL: 'photo:45' → '45', 'photo:05-23' → '05-23'. */
export const deckSlug = (id) => String(id ?? '').replace(/^photo:/, '');

/** Path of a deck page. */
export const deckPath = (id) => `/images/${encodeURIComponent(deckSlug(id))}`;

/** URL param → deck id: accepts '45', 'photo:45', 'photo-45'. Null when unknown. */
export function resolveDeckId(raw, decks = []) {
  if (!raw) return null;
  const s = String(raw).trim();
  const ids = new Set(decks.map((d) => d.id));
  if (ids.has(s)) return s;
  const slug = s.replace(/^photo[-:]/i, '');
  const id = `photo:${slug}`;
  return ids.has(id) ? id : null;
}

/** Items of a deck (an entry can belong to several decks; its progress is shared). */
export const deckItems = (items, deckId) => items.filter((it) => (it.groups || []).includes(deckId));

/** Categories in deck order, each with its decks: [{ title, decks: [deck] }]. */
export function categoriesOf(decks = []) {
  const map = new Map();
  for (const d of decks) {
    const t = d.category || 'Другое';
    if (!map.has(t)) map.set(t, []);
    map.get(t).push(d);
  }
  return [...map.entries()].map(([title, list]) => ({ title, decks: list }));
}

/** Correction notes for a deck (keyed by the source number without 'photo:'). */
export function correctionsFor(data, deck) {
  const list = data?.corrections?.[deckSlug(deck?.id)];
  return Array.isArray(list) ? list.filter((s) => typeof s === 'string' && s.trim()) : [];
}

/** Photo URL of a deck, relative to the app (served from public/photos). */
export const photoUrl = (file) => (file ? `photos/${encodeURIComponent(file)}` : null);

/**
 * Comparisons that come from one deck's picture, grouped by kind:
 *   [{ kind, label, list: [{ index, members: [StudyItem] }] }]
 * `itemById(id)` returns the StudyItem of an image entry (members that are missing are dropped).
 */
export function deckComparisons(data, deck, itemById) {
  const src = deckSlug(deck?.id);
  const indexes = Array.isArray(deck?.groups) && deck.groups.length
    ? deck.groups
    : (data?.comparisons || []).map((c, i) => (String(c?.source) === src ? i : -1)).filter((i) => i >= 0);
  const byKind = new Map();
  for (const index of indexes) {
    const cmp = data?.comparisons?.[index];
    if (!cmp || String(cmp.source) !== src) continue;
    const members = (cmp.members || []).map((id) => itemById(id)).filter(Boolean);
    if (members.length < 2) continue;
    const kind = KIND_LABELS[cmp.kind] ? cmp.kind : 'differences';
    if (!byKind.has(kind)) byKind.set(kind, []);
    byKind.get(kind).push({ index, members });
  }
  return KIND_ORDER.filter((k) => byKind.has(k)).map((k) => ({ kind: k, label: KIND_LABELS[k], list: byKind.get(k) }));
}

/** Extra text of an image item used by the list search (study note, structure, symbol). */
export function imageSearchText(entry) {
  if (!entry) return '';
  return [entry.studyNote, entry.structure, entry.particleNote, entry.symbol, ...(entry.lexical?.collocations || [])].filter(Boolean).join(' ');
}
