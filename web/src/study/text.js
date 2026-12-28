// Small pure helpers shared by the study components (no DOM, no store).
import { alternatives, firstAlternative, normalize } from '../lib/normalize.js';
import { plural, posLabel, countLabel } from '../lib/labels.js';

/** Fisher–Yates shuffle (returns a copy). */
export function shuffle(list, rng = Math.random) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Normalised Russian meanings of a `ru` list («ты; вы» → ['ты', 'вы']). */
export const glosses = (ru) => alternatives(ru);

/** First (main) translation as written. */
export const mainRu = (ru) => firstAlternative(ru);

/** Other translations after the main one, as written. */
export function otherRu(ru) {
  return String(ru ?? '')
    .split(';')
    .slice(1)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Keep the primary gloss visible, vary other meanings only between presentations. A card shows the translations of the
 * first meaning only; `limit` Infinity gives those of all meanings (to keep them out of the wrong options).
 */
export function translations(item, details, limit=4, rng) {
  const values=[item?.ru,...(details?.senses||[]).filter((s,i)=>limit===Infinity||(!i&&(!s.pos||!item?.pos||s.pos===item.pos))).map(s=>s.ru)];
  const seen=new Set(),out=[];
  for(const entry of values)for(const raw of String(entry||'').split(';')){
    const value=raw.trim(),key=normalize(value);
    if(!key||seen.has(key))continue;
    seen.add(key);out.push(value);
  }
  if(rng&&out.length>2)return [out[0],...shuffle(out.slice(1),rng)].slice(0,limit);
  return out.slice(0,limit);
}

/** Display label of an item's part of speech (images keep their free-form Russian label). */
export const itemPos = (item) => item?.posLabel || posLabel(item?.pos) || '';

/** True when two strings are the same after normalize(). */
export const sameText = (a, b) => normalize(a) === normalize(b);

const DAY_WORDS = ['день', 'дня', 'дней'];
const MONTH_WORDS = ['месяц', 'месяца', 'месяцев'];

/**
 * Interval preview for rating buttons: 0 → «сегодня», 1 → «1 день», 45 → «1,5 месяца», 400 → «1 год».
 */
export function formatInterval(days) {
  const d = Math.max(0, Math.round(Number(days) || 0));
  if (d === 0) return 'сегодня';
  if (d < 31) return `${d} ${plural(d, DAY_WORDS)}`;
  if (d < 365) {
    const m = Math.round((d / 30.4) * 2) / 2;
    if (Number.isInteger(m)) return `${m} ${plural(m, MONTH_WORDS)}`;
    return `${String(m).replace('.', ',')} месяца`;
  }
  return 'год';
}

/** Active minutes (one decimal) from milliseconds. */
export const toMinutes = (ms) => Math.round((Math.max(0, Number(ms) || 0) / 60000) * 10) / 10;

/** «7 минут», «меньше минуты». */
export function formatMinutes(ms) {
  const m = Math.round((Number(ms) || 0) / 60000);
  if (m < 1) return 'меньше минуты';
  return `${m} ${plural(m, ['минута', 'минуты', 'минут'])}`;
}

/**
 * Letter hint for a typed answer: reveals the first `n` letters, the rest become «_».
 * Spaces, hyphens, apostrophes and dots stay visible: hintPattern('give up', 1) → 'g___ __'.
 */
export function hintPattern(answer, n = 1) {
  let shown = 0;
  return [...String(answer ?? '')]
    .map((ch) => {
      if (!/[\p{L}\p{N}]/u.test(ch)) return ch;
      shown += 1;
      return shown <= n ? ch : '_';
    })
    .join('');
}

/** Number of letters (for hint limits). */
export const letterCount = (s) => [...String(s ?? '')].filter((ch) => /[\p{L}\p{N}]/u.test(ch)).length;

/** «12 повторений и 10 новых слов» for a queue summary line (handy for views). */
export function queueLabel({ counts } = {}) {
  if (!counts) return '';
  const parts = [];
  if (counts.reviews) parts.push(countLabel(counts.reviews, ['повторение', 'повторения', 'повторений']));
  if (counts.fresh) parts.push(countLabel(counts.fresh, ['новое слово', 'новых слова', 'новых слов']));
  return parts.join(' и ');
}
