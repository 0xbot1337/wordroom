// How well a word is known, by what the learner can do with it. A right guess among four options and a word written
// from memory are different things, so each ability is counted apart: item.skill = { [ability]: [times, last day] }.
// Only answers without a hint and from the first try count.
import { dayKey, daysBetween } from './date.js';

export const ABILITIES = [
  { id: 'see', label: 'Узнаю среди вариантов', need: 2 },
  { id: 'hear', label: 'Понимаю на слух', need: 2 },
  { id: 'gap', label: 'Вставляю в предложение', need: 2 },
  { id: 'write', label: 'Пишу по памяти', need: 2 },
  { id: 'later', label: 'Помню спустя несколько дней', need: 1 },
  { id: 'use', label: 'Использую в своей речи', need: 1 },
];
const OF_STEP = { recognition: 'see', listening: 'hear', 'listen-sentence': 'hear', 'listen-gap': 'gap', sentence: 'gap', recall: 'write', dictation: 'write', sense: 'see', own: 'use' };
const RECALLED = new Set(['gap', 'write', 'use']);

export const abilityOf = (step) => OF_STEP[step] ?? null;

/** Patch of the progress item after a clean right answer. */
export const abilityPatch = (step, now = new Date()) => (prev) => {
  const id = abilityOf(step);
  if (!id) return null;
  const day = dayKey(now), skill = { ...(prev.skill ?? {}) };
  const add = (k) => { skill[k] = [Math.min(99, (skill[k]?.[0] ?? 0) + 1), day]; };
  add(id);
  // Recalled without options three days or more after the first meeting: the word moved to long memory.
  if (RECALLED.has(id) && prev.firstSeen && daysBetween(prev.firstSeen, day) >= 3) add('later');
  return { skill };
};

/** [{ id, label, pct, n }] for the word page; pct is null while there is no data. */
export const abilities = (item) => ABILITIES.map((a) => { const n = item?.skill?.[a.id]?.[0] ?? 0; return { ...a, n, pct: n ? Math.min(100, Math.round((n / a.need) * 100)) : null }; });

/** 'none' | 'passive' (recognises) | 'active' (recalls without options). */
export function vocabularyOf(item) {
  if (!item || item.status === 'new') return 'none';
  const s = item.skill ?? {};
  if (s.use || s.write?.[0] >= 2 || (s.write && s.gap)) return 'active';
  return item.card || item.status === 'known' || s.see || s.hear ? 'passive' : 'none';
}

/** Recognised for some days already, but not yet written from memory. */
export const readyToWrite = (it) => vocabularyOf(it) === 'passive' && Number(it?.card?.stability) >= 3;

/** Active and passive words, words known by ear, and words ready to become active: { active, passive, hear, ready: [keys] }. */
export function vocabulary(progress) {
  const out = { active: 0, passive: 0, hear: 0, kept: 0, ready: [] };
  for (const [key, it] of progress) {
    const v = vocabularyOf(it);
    if (v === 'none' || it.status === 'paused') continue;
    out[v] += 1;
    if (it.skill?.hear) out.hear += 1;
    if (it.skill?.later) out.kept += 1;
    if (readyToWrite(it)) out.ready.push(key);
  }
  return out;
}
