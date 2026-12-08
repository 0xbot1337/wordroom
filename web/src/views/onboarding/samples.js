// Pure helpers for the onboarding screen.
import { LEVELS } from '../../lib/labels.js';

export const GOALS = [5, 10, 15, 20];

/**
 * Rough daily time for a goal of `n` new words, reviews included (≈1.2 min per new word
 * once the review load settles, plus a minute to get going).
 */
export const goalMinutes = (n) => Math.round(n * 1.2 + 1);

/**
 * Three example words per level from data/placement.json (precached, small): common words
 * first, plain single words only, spread over the level's list.
 *   sampleWords(placementJson) → { A1: ['time', 'hand', 'room'], … }
 */
export function sampleWords(placement, perLevel = 3) {
  const out = {};
  const items = Array.isArray(placement?.items) ? placement.items : [];
  for (const level of LEVELS) {
    const list = items
      .filter((it) => it && it.level === level && /^[a-z]{3,}$/i.test(it.en || ''))
      .sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity));
    const picked = [];
    if (list.length) {
      const step = Math.max(1, Math.floor(list.length / (perLevel + 1)));
      for (let i = step; i < list.length && picked.length < perLevel; i += step) {
        if (!picked.includes(list[i].en)) picked.push(list[i].en);
      }
      for (const it of list) {
        if (picked.length >= perLevel) break;
        if (!picked.includes(it.en)) picked.push(it.en);
      }
    }
    out[level] = picked;
  }
  return out;
}
