// Store writes for a running session. Daily / learn / review sessions use lib/study.js
// (applySessionEvents); practice runs follow engine.practiceWrites (no schedule inflation).
import { getItem, recordDaily, addReview } from '../lib/store.js';
import { applySessionEvents, recordReview, recordStep, finishDailySession } from '../lib/study.js';
import { practiceWrites } from './engine.js';
import { toMinutes } from './text.js';

/** Persists the events of one answer. mode: 'daily' | 'learn' | 'review' | 'practice'. */
export function persistEvents(events, { mode = 'daily', now = new Date() } = {}) {
  if (!events?.length) return;
  if (mode !== 'practice') {
    applySessionEvents(events, { now });
    return;
  }
  for (const e of events) if (e.type === 'step') recordStep(e, now);
  for (const w of practiceWrites(events, getItem, now)) {
    if (w.write === 'review') {
      recordReview(w.c, w.id, w.rating, { mode: w.mode, ms: w.ms, now });
    } else {
      // Log only, no change of the schedule.
      addReview({ k: `${w.c}:${w.id}`, r: Number(w.rating), t: new Date(now).getTime(), mode: w.mode, ms: w.ms });
    }
    if (w.daily) recordDaily({ [w.daily]: 1 });
  }
}

/**
 * Adds the active time to today's minutes. With `goal` the day counts for the streak; `lesson`: the daily lesson
 * itself was finished, so nothing more is planned today. Returns the minutes recorded.
 */
export function persistTime(ms, { goal = false, lesson = false } = {}) {
  const minutes = toMinutes(ms);
  if (lesson) finishDailySession({ minutes });
  else if (goal || minutes > 0) recordDaily({ minutes, goalMet: goal });
  return minutes;
}
