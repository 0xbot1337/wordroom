// Words the dictionary does not have, collected without a link to the learner: from the learner's own texts,
// from words tapped in the glossary and from «Мои слова». Only lower-case English spellings leave the browser;
// no session, text, file name or translation goes with them. The learner switches it off with settings.shareWords.
import { api, serverAvailable } from './api.js';
import { getExtraGloss, getForms, getSearch } from './data.js';
import { resolveToken } from './glossary.js';
import { scanWords } from './scan-words.js';
import { settings } from './store.js';

const STORE = 'wr_reported_words';
const MAX_REMEMBERED = 4000;
export const MAX_PER_TEXT = 120;
export const MAX_PER_DAY = 300;
const BATCH = 30; // the server's limit for one request

export const sharingWords = () => settings.value.shareWords !== false;

function load() {
  try {
    const v = JSON.parse(localStorage.getItem(STORE) || '{}');
    return { words: Array.isArray(v.words) ? v.words : [], day: v.day || '', sent: Number(v.sent) || 0 };
  } catch { return { words: [], day: '', sent: 0 }; }
}
function save(state) {
  try { localStorage.setItem(STORE, JSON.stringify({ ...state, words: state.words.slice(-MAX_REMEMBERED) })); } catch { /* private mode */ }
}

/** Spelling that may be sent: lower-case English words, inner spaces, hyphens and apostrophes. */
export const isReportable = (w) => /^[a-z]+(?:[ '-][a-z]+)*$/.test(w) && w.length >= 3 && w.length <= 60 && w.split(' ').length <= 6;

let queue = Promise.resolve();
/** Sends spellings once per device. Resolves with the number of words sent; never throws. */
export function reportWords(words) {
  queue = queue.then(() => send(words)).catch(() => 0);
  return queue;
}
async function send(words) {
  if (!sharingWords() || serverAvailable.value === false) return 0;
  const today = new Date().toISOString().slice(0, 10);
  const state = load();
  if (state.day !== today) { state.day = today; state.sent = 0; }
  const seen = new Set(state.words);
  const fresh = [...new Set(words)].filter((w) => isReportable(w) && !seen.has(w)).slice(0, Math.max(0, MAX_PER_DAY - state.sent));
  let sent = 0;
  for (let i = 0; i < fresh.length; i += BATCH) {
    const part = fresh.slice(i, i + BATCH).sort();
    try {
      await api.post('/api/word-suggestions/anonymous', { words: part }, { anonymous: true });
    } catch { break; } // the rest goes with the next text
    state.words.push(...part);
    state.sent += part.length;
    sent += part.length;
    save(state);
  }
  return sent;
}

/** Words of a learner's own text that the dictionary cannot open, also not as an inflected form. */
export async function unknownWords(pages, signal) {
  const [search, forms, extra] = await Promise.all([getSearch(), getForms().catch(() => null), getExtraGloss().catch(() => null)]);
  const known = { has: (w) => Boolean((extra && Object.hasOwn(extra, w)) || resolveToken(w, { search, forms })) };
  return scanWords(pages, known, signal);
}

/** Collects the unknown words of a text in the background. */
export async function reportText(pages, signal) {
  if (!sharingWords()) return 0;
  const found = await unknownWords(pages, signal);
  return signal?.aborted ? 0 : reportWords(found.slice(0, MAX_PER_TEXT));
}
