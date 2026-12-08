// Store writes for a running session. Daily / learn / review sessions use lib/study.js
// (applySessionEvents); practice runs follow engine.practiceWrites (no schedule inflation).
import { getItem, recordDaily, addReview, updateItem } from '../lib/store.js';
import { applySessionEvents, recordReview, finishDailySession } from '../lib/study.js';
import { practiceWrites } from './engine.js';
import { toMinutes } from './text.js';

/** Persists the events of one answer. mode: 'daily' | 'learn' | 'review' | 'practice'. */
export function persistEvents(events, { mode = 'daily', now = new Date() } = {}) {
  if (!events?.length) return;
  if (mode !== 'practice') {
    applySessionEvents(events, { now });
    return;
  }
  for (const w of practiceWrites(events, getItem, now)) {
    if (w.write === 'review') {
      recordReview(w.c, w.id, w.rating, { mode: w.mode, ms: w.ms, now });
    } else {
      // Log only (no FSRS change); 'due' also brings the card forward so it comes back today.
      addReview({ k: `${w.c}:${w.id}`, r: Number(w.rating), t: new Date(now).getTime(), mode: w.mode, ms: w.ms });
      if (w.write === 'due') {
        const at = new Date(now).toISOString();
        updateItem(w.c, w.id, (prev) => (prev.card && prev.card.due > at ? { card: { ...prev.card, due: at } } : null));
      }
    }
    if (w.daily) recordDaily({ [w.daily]: 1 });
  }
}

/**
 * Adds the active time to today's minutes; with `goal` the daily goal counts as met (streak).
 * Returns the minutes recorded.
 */
export function persistTime(ms, { goal = false } = {}) {
  const minutes = toMinutes(ms);
  if (goal) finishDailySession({ minutes });
  else if (minutes > 0) recordDaily({ minutes });
  return minutes;
}
