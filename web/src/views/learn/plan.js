// Planning helpers for «Сегодня», «Учить»/«Повторение» and «Статистика».
// The pure part (no store, no DOM) is unit-tested in plan.test.js; the async loaders at the
// bottom read data files through lib/data.js and study/adapters.js.
import { buildDailyQueue, estimateMinutes } from '../../lib/session.js';
import { isDue } from '../../lib/srs.js';
import { dayKey, addDays, parseDay } from '../../lib/date.js';
import { LEVELS } from '../../lib/labels.js';
import { getLevel, getPhrasal, getImages, getColloc, peekLevelOf } from '../../lib/data.js';
import { itemsOf } from '../../lib/store.js';
import { planDay, resolveContent, isFreshItem, EXTRA_MINUTES } from '../../lib/daily-plan.js';
import {
  loadCollection, makeCollection, adaptWord, adaptPhrasal, adaptImage, adaptCustom, adaptColloc, collocRows,
} from '../../study/adapters.js';

export const COLLECTION_PARAMS = ['phrasal', 'images', 'custom', 'colloc'];
export const MAX_N = 100;
export const MORE_N = 10;
export { EXTRA_MINUTES };
/** Candidates kept per collection when the daily lesson is planned (the rest is never reached in one lesson). */
const CANDIDATE_LIMIT = { colloc: 400, phrasal: 300, images: 200, custom: 200 };
/** Most levels a plain daily session walks through when the learner's level runs out. */
const SPILL_LEVELS = 2;

// ---------------------------------------------------------------- query

/**
 * Reads the learn/review query:
 *   ?level=B1&n=20                                  — new words of one level
 *   ?collection=phrasal|images|custom&scope=<id>    — one collection, optionally one group/deck/list
 *   ?more=5                                          — «Ещё 5 минут»: another lesson-sized portion of the daily mix
 * Unknown values are ignored. Returns { collection, level, scope, n, more, scoped }.
 */
export function parseLearnQuery(query = {}) {
  const level = LEVELS.includes(String(query.level ?? '').toUpperCase()) ? String(query.level).toUpperCase() : null;
  const collection = COLLECTION_PARAMS.includes(query.collection) ? query.collection : 'words';
  const rawScope = typeof query.scope === 'string' ? query.scope.trim() : '';
  const scope = rawScope && rawScope !== 'all' ? rawScope : null;
  const parsed = Number.parseInt(query.n, 10);
  const n = Number.isFinite(parsed) && parsed > 0 ? Math.min(MAX_N, parsed) : null;
  const more = Number.parseInt(query.more, 10);
  return {
    collection, level, scope, n, more: more > 0 ? Math.min(60, more) : null, scoped: Boolean(level || collection !== 'words' || scope),
  };
}

/** Query string (without '?') for a learn/review link. */
export function learnQuery({ collection = 'words', level = null, scope = null, n = null, more = null } = {}) {
  const p = new URLSearchParams();
  if (level) p.set('level', level);
  if (collection && collection !== 'words') p.set('collection', collection);
  if (scope) p.set('scope', scope);
  if (n) p.set('n', String(n));
  if (more) p.set('more', String(more));
  return p.toString();
}

/** Word level from the id prefix ('B1:improve' → 'B1'): a last resort, the prefix is the level at the word's first build. */
export function levelOfId(id) {
  const prefix = String(id ?? '').split(':')[0];
  return LEVELS.includes(prefix) ? prefix : null;
}

/** Real level of a word id from loaded data (level files, search index); the id prefix only as a fallback. */
export const levelOfWord = (id) => peekLevelOf(id) ?? levelOfId(id);

/**
 * Scope matcher for StudyItems (adapters.js shape) and the learner's progress item.
 *   scope 'favorites' | 'difficult' → progress flags (any collection)
 *   phrasal: group id ('p:UP', 'v:GIVE')
 *   images: deck id ('photo:45') or 'category:<title>'
 *   custom: 'word' | 'phrasal' (kind), a level ('B1') or a group id
 *   words: a level ('B1') or a topic
 */
export function scopeMatcher(collection, scope) {
  if (!scope) return () => true;
  if (scope === 'favorites') return (_it, p) => Boolean(p?.fav);
  if (scope === 'difficult') return (_it, p) => Boolean(p?.hard);
  if (collection === 'images' && scope.startsWith('category:')) {
    const tag = scope.slice('category:'.length);
    return (it) => (it?.tags ?? []).includes(tag);
  }
  if (collection === 'custom') {
    if (scope === 'word' || scope === 'phrasal') return (it, p) => (p?.kind ?? (it?.pos === 'phrasal' ? 'phrasal' : 'word')) === scope;
    if (LEVELS.includes(scope)) return (it) => it?.level === scope;
    return (it, p) => (p?.groups ?? it?.groups ?? []).includes(scope);
  }
  if (collection === 'words') {
    if (LEVELS.includes(scope)) return (it) => (it?.level ?? levelOfWord(it?.id)) === scope;
    return (it) => it?.topic === scope;
  }
  if (collection === 'colloc') {
    // a level, a pattern ('adj+noun') or both joined with '~' ('B1~adj+noun')
    const parts = scope.split('~').filter(Boolean).map((s) => (LEVELS.includes(s) ? (it) => it?.level === s : (it) => it?.pattern === s));
    return (it) => parts.every((f) => f(it));
  }
  return (it) => (it?.groups ?? []).includes(scope);
}

// ---------------------------------------------------------------- daily numbers (pure)

const list = (items) => (items instanceof Map ? [...items.values()] : Array.from(items || []));

/** True when the learner has never studied anything (first visit). */
export function isFirstRun(items, reviewLog = [], daily = null) {
  if (reviewLog.length) return false;
  if (daily && (daily.newDone || daily.reviewsDone || daily.streak)) return false;
  return !list(items).some((it) => it && it.status && it.status !== 'new');
}

/** Today's goal numbers: { done, total, ratio, met }. `queue` is buildDailyQueue output. */
export function goalOf(daily, queue, today = dayKey()) {
  const d = daily?.date === today ? daily : null;
  const done = (d?.newDone ?? 0) + (d?.reviewsDone ?? 0);
  const left = (queue?.counts?.reviews ?? 0) + (queue?.counts?.fresh ?? 0);
  const met = Boolean(d?.goalMet);
  const total = met ? Math.max(done, 1) : done + left;
  return { done, total, left, met, started: done > 0, ratio: total ? Math.min(1, done / total) : 0 };
}

/** Map dayKey → { n, correct, ms } from the review log. */
export function reviewsByDay(reviewLog = []) {
  const out = new Map();
  for (const r of reviewLog) {
    if (!r || !Number.isFinite(r.t)) continue;
    const k = dayKey(new Date(r.t));
    const cur = out.get(k) ?? { n: 0, correct: 0, ms: 0 };
    cur.n += 1;
    if (r.mode && r.mode !== 'card' && Number(r.r) > 1) cur.correct += 1;
    cur.ms += Math.min(120_000, Math.max(0, Number(r.ms) || 0));
    out.set(k, cur);
  }
  return out;
}

/** Days with goal-level activity per ARCHITECTURE §4 (goal met or ≥ 10 reviews). */
export const GOAL_REVIEWS = 10;

/**
 * The last `days` days (oldest first), each { key, state: 'goal' | 'active' | 'none', n, today }.
 * 'goal' = the day counted for the streak (inside the current chain, today's goal met, or ≥ 10 reviews).
 */
export function streakDays(daily, byDay, { today = dayKey(), days = 7 } = {}) {
  const chain = new Set();
  const last = daily?.lastActiveDate;
  if (last && (last === today || last === addDays(today, -1))) {
    for (let i = 0; i < (daily.streak || 0); i++) chain.add(addDays(last, -i));
  }
  if (daily?.date === today && daily.goalMet) chain.add(today);
  const out = [];
  for (let i = days - 1; i >= 0; i--) {
    const key = addDays(today, -i);
    const n = byDay.get(key)?.n ?? 0;
    const state = chain.has(key) || n >= GOAL_REVIEWS ? 'goal' : n > 0 ? 'active' : 'none';
    out.push({ key, n, state, today: i === 0 });
  }
  return out;
}

/**
 * Streak shown to the learner: the stored daily streak, or — when the review log says more
 * (practice reviews also count toward the 10-review rule) — the run of counted days that ends
 * today or yesterday. Keeps the number consistent with the week strip.
 */
export function visibleStreak(daily, byDay, { today = dayKey(), horizon = 400 } = {}) {
  const stored = daily?.lastActiveDate && (daily.lastActiveDate === today || daily.lastActiveDate === addDays(today, -1)) ? daily.streak || 0 : 0;
  const days = streakDays(daily, byDay, { today, days: horizon });
  let i = days.length - 1;
  if (days[i]?.state !== 'goal') i -= 1; // today not counted yet: the run may end yesterday
  let run = 0;
  for (; i >= 0 && days[i].state === 'goal'; i--) run += 1;
  return Math.max(stored, run);
}

/**
 * Reviews coming due on each of the next `days` days (today first; today includes overdue cards).
 * Returns [{ key, n }].
 */
export function dueForecast(items, { now = new Date(), days = 7 } = {}) {
  const today = dayKey(now);
  const counts = new Array(days).fill(0);
  for (const it of list(items)) {
    if (!it?.card?.due || !isDue(it, parseDay(addDays(today, days - 1)))) continue;
    const key = dayKey(new Date(it.card.due));
    const diff = Math.round((parseDay(key) - parseDay(today)) / 86_400_000);
    counts[Math.max(0, Math.min(days - 1, diff))] += 1;
  }
  return counts.map((n, i) => ({ key: addDays(today, i), n }));
}

/**
 * Words by level and status: { A1: { known, learning, total }, ... } for the words collection,
 * plus { other: { phrasal: {known, learning}, images: {...}, custom: {...} } }.
 * "learning" = learning + review (scheduled, not yet known). `totals` = manifest.counts.
 */
export function levelStats(items, totals = {}, levelOf = levelOfWord) {
  const levels = Object.fromEntries(LEVELS.map((l) => [l, { known: 0, learning: 0, total: Number(totals[l]) || 0 }]));
  const other = {
    phrasal: { known: 0, learning: 0 }, images: { known: 0, learning: 0 }, custom: { known: 0, learning: 0 }, colloc: { known: 0, learning: 0 },
  };
  for (const it of list(items)) {
    if (!it?.status || it.status === 'new' || it.status === 'paused') continue;
    const bucket = it.c === 'words' ? levels[levelOf(it.id)] : other[it.c];
    if (!bucket) continue;
    if (it.status === 'known') bucket.known += 1;
    else bucket.learning += 1;
  }
  return { levels, other };
}

/** Totals over a review log slice: { n, correct, pct, ms, days, byMode }. */
export function reviewTotals(reviewLog = [], { from = -Infinity, to = Infinity } = {}) {
  let n = 0;
  let correct = 0;
  let ms = 0;
  const days = new Set();
  const byMode = {};
  let answers = 0;
  for (const r of reviewLog) {
    if (!r || !(r.t >= from && r.t <= to)) continue;
    n += 1;
    ms += Math.min(120_000, Math.max(0, Number(r.ms) || 0));
    days.add(dayKey(new Date(r.t)));
    const m = r.mode || 'card';
    if (m === 'card') continue;
    answers++;
    const ok = Number(r.r) > 1;
    if (ok) correct += 1;
    byMode[m] = byMode[m] ?? { n: 0, correct: 0 };
    byMode[m].n += 1;
    if (ok) byMode[m].correct += 1;
  }
  return { n, answers, correct, pct: answers ? Math.round((correct / answers) * 100) : null, ms, days: days.size, byMode };
}

/** Last `days` days (oldest first) as [{ key, n, correct }]. */
export function dailySeries(byDay, { today = dayKey(), days = 30 } = {}) {
  const out = [];
  for (let i = days - 1; i >= 0; i--) {
    const key = addDays(today, -i);
    const d = byDay.get(key);
    out.push({ key, n: d?.n ?? 0, correct: d?.correct ?? 0 });
  }
  return out;
}

/** Longest run of consecutive days with any review. */
export function longestRun(byDay) {
  const keys = [...byDay.keys()].sort();
  let best = 0;
  let run = 0;
  let prev = null;
  for (const k of keys) {
    run = prev && addDays(prev, 1) === k ? run + 1 : 1;
    best = Math.max(best, run);
    prev = k;
  }
  return best;
}

/** «1 ч 25 мин» / «12 мин» / «меньше минуты». */
export function formatDuration(ms) {
  const min = Math.round((Number(ms) || 0) / 60_000);
  if (min < 1) return ms > 0 ? 'меньше минуты' : '0 мин';
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return `${m} мин`;
  return m ? `${h} ч ${m} мин` : `${h} ч`;
}

/** Levels the learner's daily path walks: their level, then the higher ones. */
export function levelPath(level) {
  const i = Math.max(0, LEVELS.indexOf(level));
  return LEVELS.slice(i);
}

/** Level prefixes of due word reviews (to warm level indexes and avoid loading search.json). */
export function reviewLevels(queue) {
  const out = new Set();
  for (const r of queue?.reviews ?? []) if (r.c === 'words') { const l = levelOfWord(r.id); if (l) out.add(l); }
  return [...out];
}

// ---------------------------------------------------------------- async loaders

/**
 * Level rows for the daily path: the learner's level, plus the next levels when it has fewer than
 * `need` words left to learn. Returns { rows, levels } — rows carry `level`.
 */
export async function loadLevelRows(level, { items, need = 10, maxSpill = SPILL_LEVELS } = {}) {
  const path = levelPath(level).slice(0, 1 + maxSpill);
  const rows = [];
  const levels = [];
  const map = items instanceof Map ? items : new Map(list(items).map((it) => [`${it.c}:${it.id}`, it]));
  let fresh = 0;
  for (const l of path) {
    let file;
    try {
      file = await getLevel(l);
    } catch (err) {
      if (!levels.length) throw err;
      break;
    }
    levels.push(l);
    for (const w of file.words || []) {
      rows.push({ ...w, level: l });
      const it = map.get(`words:${w.id}`);
      if (!it || it.status === 'new' || (!it.card && (it.status === 'learning' || it.status === 'review'))) fresh += 1;
    }
    if (fresh >= need) break;
  }
  return { rows, levels };
}

// ---------------------------------------------------------------- «Занятие дня»

/** Closeness of an item's level to the learner's: own level first, lower levels next, one level up last. */
const levelDistance = (level, learner) => {
  const i = LEVELS.indexOf(level);
  if (i < 0) return 0;
  const d = i - learner;
  return d === 0 ? 0 : d < 0 ? -d : d + 1.5;
};

/**
 * Candidates for the daily lesson, by collection (see daily-plan.js planDay):
 *   { candidates: { words, phrasal, colloc, custom, images }, items: [StudyItem], known: { ids, en }, errors }
 * Only the collections of the learner's choice are loaded. A file that cannot be loaded (offline, missing
 * from the manifest) leaves its collection empty and is reported in `errors`.
 */
export async function loadCandidates({ items, settings = {}, minutes = null } = {}) {
  const { set } = resolveContent(settings.dailyContent);
  const level = LEVELS.includes(settings.level) ? settings.level : 'A1';
  const li = LEVELS.indexOf(level);
  const all = list(items);
  const byKey = new Map(all.map((it) => [`${it.c}:${it.id}`, it]));
  const fresh = (c, id) => isFreshItem(byKey.get(`${c}:${id}`));
  const mins = minutes ?? (Number(settings.dailyMinutes) || 15);
  const need = Math.ceil((settings.dailyNew ?? 10) * Math.max(1, mins / 15)) + 6;
  const candidates = {};
  const adapted = [];
  const errors = [];
  let wordRows = [];

  const jobs = {
    async words() {
      const lv = await loadLevelRows(level, { items, need });
      wordRows = lv.rows;
      const out = lv.rows.map((w) => adaptWord(w, { level: w.level }));
      adapted.push(...out);
      candidates.words = out.map((it) => ({ c: 'words', id: it.id, level: it.level, fine: it.fine, item: it }));
    },
    async phrasal() {
      const data = await getPhrasal();
      const entries = (data.entries || []).filter((e) => fresh('phrasal', e.id));
      entries.sort((a, b) => levelDistance(a.level, li) - levelDistance(b.level, li));
      const out = entries.slice(0, CANDIDATE_LIMIT.phrasal).map((e) => adaptPhrasal(e, data));
      adapted.push(...out);
      candidates.phrasal = out.map((it, i) => ({
        c: 'phrasal', id: it.id, level: it.level, headEn: String(entries[i].en).split(' ')[0], item: it,
      }));
    },
    async colloc() {
      const { rows, patterns } = collocRows(await getColloc());
      const pick = rows
        .filter((r) => fresh('colloc', r.id) && LEVELS.indexOf(r.level) <= li + 1)
        .sort((a, b) => levelDistance(a.level, li) - levelDistance(b.level, li) || (b.n ?? 0) - (a.n ?? 0))
        .slice(0, CANDIDATE_LIMIT.colloc);
      const out = pick.map((r) => adaptColloc(r, { patterns }));
      adapted.push(...out);
      candidates.colloc = out.map((it) => ({ c: 'colloc', id: it.id, level: it.level, fine: it.fine, head: it.headId, item: it }));
    },
    async custom() {
      const out = itemsOf('custom').filter((p) => p.en && fresh('custom', p.id)).slice(0, CANDIDATE_LIMIT.custom).map(adaptCustom);
      adapted.push(...out);
      candidates.custom = out.map((it) => ({ c: 'custom', id: it.id, item: it }));
    },
    async images() {
      const data = await getImages();
      const out = (data.entries || []).filter((e) => fresh('images', e.id)).slice(0, CANDIDATE_LIMIT.images).map((e) => adaptImage(e, data));
      adapted.push(...out);
      candidates.images = out.map((it) => ({ c: 'images', id: it.id, item: it }));
    },
  };
  const names = [...set].filter((c) => jobs[c]);
  const results = await Promise.allSettled(names.map((c) => jobs[c]()));
  // a file the manifest does not list simply leaves its collection empty
  results.forEach((r) => { if (r.status === 'rejected' && r.reason?.code !== 'missing') errors.push(r.reason); });

  // Known words: ids (collocation heads) and English headwords (phrasal verbs, from the level files).
  const knownIds = new Set(all.filter((it) => it.c === 'words' && ['known', 'learning', 'review'].includes(it.status)).map((it) => it.id));
  const en = new Set();
  if (set.has('phrasal') && knownIds.size) {
    const files = await Promise.allSettled(LEVELS.slice(0, li + 1).map((l) => getLevel(l)));
    for (const f of files) for (const w of f.status === 'fulfilled' ? f.value.words ?? [] : []) if (knownIds.has(w.id)) en.add(String(w.en).toLowerCase());
    for (const w of wordRows) if (knownIds.has(w.id)) en.add(String(w.en).toLowerCase());
  }
  return { candidates, items: adapted, known: { ids: knownIds, en }, errors };
}

/**
 * The daily lesson: plan (lib/daily-plan.js) → queue for the session player.
 *   more — minutes of «Ещё N минут» (extra portion on top of the day's plan), or null
 */
async function buildDailyLesson({ items, settings, daily, reviewLog, now, more = null }) {
  const extra = Boolean(more);
  const cand = await loadCandidates({ items, settings, minutes: more });
  const plan = planDay({
    items, candidates: cand.candidates, reviewLog, settings, done: daily, now, minutes: more, extra, known: cand.known,
  });
  const empty = plan.reviews.length + plan.fresh.length === 0;
  if (empty && cand.errors.length && !list(items).some((it) => isDue(it, now))) throw cand.errors[0];
  const queue = { reviews: plan.reviews, fresh: plan.fresh, counts: plan.counts, minutes: plan.minutes, batch: plan.batch };
  const warm = reviewLevels(queue).filter((l) => !cand.items.some((it) => it.collection === 'words' && it.level === l));
  await Promise.allSettled(warm.map((l) => getLevel(l)));
  return {
    queue,
    collection: makeCollection(cand.items, { id: 'mixed' }),
    empty,
    sessionMode: extra ? 'learn' : 'daily',
    goal: !extra,
    estimate: plan.estimate,
  };
}

/**
 * Today's lesson plan for the «Сегодня» page: the same numbers the /learn session will run with
 * (pure; recomputed on every progress change from the loaded candidates).
 */
export function todayPlan({ items, loaded, settings = {}, daily = null, reviewLog = [], now = new Date() } = {}) {
  const today = dayKey(now);
  return planDay({
    items,
    candidates: loaded?.candidates ?? {},
    reviewLog,
    settings,
    done: daily?.date === today ? daily : {},
    now,
    known: loaded?.known ?? null,
  });
}

/**
 * Builds the queue for /learn or /review.
 *   mode: 'learn' | 'review'
 *   query: parseLearnQuery() result
 *   extra: «Ещё N слов» — new words only, today's caps ignored
 * Returns { queue, collection, title, sessionMode, goal, empty }.
 */
export async function buildLearnPlan({
  mode = 'learn', query = parseLearnQuery(), items, settings = {}, daily = null, reviewLog = [], now = new Date(), extra = false,
} = {}) {
  const today = dayKey(now);
  const done = daily?.date === today ? daily : {};
  const review = mode === 'review';
  // «Занятие дня»: the plain /learn (and «Ещё 5 минут») is planned by lib/daily-plan.js
  if (!review && !query.scoped && !query.n) {
    return buildDailyLesson({ items, settings, daily: done, reviewLog, now, more: query.more ?? (extra ? EXTRA_MINUTES : null) });
  }
  const { collection: c, level, scope, n } = query;
  const plain = !query.scoped;
  const freshCap = review ? 0 : extra ? n ?? MORE_N : n ?? (settings.dailyNew ?? 10);
  const capsDone = {
    reviewsDone: review ? 0 : done.reviewsDone ?? 0,
    newDone: plain && !n && !extra ? done.newDone ?? 0 : 0,
  };
  const qs = { ...settings, dailyNew: freshCap };
  const all = list(items);

  let collection;
  let rows;
  let match;
  if (c === 'words') {
    if (level) {
      collection = await loadCollection('words', { levels: [level] });
      rows = collection.items;
    } else {
      const need = Math.max(0, freshCap - capsDone.newDone);
      let lv = { rows: [], levels: [] };
      if (!review && need > 0) {
        try {
          lv = await loadLevelRows(settings.level || 'A1', { items, need });
        } catch (err) {
          // Offline and the level is not cached: still run the due reviews when there are any.
          if (!all.some((it) => isDue(it, now))) throw err;
        }
      }
      rows = lv.rows.map((w) => adaptWord(w, { level: w.level }));
      collection = review ? null : makeCollection(rows, { id: 'words' });
    }
    match = scopeMatcher('words', scope ?? level);
  } else {
    collection = await loadCollection(c);
    rows = collection.items;
    match = scopeMatcher(c, scope);
  }

  const byKey = new Map(all.map((it) => [`${it.c}:${it.id}`, it]));
  const inScope = (it) => {
    if (plain) return true;
    if (it.c !== c) return false;
    const si = c === 'words' ? collection?.get?.(`words:${it.id}`) ?? { id: it.id, level: levelOfWord(it.id) } : collection.get(`${c}:${it.id}`);
    if (!si && c !== 'custom') return false;
    return match(si ?? it, it);
  };
  const levelWords = rows
    .filter((it) => match(it, byKey.get(it.key)))
    .map((it) => ({ c: it.collection, id: it.id }));

  // New words: checked against all progress (studied words are skipped); reviews: only in scope.
  const freshPart = buildDailyQueue({ items: all, levelWords, settings: { ...qs, dailyReviewMax: 0 }, done: capsDone, now });
  const reviewPart = extra
    ? { reviews: [], counts: { due: 0 } }
    : buildDailyQueue({ items: all.filter(inScope), levelWords: [], settings: { ...qs, dailyNew: 0 }, done: capsDone, now });
  const queue = {
    reviews: reviewPart.reviews,
    fresh: freshPart.fresh,
    counts: { reviews: reviewPart.reviews.length, fresh: freshPart.fresh.length, due: reviewPart.counts.due },
    minutes: estimateMinutes(reviewPart.reviews.length, freshPart.fresh.length),
  };

  // Warm the level indexes of review words so resolving them does not need search.json.
  const warm = reviewLevels(queue).filter((l) => !(collection?.id === 'words' && rows.some((r) => r.level === l)));
  await Promise.allSettled(warm.map((l) => getLevel(l)));

  return {
    queue,
    collection: collection ?? null,
    empty: queue.reviews.length + queue.fresh.length === 0,
    sessionMode: review ? 'review' : plain && !extra && !n ? 'daily' : 'learn',
    goal: !review && plain && !extra && !n,
  };
}

/**
 * Today's daily queue from preloaded level rows (pure; «Сегодня» recomputes it on every
 * progress change). Same numbers as the plain /learn session.
 */
export function todayQueue({ items, rows = [], settings = {}, daily = null, now = new Date() } = {}) {
  const today = dayKey(now);
  const done = daily?.date === today ? daily : {};
  return buildDailyQueue({
    items,
    levelWords: rows.map((r) => ({ c: 'words', id: r.id })),
    settings,
    done: { newDone: done.newDone ?? 0, reviewsDone: done.reviewsDone ?? 0 },
    now,
  });
}
