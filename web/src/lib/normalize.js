// Answer normalisation and checking (ARCHITECTURE §4).
// normalize(): NFC, lowercase, ё→е, curly quotes → straight, «…» → "...",
// collapse spaces, trim, strip trailing punctuation.

import { hasCyrillic, keyReadings } from './keyboard.js';

const CURLY_SINGLE = /[‘’‚‛′ʼ`´]/g;
const CURLY_DOUBLE = /[“”„‟«»″]/g;
const DASHES = /[‐-―−]/g;
// Trailing punctuation is dropped on both sides of a comparison, so a template such as
// "I prefer ... to ..." normalises the same way whether or not the final dots are typed.
const TRAILING_PUNCT = /[\s.,!?;:]+$/u;
const LEADING_PUNCT = /^[\s,;:]+/u;

export function normalize(value) {
  if (value == null) return '';
  return String(value)
    .normalize('NFC')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(CURLY_SINGLE, "'")
    .replace(CURLY_DOUBLE, '"')
    .replace(DASHES, '-')
    .replace(/…/g, '...')
    .replace(/\s+/g, ' ')
    .replace(TRAILING_PUNCT, '')
    .replace(LEADING_PUNCT, '')
    .trim();
}

/** Key used by audio.json `byText` (same rule as the old speech.js). */
export function audioKey(text) {
  return String(text ?? '').replace(/[‘’]/g, "'").trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Removes parenthesised parts: «мир (вселенная)» → «мир». */
const stripParens = (s) => s.replace(/\s*[([][^)\]]*[)\]]\s*/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * Splits an expected answer list («ты; вы», "colour, color") into normalised alternatives.
 * Each alternative is also accepted without its parenthesised comment.
 */
export function alternatives(expected) {
  const out = new Set();
  const parts = Array.isArray(expected) ? expected : String(expected ?? '').split(/[;,]/);
  for (const raw of parts) {
    if (raw == null) continue;
    const full = normalize(raw);
    if (full) out.add(full);
    const bare = normalize(stripParens(String(raw)));
    if (bare) out.add(bare);
  }
  return [...out];
}

/**
 * True when `input` matches the expected list string (any `;`/`,` alternative),
 * the whole expected string, or one of `variants` (e.g. British/American spellings).
 * An English answer typed with the Russian layout on counts too: «руддщ» for «hello».
 */
export function matchAnswer(input, expected, variants = []) {
  if (matches(input, expected, variants)) return true;
  return hasCyrillic(input) && ![expected, variants].flat().some(hasCyrillic) && keyReadings(input).some((v) => matches(v, expected, variants));
}

function matches(input, expected, variants) {
  const given = normalize(input);
  if (!given) return false;
  const accepted = new Set(alternatives(expected));
  for (const v of variants || []) for (const a of alternatives(v)) accepted.add(a);
  if (accepted.has(given)) return true;
  // whole list typed with any separators: «ты, вы» for «ты; вы»
  const whole = normalize(String(expected ?? '').replace(/\s*[;,]\s*/g, ', '));
  if (whole && given.replace(/\s*[;,]\s*/g, ', ') === whole) return true;
  // learner typed several alternatives: every one must be accepted
  const typed = given.split(/\s*[;,]\s*/).filter(Boolean);
  return typed.length > 1 && typed.every((t) => accepted.has(t));
}

/** The first (main) alternative of a list string, as written. */
export function firstAlternative(list) {
  return String(list ?? '').split(';')[0].trim();
}

/**
 * Character diff between what the learner typed and the expected answer,
 * for "shows diff on error". Returns [{type:'same'|'missing'|'extra', text}].
 */
export function diffChars(input, expected) {
  const a = String(input ?? '');
  const b = String(expected ?? '');
  const n = a.length;
  const m = b.length;
  if (n * m > 40_000) return [{ type: 'extra', text: a }, { type: 'missing', text: b }];
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  // Same letter ignoring case/ё/quote style; punctuation and spaces must match exactly.
  const eq = (x, y) => x === y || x.toLowerCase() === y.toLowerCase() || (normalize(x) !== '' && normalize(x) === normalize(y));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = eq(a[i], b[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const out = [];
  const push = (type, ch) => {
    const last = out[out.length - 1];
    if (last && last.type === type) last.text += ch;
    else out.push({ type, text: ch });
  };
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (eq(a[i], b[j])) { push('same', b[j]); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { push('extra', a[i]); i++; }
    else { push('missing', b[j]); j++; }
  }
  while (i < n) push('extra', a[i++]);
  while (j < m) push('missing', b[j++]);
  return out;
}
