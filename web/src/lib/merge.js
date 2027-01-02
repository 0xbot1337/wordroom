// Joins what two sides did to one synced object (settings, daily, focus, theory) and to the review log. Pure.
// Two devices: joinResults, without a common ancestor. Two tabs of one browser: mergeObject with `base`, the object as
// this tab last saw it in the storage, so that only real changes count (lib/store.js, the comment above defaultSync).
import { addDays } from './date.js';
import { mergeExams, sameExams as same } from '../views/exams/progress.js';
import { mergeSlips } from './slips.js';
import { mergeThemes } from '../views/themes/state.js';
import { mergeDays } from './journal.js';
import { mergeBooks } from './book-marks.js';
import { mergeReading } from '../views/reading/results.js';

export { same };
/** What two devices did apart: exam results, texts read and the journal of days. */
export const joinResults = (a, b) => ({ exams: mergeExams(a.exams, b.exams), reading: mergeReading(a.reading, b.reading), days: mergeDays(a.days, b.days), slips: mergeSlips(a.slips, b.slips), themes: mergeThemes(a.themes, b.themes), books: mergeBooks(a.books, b.books) });

const plain = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
/** A value with its own time is one record: it is never put together from two. */
const whole = (v) => !plain(v) || 'at' in v;
const num = (v) => (Number.isFinite(v) ? v : 0);

/**
 * Three-way merge, field by field: a field changed on one side only takes that side. Changed on both: `clash(base,
 * stored, mine, tie)` decides, by default `tie` (the same field of the side that wins). `depth`: levels of fields.
 */
function three(base, stored, mine, tie, { depth = Infinity, clash = (b, s, m, t) => t } = {}) {
  if (same(mine, base)) return stored;
  if (same(stored, base)) return mine;
  if (clash !== added && same(mine, stored)) return stored; // two tabs that count from 1 to 2 make 3
  if (!depth || whole(stored) || whole(mine)) {
    const v = clash(base, stored, mine, tie);
    return v !== undefined ? v : mine !== undefined ? mine : stored;
  }
  const out = {};
  for (const k of new Set([...Object.keys(stored), ...Object.keys(mine)])) {
    const v = three(base?.[k], stored[k], mine[k], tie?.[k], { depth: depth - 1, clash });
    if (v !== undefined) out[k] = v;
  }
  return out;
}
const larger = (_, s, m) => Math.max(num(s), num(m));
/** Counters of both sides: what this tab has added goes on top of the stored number. */
const added = (b, s, m, t) => (Array.isArray(s) && Array.isArray(m) ? s.map((x, i) => Math.max(0, num(x) + num(m[i]) - num(b?.[i])))
  : typeof s === 'number' && typeof m === 'number' ? Math.max(0, s + m - num(b)) : t);

const textOf = (v) => JSON.stringify(plain(v) ? Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)) : v);
/** Lists that only get new entries or lose some: additions and removals of both sides. `front`: new ones come first. */
export function joinList(base, stored, mine, front = false) {
  const b = new Set((base ?? []).map(textOf)), s = new Set((stored ?? []).map(textOf)), m = new Set((mine ?? []).map(textOf));
  const kept = (stored ?? []).filter((v) => m.has(textOf(v)) || !b.has(textOf(v)));
  const fresh = (mine ?? []).filter((v) => !s.has(textOf(v)) && !b.has(textOf(v)));
  return front ? [...fresh, ...kept] : [...kept, ...fresh];
}

const lines = (v) => String(v ?? '').split('\n');
/** Two texts of the learner in one field: one after the other, unless one of them holds the other already. */
const joinText = (a, b) => (!a || lines(a).every((x) => lines(b).includes(x)) ? b : !b || lines(b).every((x) => lines(a).includes(x)) ? a : `${a}\n${b}`);
const eachOf = (a, b, join) => Object.fromEntries([...new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])].map((k) => [k, join(a?.[k], b?.[k])]));
/** One word learnt twice apart, both times from `blank`: notes, own lists, tags and marks of both stay, otherwise the later answer counts. */
export function joinWord(blank, earlier, later) {
  const out = { ...three(blank, earlier, later, later, { depth: 2 }) }, card = later.card ?? earlier.card;
  if (card !== undefined) out.card = card;
  if (earlier.notes || later.notes) out.notes = eachOf(earlier.notes, later.notes, joinText);
  if (earlier.lists || later.lists) out.lists = eachOf(earlier.lists, later.lists, (a, b) => joinList([], a, b));
  for (const k of ['registers', 'tags']) if (earlier[k] || later[k]) out[k] = joinList([], earlier[k], later[k]);
  if (earlier.firstSeen && later.firstSeen) out.firstSeen = [earlier.firstSeen, later.firstSeen].sort()[0];
  return out;
}
/** What the answers say about a word: the later record replaces it. Everything else in a word is the learner's own. */
const ANSWERS = ['status', 'card', 'firstSeen', 'skill', 'sense', 'queued', 'hardAuto', 'tries', 'right', 'channels', 'updatedAt'];
/**
 * One word changed by two tabs since `base`, the record as one of them last saw it in the storage (none: both began from
 * `blank`). The later answer counts as a whole; a note, a list, a tag or another field of the learner's own changed on
 * one side only stays, also when that side is the earlier one. Returns `later` itself when nothing has to be added.
 */
export function joinOwn(blank, base, earlier, later) {
  const joined = base ? { ...three(base, earlier, later, later, { depth: 2 }) } : joinWord(blank, earlier, later), out = { ...later };
  if (base) {
    const list = (of, k, f) => joinList(f ? of?.[k]?.[f] : of?.[k], f ? earlier[k]?.[f] : earlier[k], f ? later[k]?.[f] : later[k]);
    if (earlier.lists && later.lists) joined.lists = Object.fromEntries(Object.keys({ ...earlier.lists, ...later.lists }).map((f) => [f, list(base, 'lists', f)]));
    for (const k of ['registers', 'tags']) if (earlier[k] && later[k]) joined[k] = list(base, k);
    // Two first notes in one field: nobody has replaced anything, so both stay.
    if (earlier.notes && later.notes) {
      const both = (k) => !base.notes?.[k] && earlier.notes[k] && later.notes[k];
      joined.notes = Object.fromEntries(Object.entries(joined.notes).map(([k, v]) => [k, both(k) ? joinText(earlier.notes[k], later.notes[k]) : v]));
    }
  }
  for (const k of Object.keys({ ...earlier, ...later })) {
    if (ANSWERS.includes(k) || (k === 'hard' && (earlier.hardAuto || later.hardAuto))) continue;
    if (k in joined) out[k] = joined[k]; else delete out[k];
  }
  return same(out, later) ? later : out;
}
/** Does `there`, a later record of the same word (null: deleted), hold everything of the learner's own in `word`? */
export function holdsWord(blank, there, word) {
  const own = (v) => Object.fromEntries(Object.entries(v).filter(([k]) => !ANSWERS.includes(k) && !(k === 'hard' && word.hardAuto)));
  return same(own(joinWord(blank, there ?? blank, word)), own(there ?? blank));
}

const MERGE = {
  // A field of the settings (the exam with its date, the music) is changed as a whole.
  settings: (b, s, m, tie) => three(b, s, m, tie, { depth: 1 }),
  focus(b, s, m, tie, sum) {
    const out = { ...three(b, s, m, tie, { depth: 1 }) };
    if (!same(s.notes, m.notes)) out.notes = joinList(b?.notes, s.notes, m.notes, true);
    if (s.days || m.days) out.days = three(b?.days ?? {}, s.days ?? {}, m.days ?? {}, tie.days, { clash: sum ? added : larger });
    return out;
  },
  /** All three belong to the same date (the caller rolls them over). `goal`: the day on which this tab has finished a goal. */
  daily(b, s, m, tie, sum, goal) {
    const day = m.date, out = { ...three(b, s, m, tie, { depth: 1 }) };
    for (const k of Object.keys(out)) {
      if (k === 'streak') continue;
      if (typeof s[k] === 'number' && typeof m[k] === 'number') out[k] = sum ? Math.round(added(b?.[k], s[k], m[k]) * 10) / 10 : Math.max(s[k], m[k]);
      else if (!b && typeof s[k] === 'boolean') out[k] = s[k] || Boolean(m[k]);
    }
    if (s.attempts && m.attempts) out.attempts = joinList(b?.attempts, s.attempts, m.attempts).slice(-300);
    // The chain up to yesterday: a side that has not changed it says nothing (a reset stays), otherwise the longer one of
    // the two. Today adds one day to it, whichever tab finished it; a goal finished here after a reset in another tab shows
    // in `goal` only, because this memory still holds the finished day from before.
    const changed = (of, both) => (b && of(m) === of(b) ? of(s) : b && of(s) === of(b) ? of(m) : both(of(s), of(m)));
    const before = (d) => (d.lastActiveDate === day ? Math.max(0, num(d.streak) - 1) : d.lastActiveDate === addDays(day, -1) ? num(d.streak) : 0);
    const last = changed((d) => d.lastActiveDate ?? null, (x, y) => [x, y].filter(Boolean).sort().at(-1) ?? null);
    const counts = last === day || out.reviewsDone >= 10 || goal === day;
    out.streak = changed(before, Math.max) + (counts ? 1 : 0);
    out.lastActiveDate = counts ? day : last;
    if (counts) out.goalMet = true;
    return out;
  },
  theory(b, s, m, tie, sum) {
    const known = joinResults(s, m), out = { ...three(b, s, m, { ...tie, ...known }) };
    for (const k of ['days', 'slips']) if (sum && (s[k] || m[k])) out[k] = three(b?.[k] ?? {}, s[k] ?? {}, m[k] ?? {}, known[k], { clash: added });
    return out;
  },
};
const body = ({ updatedAt, ...v }) => v; // eslint-disable-line no-unused-vars

/**
 * One object of the store: `stored` by another tab, `mine` in the memory of this one, `base` what both began with (none:
 * the stored one was written by a tab of an older version, so everything of both stays). `sum` false: `mine` came from
 * the server, so its counters may hold the same work already. `accepted`: the server has `mine` at its version.
 * `goal`: see MERGE.daily.
 * Returns { value, fresh }: `fresh` — this join exists nowhere else yet and has a version of its own.
 */
export function mergeObject(key, { base = null, stored, mine, sum = true, accepted = false, goal = null }) {
  const s = body(stored), m = body(mine), b = base && body(base), sAt = num(stored.updatedAt), mAt = num(mine.updatedAt);
  const adds = sum && Boolean(b); // counters can be added up
  const joined = b && same(m, b) && !goal ? s : b && same(s, b) ? m : !adds && same(m, s) ? s : MERGE[key](b, s, m, mAt >= sAt ? m : s, adds, goal);
  const isMine = same(joined, m), isStored = same(joined, s);
  const at = isMine && (accepted || mAt > sAt) ? mAt : isStored && (isMine || sAt > mAt) ? sAt : Math.max(sAt, mAt) + 1;
  return { value: { ...joined, updatedAt: at }, fresh: !(isMine && at === mAt) && !(isStored && at === sAt) };
}

export const reviewId = (r) => `${r.k}|${r.t}`;
/** Two copies of the review log, each review once, by time. Equal logs keep the order of `mine`. */
export function joinReviews(stored, mine, limit) {
  const ids = new Set(mine.map(reviewId)), extra = stored.filter((r) => !ids.has(reviewId(r)));
  return extra.length ? [...extra, ...mine].sort((a, b) => a.t - b.t).slice(-limit) : mine;
}
