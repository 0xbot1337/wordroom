// «Сбросить прогресс»: starts learning from zero. Every word, phrasal verb and image loses its
// status and FSRS schedule; the review log and today's counters are cleared. The learner's own
// material stays: notes, own lists, favourites, registers and tags (inside progress items, §3.1),
// settings and Focus notes. Items with nothing left worth keeping are removed. Own words are kept
// (with their learning state reset) unless `keepCustom` is false.
// Changes go through the store, so a signed-in learner's cloud copy is reset as well.
import * as store from '../../lib/store.js';

export const LEARNING_RESET = Object.freeze({ status: 'new', card: null, firstSeen: null, hard: false });

const filled = (v) => (Array.isArray(v) ? v.length > 0 : typeof v === 'string' ? v.trim() !== '' : Boolean(v));

/** Pure: does a progress item hold anything of the learner's own besides learning state? */
export function hasOwnMaterial(it) {
  if (!it) return false;
  if (it.fav) return true;
  if (Object.values(it.notes || {}).some(filled)) return true;
  if (Object.values(it.lists || {}).some(filled)) return true;
  return filled(it.registers) || filled(it.tags);
}

/** Returns what was reset, or null when the account has changed meanwhile. */
export async function resetProgress({ keepCustom = true } = {}) {
  // What other tabs have stored is reset too.
  const who = store.user.peek()?.id;
  await store.refresh();
  if (store.user.peek()?.id !== who) return null;
  const remove = [];
  const reset = [];
  for (const it of store.itemsOf()) {
    const keep = it.c === 'custom' ? keepCustom : hasOwnMaterial(it);
    if (keep) reset.push([it.c, it.id, LEARNING_RESET]);
    else remove.push([it.c, it.id]);
  }
  store.removeItems(remove);
  if (reset.length) store.updateItems(reset);
  // Answers and attempts of the exams go too; the plan (date, goal, days) is a setting and stays.
  store.savePrep([], [...store.prep.peek().keys()].filter((k) => !k.endsWith(':plan')));
  // The review log is append-only on the server; locally it is cleared. Server reviews are not
  // re-downloaded because the sync cursor stays where it is.
  store.clearReviews();
  store.updateDaily(() => ({ ...store.defaultDaily(), lastActiveDate: null, streak: 0 }));
  return { items: remove.length + reset.length, removed: remove.length, kept: reset.length };
}
