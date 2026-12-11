// «Добавить в мои слова» for speaking vocabulary: a dictionary word is queued for the daily lesson
// (progress item field `queued`), anything else becomes a custom word like CustomWordDialog creates.
import { progress, updateItem } from '../../lib/store.js';
import { findLemma, peekLemma } from '../../lib/data.js';
import { normalize } from '../../lib/normalize.js';
import { newId } from '../library/CustomWordDialog.jsx';

const clean = (s) => String(s ?? '').replace(/[*`]/g, '').replace(/\s+/g, ' ').trim();

/** Pure: existing custom word with this spelling, or null. */
export function findCustom(map, en) {
  const k = normalize(en);
  if (!k) return null;
  for (const item of map.values()) if (item.c === 'custom' && normalize(item.en) === k) return item;
  return null;
}

/** Is this vocabulary entry already in the learner's words (custom, or a dictionary word queued/learned)? */
export function isAdded(map, en) {
  if (findCustom(map, en)) return true;
  const row = peekLemma(clean(en));
  if (!row) return false;
  const p = map.get(`words:${row.id}`);
  return Boolean(p && (p.queued || p.status !== 'new'));
}

/**
 * Adds an entry. Returns { kind: 'queued' | 'learning' | 'custom' | 'exists', en, row? }.
 * `item`: { en, ru, ex }.
 */
export async function addToMyWords(item) {
  const en = clean(item.en).slice(0, 100);
  if (findCustom(progress.value, en)) return { kind: 'exists', en };
  const row = await findLemma(en).catch(() => null);
  if (row) {
    const p = progress.value.get(`words:${row.id}`);
    if (p && p.status !== 'new') return { kind: 'learning', en, row };
    updateItem('words', row.id, (prev) => (prev.queued ? null : { queued: Date.now() }));
    return { kind: 'queued', en, row };
  }
  updateItem('custom', newId(), {
    en,
    ru: clean(item.ru).slice(0, 240) || '—',
    pos: 'phrase',
    example: clean(item.ex).slice(0, 300),
    kind: 'word',
    origin: 'custom',
    status: 'new',
  });
  return { kind: 'custom', en };
}
