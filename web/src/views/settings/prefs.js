// Pure option lists and texts for Settings.
import { plural } from '../../lib/labels.js';

export const DAILY_NEW_CHOICES = [5, 10, 15, 20, 30, 40, 50, 100];
export {DURATIONS as DAILY_MINUTES_CHOICES} from '../../lib/daily-plan.js';
export const REVIEW_CAP_CHOICES = [10, 20, 30, 40, 50, 100, 150, 200, 300, 500];
export const RETENTION_MIN = 0.8;
export const RETENTION_MAX = 0.95;
export const RETENTION_STEP = 0.01;
export const RESET_WORD = 'сбросить';

/** Keeps the current value in a choice list even when it is not one of the presets. */
export function withCurrent(choices, current) {
  const n = Number(current);
  if (!Number.isFinite(n) || choices.includes(n)) return choices;
  return [...choices, n].sort((a, b) => a - b);
}

export const clampRetention = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0.9;
  return Math.round(Math.min(RETENTION_MAX, Math.max(RETENTION_MIN, n)) * 100) / 100;
};

export const percent = (v) => `${Math.round(Number(v) * 100)}%`;

/** Plain-language explanation of desired retention. */
export function retentionText(v) {
  const r = clampRetention(v);
  const remember = Math.round(r * 10);
  const base = `Когда слово приходит на повторение, ты вспомнишь его примерно в ${percent(r)} случаев — ${remember} раз из 10.`;
  if (r >= 0.93) return `${base} Повторений будет заметно больше, зато слова держатся крепче. Подходит перед экзаменом.`;
  if (r <= 0.84) return `${base} Повторений меньше, но слова чаще забываются. Подходит, если времени совсем мало.`;
  return `${base} Это золотая середина между временем на повторения и прочностью памяти.`;
}

/** «около 15 минут» estimate for the daily plan (new word ≈ 50 s, review ≈ 10 s). */
export function dailyEstimate(dailyNew, reviewCap) {
  const minutes = Math.max(5, Math.round((Number(dailyNew) * 50 + Math.min(Number(reviewCap), Number(dailyNew) * 6) * 10) / 60 / 5) * 5);
  return `около ${minutes} ${plural(minutes, ['минуты', 'минут', 'минут'])} в день`;
}

/** Typed confirmation check: case- and space-insensitive, ё = е. */
export const confirmMatches = (typed, word = RESET_WORD) =>
  String(typed ?? '').trim().toLowerCase().replace(/ё/g, 'е') === word.replace(/ё/g, 'е');
