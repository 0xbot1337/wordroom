// Client state (ARCHITECTURE §3): signals mirrored to IndexedDB.
// - progress: Map '<collection>:<id>' → progress item (storage key 'p:<collection>:<id>')
// - settings, daily, focus, theory: synced objects with updatedAt (last-writer-wins)
// - reviews: append-only log (last 20 000 kept locally)
// - auth, sync, offline: device-local
// Writes are debounced (300 ms) and flushed on visibilitychange(hidden) / pagehide, and joined with what other tabs
// have stored (the comment above defaultSync).
// Never mutate a signal's value in place: always assign a new object.
import { signal, computed, batch } from '@preact/signals';
import { storage as defaultStorage, createStorage, storageKind } from './storage.js';
import { dayKey, addDays } from './date.js';
import { upgradeSettings } from './limits.js';
import { joinResults, holdsWord, joinList, joinOwn, joinReviews, joinWord, mergeObject, reviewId, same } from './merge.js';
import { fitNotes } from '../views/focus/focus-logic.js';
import { joinRows } from '../views/exams/prep/log.js';

export const COLLECTION_IDS = ['words', 'phrasal', 'images', 'custom', 'colloc'];
export const SYNCED_KEYS = ['settings', 'daily', 'focus', 'theory'];
export const REVIEWS_LIMIT = 20_000;
export const FLUSH_DELAY = 300;
/** A deletion the server knows is remembered a while longer: another tab may still be about to store the value from before. */
const KEEP_TOMBSTONES = 7 * 86_400_000;

export const DEFAULT_SETTINGS = Object.freeze({
  name: '',
  theme: 'system', // light | dark | system
  look: null, // style, colour, layout… (lib/looks.js); null: the default look
  level: 'A1',
  dailyNew: 10, // new words and reviews of a daily lesson (lib/daily-plan.js limitsOf)
  dailyReviews: null, // null: the default, or `dailyReviewMax` of an older profile
  retention: 0.9,
  direction: 'en-ru',
  voice: 'heart',
  rate: 1,
  autoplay: true,
  listening: true, // false: lessons and reviews have no tasks by ear (the words keep their sound)
  hideSentence: false, // true: a sentence with a gap is hidden until the learner opens it
  recallFirst: false, // true: options and meanings in the exercises open only after a try to recall
  reader: null, // { size, line } of long texts; null: as designed
  adult: null, // the day the learner confirmed being 18: opens the section of strong language
  music: { track: 'quiet', volume: 0.45 },
  onboardingDone: false,
  placement: null,
  goal: null, // one of GOALS (lib/route.js); null: taken from the exam or the older route
  minutes: null, // minutes of study a day for the route; null: 20
  routeStart: null, // the first day of the 12 weeks
  immersion: 'ru', // language of the interface texts of tasks: lib/immersion.js
  exam: null, // { id, date: 'YYYY-MM-DD' | null }: the exam the learner prepares for
  // v3 (spec/v3-plan.md): content of the daily lesson, hidden translations, focus panel, guide tour.
  dailyContent: ['words', 'phrasal', 'colloc'],
  showTranslations: false,
  focusPanel: false, // the panel «Фокус» stays beside the page on wide screens
  tour: {},
  // Words missing from the dictionary are sent without a link to the learner (lib/word-reports.js).
  shareWords: true,
  updatedAt: 0,
});

export const defaultDaily = (today = dayKey()) => ({
  date: today,
  newDone: 0,
  reviewsDone: 0,
  minutes: 0,
  goalMet: false, // the day counts for the streak
  lessonDone: false, // the daily lesson was finished: nothing more is planned today
  streak: 0,
  lastActiveDate: null,
  updatedAt: 0,
});

export const defaultFocus = () => ({
  goal: '',
  duration: 25,
  quickNote: '',
  notes: [],
  days: {},
  seenIntro: false,
  updatedAt: 0,
});

/** Grammar and speaking progress (spec/v3-plan.md F7); exams: views/exams/progress.js. */
export const defaultTheory = () => ({ grammar: {}, speaking: {}, exams: {}, reading: {}, days: {}, slips: {}, themes: {}, updatedAt: 0 });

// Storage key 'sync': the sync cursor and the queue of unsent changes.
// - pending: keys whose value the server does not have yet; tombstones: when a deleted key was deleted, also some time
//   after the server knows it;
// - reviewQueue: ids ('<k>|<t>') of reviews recorded on this device and not yet accepted by the server. Reviews pulled
//   from the server never enter it. syncedUser: the account the cursor and the queue belong to (null until the first
//   successful sync);
// - newAccount: true when the first complete answer of the server held no progress, until the guest's has moved in
//   (adoptGuest) or another device has brought progress (lib/sync.js). Once false, it stays so.
//
// Several tabs share these records, each with its own copy in memory, so no tab ever stores its copy as it is:
// - write() is the only way into the storage. One transaction reads the stored records, joins them with this tab's own
//   changes and puts data and queue back together: a word, a log of answers — the newer one (rows of both for the log;
//   a note, a list or a tag added to the older word stays),
//   reviews — all of both, settings, daily, focus, theory — field by field against `base`, the object as this tab last
//   saw it in the storage (lib/merge.js);
// - a tab adds to the queue only what it stands for itself (`own`) and takes out only what the server has accepted
//   (`change.accepted`: key → version), and only while the stored value is not newer than that version. A join that
//   nobody has sent gets a version of its own, so an answer of the server to an older version never covers it;
// - before every push, and before an answer of the server is applied, refresh() stores what is new here and takes the
//   stored records into the memory. So any tab sends the unsent changes of all, also of a tab closed offline; whatever is
//   sent contains everything stored until then, and a later change of any tab has a later version than the sent one.
//   The cursor stays the tab's own: it says what this memory has seen;
// - 'marks' { n, clears, at, got }: number of writes (did another tab write?), how often the review log was cleared, the
//   versions of the four objects and the last versions of the server they contain. Only this version writes it: an
//   object with another version was stored by a tab with an older build, which knows nothing of joining, and then
//   everything of both copies stays.
// Nothing is announced to other tabs except changes of `prep`, and hearing one never causes a write, so there are no
// endless answers. Two tabs may send the same entry twice: the server keeps the first.
export const defaultSync = () => ({ cursor: 0, lastSync: 0, pending: [], tombstones: {}, reviewQueue: [], syncedUser: null });

export { reviewId };

export function defaultItem(c, id) {
  return {
    c,
    id,
    status: 'new',
    card: null,
    fav: false,
    hard: false,
    notes: { association: '', memory: '', personalExample: '', source: '' },
    lists: { collocations: [], synonyms: [], antonyms: [], family: [] },
    registers: [],
    tags: [],
    firstSeen: null,
    updatedAt: 0,
  };
}

// ---------------------------------------------------------------- signals
export const progress = signal(new Map());
// Independent FSRS cards. Never enter the English queue, counters or review log.
export const german = signal(new Map());
export function restoreGerman(entries) {
  if (!entries.length) return;
  const next = new Map(german.peek());
  for (const [id, item] of entries) {
    next.set(id, {...item,updatedAt:stamp(next.get(id)?.updatedAt)});
    touch('de:'+id);
  }
  german.value = next;
  enqueue(entries.map(([id]) => 'de:'+id));
  for (const [id] of entries) emit({key:'de:'+id,value:next.get(id),deleted:false,source:'local'});
}
export function updateGerman(id, patch) {
  const key='de:'+id;
  const previous=german.value.get(id);
  const value={...previous,...patch,updatedAt:stamp(previous?.updatedAt)};
  german.value=new Map(german.value).set(id,value);
  touch(key,{pending:true});
  emit({key,value,deleted:false,source:'local'});
  void flush();
  return value;
}
/**
 * Exam preparation: answers, attempts and the plan, «<exam>:log:<device>:<n>», «<exam>:try:<id>», «<exam>:plan»
 * (views/exams/prep/log.js). Storage and sync keys carry «prep:» in front.
 */
export const prep = signal(new Map());
/** Writes values and removes keys in one step: savePrep([[key, value]…], [keys to drop]). */
export function savePrep(entries, drop = []) {
  const next = new Map(prep.peek()), gone = drop.filter((k) => next.has(k));
  for (const [key, value] of entries) next.set(key, { ...value, updatedAt: stamp(next.get(key)?.updatedAt ?? localStamp(`prep:${key}`)) });
  const goneAt = new Map(gone.map((k) => [`prep:${k}`, stamp(next.get(k).updatedAt)]));
  for (const key of gone) next.delete(key);
  prep.value = next;
  for (const [key] of entries) touch(`prep:${key}`, { pending: true });
  if (gone.length) {
    enqueue(gone.map((k) => `prep:${k}`), goneAt);
    for (const key of gone) touch(`prep:${key}`);
  }
  for (const [key] of entries) emit({ key: `prep:${key}`, value: next.get(key), deleted: false, source: 'local' });
  for (const key of gone) emit({ key: `prep:${key}`, value: null, deleted: true, source: 'local' });
  tellTabs([...entries.map(([key]) => ({ key, value: next.get(key) })), ...gone.map((key) => ({ key, value: null, updatedAt: syncMeta.value.tombstones[`prep:${key}`] }))]);
  void flush();
}

// Tabs of one browser share the device name, so they write the same piece of the log, each from its own copy in memory.
// Every change of `prep` is told to the other tabs at once: otherwise the last one to write would erase their answers.
let tabs = null;
let held = null; // messages that came while the storage was being read
function openTabs() {
  if (tabs || typeof window === 'undefined' || !window.BroadcastChannel) return;
  tabs = new window.BroadcastChannel('wr-prep');
  tabs.unref?.(); // Node (tests): an open channel must not keep the process alive
  tabs.onmessage = (e) => (held ? held.push(e.data) : fromTab(e.data));
}
function tellTabs(changes) {
  if (changes.length) tabs?.postMessage({ profile: prefix, changes });
}
/** What another tab has saved. It is in the storage already, so only the memory and the queue of the sync change here. */
function fromTab(data) {
  if (data?.profile !== prefix || !Array.isArray(data.changes)) return;
  const next = new Map(prep.peek()), done = [], more = [];
  for (const { key, value, updatedAt } of data.changes) {
    const mine = next.get(key);
    // Both tabs wrote before they heard of each other: the rows of both stay, and the other tab gets them back.
    const rows = value && mine && key.includes(':log:') ? joinRows(value.rows, mine.rows) : null;
    if (rows && rows.length > value.rows.length) more.push([key, { ...value, rows }]);
    else if ((mine?.updatedAt ?? 0) > (value?.updatedAt ?? updatedAt ?? 0)) continue;
    if (value) next.set(key, value); else next.delete(key);
    done.push({ key: `prep:${key}`, value, updatedAt });
  }
  if (!done.length) return;
  prep.value = next;
  const meta = syncMeta.value, tombstones = { ...(meta.tombstones || {}) };
  for (const x of done) if (x.value) delete tombstones[x.key]; else tombstones[x.key] = x.updatedAt;
  // Only in memory: the other tab stores the value and its place in the queue itself.
  syncMeta.value = { ...meta, tombstones, pending: [...new Set([...meta.pending, ...done.map((x) => x.key)])] };
  for (const x of done) emit({ key: x.key, value: x.value, deleted: !x.value, source: 'tab' });
  if (more.length) savePrep(more);
}
export const settings = signal({ ...DEFAULT_SETTINGS });
export const daily = signal(defaultDaily());
export const reviews = signal([]);
export const focus = signal(defaultFocus());
export const theory = signal(defaultTheory());
export const auth = signal(null);
export const syncMeta = signal(defaultSync());
// Device-only checkpoint. Flush alongside the progress it describes.
export const lessonDraft = signal(null);
export function saveLesson(value) {
  lessonDraft.value = value;
  touch('lessonDraft');
  void flush();
}
export const offlineMeta = signal({ levels: {} });
export const online = signal(typeof navigator === 'undefined' ? true : navigator.onLine !== false);
export const loaded = signal(false);

export const user = computed(() => auth.value?.user ?? null);
export const isSignedIn = computed(() => Boolean(auth.value?.user));

// ---------------------------------------------------------------- keys
export const itemKey = (c, id) => `p:${c}:${id}`;
export const progressKey = (c, id) => `${c}:${id}`;

/** 'p:words:A1:you' → {c:'words', id:'A1:you'}; also accepts 'words:A1:you'. */
export function parseItemKey(key) {
  const k = key.startsWith('p:') ? key.slice(2) : key;
  const i = k.indexOf(':');
  return i < 0 ? null : { c: k.slice(0, i), id: k.slice(i + 1) };
}

export const isSyncedKey = (key) => key.startsWith('de:') || key.startsWith('prep:') || key.startsWith('p:') || SYNCED_KEYS.includes(key);

// ---------------------------------------------------------------- internals
let storage = defaultStorage;
// Legacy keys stay in the original profile. Profiles created later use their own prefix.
let prefix = '';
const ownerOf = account => String(account?.user?.id ?? 'guest');
const scoped = k => k!=='auth' && k!=='offline';
const profileKey = k => scoped(k) ? prefix+k : k;
const dirty = new Set();
/** Unsent changes this tab stands for: loaded with the profile or made here. They go into the stored queue with every write. */
let own = { keys: new Set(), reviews: new Set() };
/** Reviews recorded here and never stored: only these are news after another tab has cleared the log. */
let unstored = new Set();
/**
 * What has happened since the last write and is not in the signals. accepted: key → version the server has;
 * reviews: ids it has; meta: cursor and the other fields of 'sync'; restart: the cursor goes back; cleared: the review log
 * was cleared; pulled: objects as they were after an answer of the server was applied or the guest's progress moved in,
 * without later changes made here; moved: records of the guest taken over, own name → { at: stored key, value,
 * as: the object in the account }; goal: the day on which a goal was finished here.
 */
const newChange = () => ({ accepted: new Map(), reviews: new Set(), meta: {}, restart: false, cleared: false, pulled: new Map(), moved: new Map(), goal: null });
let change = newChange();
/** Records of the guest (as in `moved`) which an account has on the server, left behind because the storage could not be written. */
let copied = null;
/** The guest's records have been compared with this account since it was opened (adoptGuest). */
let compared = false;
/** The storage that could not be read at startup: this tab works in memory (reconnect). `warned`: a sign-in was refused because of it. */
let unread = null, warned = false;
/** settings, daily, focus, theory and every item as this tab last saw them in the storage. */
const base = new Map();
/** The counters of 'marks' this memory has seen. */
let seen = { n: 0, clears: 0 };
let writeFailed = false;
let flushTimer = null;
let flushing = Promise.resolve();
const listeners = new Set();
let lifecycleAttached = false;

const stamp = (prev = 0, now = Date.now()) => Math.max(now, (prev || 0) + 1);

function emit(change) {
  for (const fn of listeners) {
    try { fn(change); } catch (err) { console.error('[wordroom] store listener failed', err); }
  }
}

function scheduleFlush() {
  if (flushTimer) return;
  flushTimer = setTimeout(() => { flushTimer = null; flush(); }, FLUSH_DELAY);
}

function touch(key, { pending = false } = {}) {
  dirty.add(key);
  if (pending) addPending(key);
  scheduleFlush();
}

function addPending(key) {
  const meta = syncMeta.value;
  own.keys.add(key);
  if (!meta.pending.includes(key) || (meta.tombstones && key in meta.tombstones)) enqueue([key]);
}

/** Puts changed keys into the queue; `goneAt`: key → when it was deleted, later than the value it removes even if the clock is behind. */
function enqueue(keys, goneAt = null) {
  const meta = syncMeta.value, pending = new Set(meta.pending), tombstones = { ...(meta.tombstones || {}) };
  for (const key of keys) {
    own.keys.add(key);
    pending.add(key);
    if (goneAt) tombstones[key] = goneAt.get(key); else delete tombstones[key];
  }
  syncMeta.value = { ...meta, pending: [...pending], tombstones };
  dirty.add('sync');
}

/** The server has `key` at this version: the entry leaves the queue, unless the value is newer (write() checks the stored one too). */
function accept(entries, sent = false) {
  const meta = syncMeta.value, done = new Set();
  for (const { key, at } of entries) {
    change.accepted.set(key, Math.max(at, change.accepted.get(key) ?? 0));
    if (sent && localStamp(key) > at) continue;
    done.add(key);
    own.keys.delete(key);
  }
  if (meta.pending.some((k) => done.has(k))) syncMeta.value = { ...meta, pending: meta.pending.filter((k) => !done.has(k)) };
  touch('sync');
}

function valueOf(key) {
  switch (key) {
    case 'settings': return settings.value;
    case 'daily': return daily.value;
    case 'focus': return focus.value;
    case 'lessonDraft': return lessonDraft.value;
    case 'theory': return theory.value;
    case 'reviews': return reviews.value;
    case 'auth': return auth.value ?? undefined;
    case 'sync': return syncMeta.value;
    case 'offline': return offlineMeta.value;
    default:
      if (key.startsWith('de:')) return german.value.get(key.slice(3));
      if (key.startsWith('p:')) return progress.value.get(key.slice(2));
      if (key.startsWith('prep:')) return prep.value.get(key.slice(5));
      return undefined;
  }
}

/** Writes every dirty key now. Safe to call often. */
export function flush() {
  if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
  if (dirty.size) flushing = flushing.then(write);
  return flushing;
}

/** How the four objects look in memory, whatever version stored them. */
const OBJECTS = {
  settings: { signal: settings, read: (v) => ({ ...DEFAULT_SETTINGS, ...upgradeSettings(v || {}) }) },
  daily: { signal: daily, read: (v) => rollDaily(v ? { ...defaultDaily(), ...v } : defaultDaily(), dayKey()) },
  focus: { signal: focus, read: (v) => ({ ...defaultFocus(), ...(v || {}) }) },
  theory: { signal: theory, read: (v) => ({ ...defaultTheory(), ...(v || {}) }) },
};
const isItem = (key) => key.startsWith('p:') || key.startsWith('de:') || key.startsWith('prep:');
const versionOf = (v) => Number(v?.updatedAt) || 0;

/** Joins an object of this tab with the stored one: { value, fresh } of mergeObject. `contained`: `pulled` is in the stored one already. */
function joinObject(key, raw, mine, from, marks, pulled = null, accepted = undefined, goal = null, contained = false) {
  // Written by a tab of an older build: what it began with is unknown.
  const known = from && versionOf(raw) !== versionOf(from) && marks.at?.[key] !== versionOf(raw) ? null : from, stored = OBJECTS[key].read(raw);
  if (!pulled) return joinParts(key, stored, mine, known, { goal, accepted: accepted === versionOf(mine) });
  // Another tab has stored it before, and its later changes count: only what was done here since is news.
  contained ||= (key === 'settings' || key === 'focus') && marks.got?.[key] >= versionOf(pulled);
  if (known && contained) return joinParts(key, stored, mine, pulled, { goal });
  // What the server sent may hold the same work as the stored value; what was done here after it is added to both.
  const first = joinParts(key, stored, pulled, known, { goal, sum: false, accepted: accepted === versionOf(pulled) });
  if (mine === pulled) return first;
  const second = joinParts(key, first.value, mine, pulled, { goal });
  return { value: second.value, fresh: first.fresh || second.fresh };
}
function joinParts(key, stored, mine, known, options) {
  if (key === 'daily') {
    const day = [stored.date, mine.date].sort().at(-1);
    [stored, mine, known] = [stored, mine, known].map((d) => d && rollDaily(d, day));
  }
  return mergeObject(key, { base: known, stored, mine, ...options });
}

/**
 * Joins a word, a German card or a record of the exam preparation with the stored one; `accepted`: the version the server
 * has, `from`: the record as this tab last saw it in the storage.
 */
function joinItem(key, stored, mine, accepted, from = null) {
  const at = versionOf(mine), there = versionOf(stored);
  // Another tab has changed the word since. What the server sent (`accepted`) is later than both and stays as it is.
  if (!key.startsWith('prep:') && at !== accepted && there !== versionOf(from)) {
    const [earlier, later] = there > at ? [mine, stored] : [stored, mine], value = joinOwn(blankOf(key), from, earlier, later);
    if (value !== later) return { value: { ...value, updatedAt: Math.max(at, there) + 1 }, fresh: true };
  }
  if (key.includes(':log:') && key.startsWith('prep:') && Array.isArray(stored.rows) && Array.isArray(mine.rows)) {
    const rows = joinRows(stored.rows, mine.rows);
    if (rows.length > stored.rows.length && rows.length > mine.rows.length) return { value: { ...mine, rows, updatedAt: Math.max(at, there) + 1 }, fresh: true };
    if (rows.length > mine.rows.length) return there > at ? { value: stored } : { value: { ...stored, updatedAt: at + 1 }, fresh: true };
    if (rows.length > stored.rows.length) return at > there ? { value: mine } : { value: { ...mine, updatedAt: there + 1 }, fresh: true };
  }
  if (there > at) return { value: stored };
  // Two different values of one millisecond must not share a version; what came from the server keeps its own.
  return there === at && at !== accepted && !same(stored, mine) ? { value: { ...mine, updatedAt: at + 1 }, fresh: true } : { value: mine };
}

/** `newAccount` of the storage and of this tab: once false, it stays so. */
const isNew = (stored, mine) => (stored === false ? false : mine ?? stored);

/** One write, the only one there is: the changes of this tab and the stored records joined in a single transaction. */
async function write() {
  if (!dirty.size) return;
  const scope = prefix, disk = storage, keys = [...dirty], now = change, { clears } = seen;
  const from = new Map(keys.map((k) => [k, base.get(k)])); // load() may change the profile before this write ends
  const mine = new Map(keys.map((k) => [k, valueOf(k) ?? null]));
  const unsent = { keys: [...own.keys], reviews: new Set(own.reviews) }, news = new Set(unstored), gone = syncMeta.peek().tombstones ?? {};
  dirty.clear();
  change = newChange();
  const name = (k) => (scoped(k) ? scope + k : k);
  let n = 0, cleared = 0, other = false; // other: something stored is not what this memory holds
  try {
    await disk.transact([...new Set([...keys, ...now.accepted.keys(), 'sync', 'marks'].map(name).concat([...now.moved.values()].map((x) => x.at)))], (stored) => {
      const got = (k) => stored.get(name(k)) ?? null, final = new Map(), del = [];
      const old = { ...defaultSync(), ...got('sync') }, marks = { n: 0, clears: 0, at: {}, ...got('marks') };
      // After a clearing in another tab this memory still holds the old log: only what was never stored is news.
      const wiped = !now.cleared && marks.clears > clears, mineOnly = wiped ? news : unsent.reviews;
      const pending = new Set([...old.pending, ...unsent.keys]), tombstones = { ...old.tombstones };
      let queue = new Set([...(now.cleared ? [] : old.reviewQueue), ...mineOnly]);
      for (const id of now.reviews) queue.delete(id);

      for (const [k, value] of mine) {
        const there = got(k), accepted = now.accepted.get(k);
        if (k === 'sync') continue;
        if (k === 'reviews') {
          const list = wiped ? value.filter((r) => news.has(reviewId(r))) : value;
          const log = now.cleared ? list : joinReviews(there ?? [], list, REVIEWS_LIMIT), ids = new Set(log.map(reviewId));
          final.set(k, log);
          other ||= log !== value;
          queue = new Set([...queue].filter((id) => ids.has(id)));
          if (now.cleared) marks.clears += 1;
        } else if (OBJECTS[k]) {
          const guest = now.moved.get(k), taken = Boolean(guest) && guest.as === now.pulled.get(k) && stored.get(guest.at) === undefined; // by another tab
          const { value: joined, fresh } = there ? joinObject(k, there, value, from.get(k), marks, now.pulled.get(k), accepted, k === 'daily' ? now.goal : null, taken) : { value };
          final.set(k, joined);
          other ||= versionOf(joined) !== versionOf(value) || !same(joined, value);
          marks.at = { ...marks.at, [k]: versionOf(joined) };
          if (fresh) pending.add(k);
        } else if (!isItem(k)) {
          if (value === null) del.push(k); else final.set(k, value);
        } else if (value === null) {
          const at = gone[k] ?? accepted ?? 0;
          if (there && at && versionOf(there) > at) { other = true; continue; } // changed in another tab after it was deleted here
          del.push(k);
          if (gone[k]) tombstones[k] = Math.max(gone[k], tombstones[k] ?? 0);
        } else if (there) {
          // A server answer does not acknowledge a different tab's pending note.
          const saved = readItem(k, there);
          const confirmed = pending.has(k) && !k.startsWith('prep:') ? undefined : accepted;
          const { value: joined, fresh } = joinItem(k, saved, value, confirmed, from.get(k));
          if (joined !== saved) final.set(k, joined);
          other ||= joined !== value;
          if (fresh) pending.add(k);
        } else if (!(tombstones[k] > versionOf(value))) { // else: deleted in another tab later
          final.set(k, value);
          delete tombstones[k];
        } else other = true;
      }
      for (const [k, at] of now.accepted) {
        const value = del.includes(k) ? null : final.get(k) ?? got(k);
        if ((value ? versionOf(value) : tombstones[k] ?? 0) <= at) pending.delete(k);
        if (OBJECTS[k]) marks.got = { ...marks.got, [k]: Math.max(at, marks.got?.[k] ?? 0) };
      }
      for (const k of Object.keys(tombstones)) if (!pending.has(k) && tombstones[k] < Date.now() - KEEP_TOMBSTONES) delete tombstones[k];
      const { cursor = 0, lastSync = 0, ...rest } = now.meta;
      const sync = {
        ...old, ...rest, newAccount: isNew(old.newAccount, rest.newAccount), pending: [...pending], tombstones, reviewQueue: [...queue].slice(-REVIEWS_LIMIT),
        cursor: now.restart ? cursor : Math.max(old.cursor || 0, cursor), lastSync: now.restart ? lastSync : Math.max(old.lastSync || 0, lastSync),
      };
      delete sync.reviewsPushed; // of older builds: upgradeSyncMeta has made a queue of it
      marks.n += 1;
      ({ n, clears: cleared } = marks);
      // The guest's records go in the step that stores them in the account; one changed since it was read stays.
      const left = [...now.moved].filter(([k, x]) => (!isItem(k) || final.has(k) || got(k) || tombstones[k] >= versionOf(x.value)) && same(stored.get(x.at) ?? null, x.value)).map(([, x]) => x.at);
      return { set: [...final, ['sync', sync], ['marks', marks]].map(([k, v]) => [name(k), v]), del: [...del.map(name), ...left] };
    });
    if (disk !== storage) return; // the tests have started anew
    writeFailed = false;
    if (scope !== prefix) return;
    for (const k of keys) if (OBJECTS[k] || isItem(k)) { if (mine.get(k)) base.set(k, mine.get(k)); else base.delete(k); }
    for (const id of news) unstored.delete(id);
    // Another write in between, or a join: refresh() has something to read.
    seen = { n: n === seen.n + 1 && !other ? n : Math.min(seen.n, n - 1), clears: now.cleared ? cleared : clears };
  } catch (err) {
    console.warn('[wordroom] could not save progress', err);
    writeFailed = true;
    if (scope !== prefix) return;
    for (const k of keys) dirty.add(k);
    const late = change;
    change = {
      accepted: new Map([...now.accepted, ...late.accepted]), reviews: new Set([...now.reviews, ...late.reviews]), meta: { ...now.meta, ...late.meta },
      restart: now.restart || late.restart, cleared: now.cleared || late.cleared, pulled: new Map([...now.pulled, ...late.pulled]),
      moved: new Map([...now.moved, ...late.moved]), goal: late.goal ?? now.goal,
    };
  }
}

/** Takes what other tabs have stored into the memory of this one, with the whole queue (lib/sync.js). Cheap when there is nothing new. */
export async function refresh() {
  for (let i = 0; i < 5; i++) {
    flush();
    flushing = flushing.then(adopt).catch((err) => { console.warn('[wordroom] could not read the changes of other tabs', err); });
    await flushing;
    if (!dirty.size || writeFailed) return;
  }
}
/**
 * Changed a moment ago and not stored yet: it is not sent before it is joined with the stored value, otherwise the server
 * would hold a newer version without the work of another tab. A device that cannot store anything still sends.
 */
export const isUnsaved = (key) => dirty.has(key) && !writeFailed;

async function adopt() {
  const scope = prefix, disk = storage;
  const [marks0, sync0] = await storage.getMany([profileKey('marks'), profileKey('sync')]);
  const view = { keys: new Set(syncMeta.peek().pending), reviews: new Set(syncMeta.peek().reviewQueue) };
  const there = { keys: new Set(sync0?.pending), reviews: new Set(sync0?.reviewQueue) };
  const within = (a, b) => [...a].every((x) => b.has(x));
  if (scope !== prefix || disk !== storage || !sync0) return;
  if ((marks0?.n ?? 0) === seen.n && ['keys', 'reviews'].every((k) => within(there[k], view[k]) && within(own[k], there[k]))) return;
  const got = ofProfile((await storage.entries()) ?? [], scope);
  if (scope !== prefix || disk !== storage || !got.has('sync')) return; // also when the read has failed
  const marks = { n: 0, clears: 0, at: {}, ...got.get('marks') }, sync = { ...defaultSync(), ...got.get('sync') };
  const maps = { 'p:': new Map(progress.peek()), 'de:': new Map(german.peek()), 'prep:': new Map(prep.peek()) };
  const place = (key) => { const head = Object.keys(maps).find((h) => key.startsWith(h)); return [maps[head], key.slice(head.length)]; };
  const meta = syncMeta.peek(), news = [], again = [];
  const take = (key, value) => {
    const [map, id] = place(key);
    if (value) { map.set(id, value); base.set(key, value); } else { map.delete(id); base.delete(key); }
    news.push([key, value]);
  };

  for (const [key, raw] of got) {
    if (!isItem(key) || (key.startsWith('p:') && !parseItemKey(key))) continue;
    const mine = valueOf(key) ?? null, at = versionOf(raw);
    if (!mine) { if (!(meta.tombstones?.[key] >= at) && !dirty.has(key)) take(key, readItem(key, raw)); continue; }
    if (!dirty.has(key)) { if (at > versionOf(mine)) take(key, readItem(key, raw)); continue; }
    const { value } = joinItem(key, readItem(key, raw), mine, change.accepted.get(key), base.get(key)); // changed here and not stored yet
    if (value !== mine) take(key, value);
    base.set(key, readItem(key, raw));
  }
  for (const [key, at] of Object.entries(sync.tombstones)) if (isItem(key) && !got.has(key) && !dirty.has(key) && valueOf(key) && versionOf(valueOf(key)) <= at) take(key, null);

  const objects = [];
  for (const [key, { signal: sig, read }] of Object.entries(OBJECTS)) {
    const raw = got.get(key), mine = sig.peek(), from = base.get(key);
    if (!raw) continue;
    const stored = read(raw), { value, fresh } = joinObject(key, raw, mine, from, marks, change.pulled.get(key), change.accepted.get(key), key === 'daily' ? change.goal : null);
    const plain = !dirty.has(key) && from && same({ ...mine, updatedAt: 0 }, { ...from, updatedAt: 0 }) && (marks.at[key] === versionOf(raw) || versionOf(raw) === versionOf(from));
    const next = plain ? stored : value;
    base.set(key, stored);
    if (!plain && fresh) again.push(key);
    else if (!plain && !same(next, stored)) dirty.add(key);
    if (!same(next, mine)) objects.push([key, sig, next]);
  }
  let log = null;
  if (!change.cleared) {
    const stored = Array.isArray(got.get('reviews')) ? got.get('reviews') : [], mine = reviews.peek(), wiped = marks.clears > seen.clears;
    if (wiped) { const queue = new Set(sync.reviewQueue); own.reviews = new Set([...own.reviews].filter((id) => unstored.has(id) || queue.has(id))); }
    log = joinReviews(stored, wiped ? mine.filter((r) => unstored.has(reviewId(r))) : mine, REVIEWS_LIMIT);
    if (log.length > stored.length) dirty.add('reviews'); // an older build has written its own copy over
    if (log === mine) log = null;
  }
  batch(() => {
    if (news.length) { progress.value = maps['p:']; german.value = maps['de:']; prep.value = maps['prep:']; }
    for (const [, sig, value] of objects) sig.value = value;
    if (log) reviews.value = log;
    const tombstones = { ...sync.tombstones };
    // The latest time of a deletion counts, also of one the server knows: what is added again must be later.
    for (const [key, at] of Object.entries(meta.tombstones ?? {})) if (!valueOf(key)) tombstones[key] = Math.max(at, tombstones[key] ?? 0);
    for (const key of own.keys) if (valueOf(key)) delete tombstones[key];
    // An entry with neither a value nor the time of its deletion says nothing to the server. One the server has accepted is
    // still in the stored queue when the storage cannot be written: it is not sent again.
    const pending = [...new Set([...sync.pending, ...own.keys])].filter((key) => {
      const value = valueOf(key);
      if (value && isItem(key) && !got.has(key)) dirty.add(key);
      if (change.accepted.get(key) >= (value ? versionOf(value) : tombstones[key] ?? 0)) return false;
      return value || tombstones[key];
    });
    syncMeta.value = { ...syncMeta.peek(), syncedUser: sync.syncedUser ?? meta.syncedUser, newAccount: isNew(sync.newAccount, meta.newAccount), pending, tombstones, reviewQueue: change.cleared ? [...own.reviews] : [...new Set([...sync.reviewQueue.filter((id) => !change.reviews.has(id)), ...own.reviews])] };
    for (const key of again) touch(key, { pending: true });
  });
  seen = { n: marks.n, clears: change.cleared ? seen.clears : marks.clears };
  if (!within(own.keys, there.keys) || !within(own.reviews, there.reviews)) dirty.add('sync');
  if (dirty.size) scheduleFlush();
  for (const [key, value] of news) emit({ key, value, deleted: !value, source: 'tab' });
  for (const [key, , value] of objects) emit({ key, value, deleted: false, source: 'tab' });
  if (log) emit({ key: 'reviews', value: null, deleted: false, source: 'tab' });
}

function attachLifecycle() {
  if (lifecycleAttached || typeof window === 'undefined') return;
  lifecycleAttached = true;
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  window.addEventListener('pagehide', () => flush());
  window.addEventListener('online', () => { online.value = true; });
  window.addEventListener('offline', () => { online.value = false; });
}

// ---------------------------------------------------------------- load
/** Stored entries of one profile by their own names, without what belongs to the whole browser. */
function ofProfile(all, scope) {
  const out = new Map();
  for (const [key, v] of all) {
    if (typeof key !== 'string' || v == null || key === 'profileOwner' || !scoped(key)) continue;
    if (scope ? key.startsWith(scope) : !key.startsWith('profile:')) out.set(key.slice(scope.length), v);
  }
  return out;
}
/** Whose data the keys without a prefix are. */
const ownerIn = (raw) => raw.get('profileOwner') ?? String(raw.get('sync')?.syncedUser ?? raw.get('auth')?.user?.id ?? 'guest');
/**
 * Everything in the storage, or null when it could not be read. Names the owner of the keys without a prefix when nobody
 * has: only the transaction proves that, a list read a moment ago may be old or wrong. Another name would give all
 * records of an account to the guest.
 */
async function readAll(disk) {
  const all = await disk.entries();
  if (!all) return null;
  const raw = new Map(all);
  if (raw.get('profileOwner') != null) return raw;
  let named = false;
  try {
    await disk.transact(['profileOwner', 'sync', 'auth'], (stored) => {
      named = stored.get('profileOwner') != null;
      if (named) return {};
      raw.set('profileOwner', ownerIn(stored));
      return { set: [['profileOwner', raw.get('profileOwner')]] };
    });
  } catch { /* it cannot be written now: the next load names it */ }
  return named ? null : raw;
}
/** A stored value of an item as the memory holds it. */
function readItem(key, v) {
  const parsed = key.startsWith('p:') ? parseItemKey(key) : null;
  return parsed ? { ...defaultItem(parsed.c, parsed.id), ...v, c: parsed.c, id: parsed.id } : v;
}

/**
 * Reads everything from storage into the signals. Call once at startup (main.jsx).
 * Safe to call again (re-reads).
 * Throws when the storage cannot be read, also after some attempts: the profile on the screen stays, and nothing is
 * written. At startup there is none yet, so the app goes on in memory and leaves the storage alone.
 * `disk`: see reconnect().
 */
export async function load(account = undefined, disk = storage) {
  openTabs();
  held ??= [];
  // Changes go to the profile they were made in, and what is read contains them.
  let raw = null;
  for (let i = 0; i < 5; i++) {
    if (i && !raw) await new Promise((r) => setTimeout(r, 50 * 2 ** i));
    const stored = flush();
    await stored;
    raw = await readAll(disk);
    if (raw && !dirty.size && flushing === stored) break; // else: written while it was being read
  }
  if (!raw) {
    if (!loaded.peek()) {
      unread = storage;
      storage = createStorage({ memory: true });
      tabs?.close();
      tabs = { postMessage() {}, close() {} }; // other tabs have the real storage
      await load(account);
    }
    held?.splice(0).forEach(fromTab);
    held = null;
    throw new Error('Не получилось прочитать сохранённый прогресс. Обнови страницу и попробуй ещё раз.');
  }
  const session = disk === storage ? null : inMemory();
  if (session) {
    storage = disk;
    tabs?.close();
    unread = tabs = null;
    openTabs();
  }
  const target=account===undefined ? raw.get('auth') : account;
  const original=ownerIn(raw);
  const owner=ownerOf(target);
  const scope=owner===original ? '' : 'profile:'+owner+':';
  prefix=scope;
  dirty.clear();
  if (change.moved.size) copied = sentCopy() ?? copied;
  change = newChange();
  compared = false;
  base.clear();
  const map = new Map();
  const de = new Map();
  const pr = new Map();
  const found = { offline: raw.get('offline') };
  for (const [k, v] of ofProfile(raw, scope)) {
    if (k.startsWith('de:')) de.set(k.slice(3),v);
    else if (k.startsWith('prep:')) pr.set(k.slice(5), v);
    else if (k.startsWith('p:')) { if (parseItemKey(k)) map.set(k.slice(2), readItem(k, v)); }
    else found[k] = v;
  }
  batch(() => {
    lessonDraft.value = found.lessonDraft ?? null;
    progress.value = map;
    german.value = de;
    prep.value = pr;
    for (const [k, { signal: sig, read }] of Object.entries(OBJECTS)) {
      sig.value = read(found[k]);
      base.set(k, sig.peek());
    }
    for (const [head, items] of [['p:', map], ['de:', de], ['prep:', pr]]) for (const [id, v] of items) base.set(head + id, v);
    reviews.value = Array.isArray(found.reviews) ? found.reviews : [];
    auth.value = target?.user ? target : null;
    syncMeta.value = upgradeSyncMeta(found.sync, Array.isArray(found.reviews) ? found.reviews : []);
    offlineMeta.value = { levels: {}, ...(found.offline || {}) };
    loaded.value = true;
  });
  own = { keys: new Set(syncMeta.peek().pending), reviews: new Set(syncMeta.peek().reviewQueue) };
  unstored = new Set();
  // A tab that did not know of a deletion may have left an entry without a value: it says nothing to the server.
  const empty = [...own.keys].filter((key) => !valueOf(key) && !syncMeta.peek().tombstones[key]);
  if (empty.length) accept(empty.map((key) => ({ key, at: 0 })));
  seen = { n: found.marks?.n ?? 0, clears: found.marks?.clears ?? 0 };
  if (session) takeOver(session);
  const late = held ?? [];
  held = null;
  late.forEach(fromTab);
  attachLifecycle();
  const kind = await storage.ready();
  if (session) storageKind.value = kind;
  return { items: map.size, storage: kind };
}

/** What was learnt in this tab, in the form of stored records. */
function inMemory() {
  const out = { reviews: reviews.peek(), lessonDraft: lessonDraft.peek() };
  for (const [head, map] of [['p:', progress], ['de:', german], ['prep:', prep]]) for (const [id, v] of map.peek()) out[head + id] = v;
  for (const [key, { signal: sig }] of Object.entries(OBJECTS)) if (versionOf(sig.peek())) out[key] = sig.peek();
  return out;
}

/** This tab works apart from the storage of the browser. */
export const isDetached = () => Boolean(unread);

/**
 * Before a sign-in: a tab that could not read the storage at startup tries again and puts what was learnt in it to the
 * progress of the guest there. Signed in without that, it would fill a new account, and the guest's progress could not
 * move in any more. The first failure asks for a reload; a storage that can never be read must not lock the account.
 */
export async function reconnect() {
  if (auth.peek()) return; // signed in after all: what is in the memory is the account's
  // The database did not open at startup. Words the old site's import has put into the memory since have a new date and
  // would win over the real ones: then everything stays as it is.
  if (!unread && !settings.peek().migratedFromV1) unread = (await storage.again?.()) ?? null;
  if (!unread) return;
  try { await load(null, unread); } catch (err) {
    storageKind.value = 'memory';
    if (warned) return;
    warned = true;
    throw err;
  }
  await flush();
  if (writeFailed) throw new Error('Не получилось сохранить прогресс в браузере. Попробуй войти ещё раз.');
}

/** Older builds tracked pushed reviews by a timestamp cursor (reviewsPushed); turn it into a queue. */
function upgradeSyncMeta(saved, log) {
  const meta = { ...defaultSync(), ...(saved || {}) };
  if (!Array.isArray(saved?.reviewQueue)) {
    const pushed = Number(saved?.reviewsPushed) || 0;
    meta.reviewQueue = log.filter((r) => r.t > pushed).map(reviewId);
  }
  delete meta.reviewsPushed;
  return meta;
}

// ---------------------------------------------------------------- progress items
/** Progress item or null. */
export function getItem(c, id) {
  return progress.value.get(`${c}:${id}`) ?? null;
}

/** Status with default 'new'. */
export const getStatus = (c, id) => getItem(c, id)?.status ?? 'new';

/** All items, optionally of one collection. */
export function itemsOf(c) {
  const out = [];
  for (const item of progress.value.values()) if (!c || item.c === c) out.push(item);
  return out;
}

function commitItems(nextItems, source) {
  const map = new Map(progress.value);
  for (const item of nextItems) map.set(`${item.c}:${item.id}`, item);
  progress.value = map;
  if (source === 'local') enqueue(nextItems.map((item) => itemKey(item.c, item.id)));
  for (const item of nextItems) {
    const key = itemKey(item.c, item.id);
    touch(key);
    emit({ key, value: item, deleted: false, source });
  }
}

/**
 * Updates (or creates) a progress item. `patch` is an object or (prev) => object.
 * Sets updatedAt. Returns the new item.
 */
export function updateItem(c, id, patch) {
  return updateItems([[c, id, patch]])[0];
}

/** Batch version: updateItems([[c, id, patch], ...]). One map copy, one notification per item. */
export function updateItems(list) {
  const out = [];
  const changed = new Map();
  for (const [c, id, patch] of list) {
    const k = `${c}:${id}`;
    const existing = changed.get(k) ?? getItem(c, id);
    const prev = existing ?? defaultItem(c, id);
    const p = typeof patch === 'function' ? patch(prev) : patch;
    if (!p) { out.push(prev); continue; }
    const next = { ...prev, ...p, c, id, updatedAt: stamp(existing ? prev.updatedAt : localStamp(itemKey(c, id))) }; // added again: later than its deletion
    changed.set(k, next);
    out.push(next);
  }
  if (changed.size) commitItems([...changed.values()], 'local');
  return out;
}

/** Removes an item (custom words). Synced as a deletion. */
export function removeItem(c, id) {
  removeItems([[c, id]]);
}

/** Batch version: removeItems([[c, id], ...]). One map copy and one tombstone update. */
export function removeItems(list) {
  const map = new Map(progress.value);
  const goneAt = new Map();
  for (const [c, id] of list) {
    const item = map.get(`${c}:${id}`);
    if (map.delete(`${c}:${id}`)) goneAt.set(itemKey(c, id), stamp(item.updatedAt));
  }
  const keys = [...goneAt.keys()];
  if (!keys.length) return 0;
  progress.value = map;
  enqueue(keys, goneAt);
  for (const key of keys) touch(key);
  for (const key of keys) emit({ key, value: null, deleted: true, source: 'local' });
  return keys.length;
}

// ---------------------------------------------------------------- objects
function setSynced(key, sig, patch, now = undefined) {
  const prev = sig.value;
  const p = typeof patch === 'function' ? patch(prev) : patch;
  if (!p) return prev;
  const next = { ...prev, ...p, updatedAt: stamp(prev.updatedAt, now) };
  sig.value = next;
  touch(key, { pending: true });
  if(key==='settings' && ['course','trilingual','deLevel','deCount'].some(k=>k in p)) void flush();
  emit({ key, value: next, deleted: false, source: 'local' });
  return next;
}

export const updateSettings = (patch) => setSynced('settings', settings, patch);
export const updateFocus = (patch) => setSynced('focus', focus, patch);
export const updateDaily = (patch) => setSynced('daily', daily, patch);
export const updateTheory = (patch) => setSynced('theory', theory, patch);

/** What a learner would miss. Settings, the numbers of the day and the queue are no progress of their own. */
const isWork = (key) => isItem(key) || key === 'reviews' || key === 'theory' || key === 'focus';

/**
 * The guest's records taken over in a write that never succeeded, if the server has accepted all of the work: what is
 * stored is a copy. Settings and the like count as one only when they were sent too.
 */
function sentCopy() {
  const sent = ([key, { value, as }]) => value === null || (key === 'reviews' ? Array.isArray(value) && value.every((r) => change.reviews.has(reviewId(r))) : change.accepted.get(key) >= versionOf(as ?? value));
  const copies = [...change.moved].filter(sent);
  return copies.filter(([key]) => isWork(key)).length === [...change.moved.keys()].filter(isWork).length ? new Map(copies) : null;
}

/**
 * Deletes the guest's records in one step, if nobody has changed them since they were read. `prove(stored)` gives
 * isCopy(key, value): work that is no copy keeps everything, anything else that is none (settings, the day, an open
 * lesson) stays alone. `keys`: what else `prove` has to read.
 */
const dropGuest = (guest, prove, keys = []) => storage.transact([...new Set([...guest.values()].map((x) => x.at).concat(keys))], (stored) => {
  const all = [...guest];
  if (!all.every(([, x]) => same(stored.get(x.at) ?? null, x.value))) return {};
  const isCopy = prove(stored), left = all.filter(([key, x]) => x.value !== null && key !== 'sync' && key !== 'marks' && !isCopy(key, x.value)).map(([key]) => key);
  if (left.some(isWork)) return {};
  const set = [];
  if (left.length && guest.get('marks')?.value?.movingTo) {
    const { at, value } = guest.get('marks');
    const next = { ...value };
    delete next.movingTo;
    delete next.reservedAt;
    set.push([at, next]);
  }
  return { set, del: all.filter(([key]) => !left.includes(key) && !(left.length && key === 'marks')).map(([, x]) => x.at) };
}).then(() => true, () => false);

/**
 * The guest's progress came into this account before, but the write that empties the guest failed: the copy left would go
 * to the next new account. It is deleted only when the stored records of the account prove that it is one: joining them
 * with the guest's would add nothing. A later answer replaces an earlier one, but never a note, a list or an own word.
 * And at least one record has the very same version.
 */
async function dropCopy(guest, scope) {
  const work = [...guest].filter(([key, x]) => isWork(key) && x.value !== null);
  if (!work.some(([key]) => isItem(key) || key === 'reviews')) return true;
  await flush();
  return dropGuest(guest, (stored) => {
    const at = (key) => stored.get(scope + key), ids = new Set((at('reviews') ?? []).map(reviewId)), gone = at('sync')?.tombstones ?? {};
    const origin = work.some(([key, { value }]) => (key === 'reviews' ? value.length : isItem(key) && versionOf(value) && versionOf(at(key)) === versionOf(value)));
    return (key, value) => {
      const there = at(key) ?? null;
      if (!origin) return false;
      if (key === 'reviews') return value.every((r) => ids.has(reviewId(r)));
      if (OBJECTS[key]) return holdsObject(key, there, value);
      if (!isItem(key)) return same(there, value);
      if (!(there ? versionOf(there) >= versionOf(value) : gone[key] >= versionOf(value))) return false;
      if (!key.startsWith('prep:')) return holdsWord(blankOf(key), there && readItem(key, there), readItem(key, value));
      if (there && Array.isArray(value.rows)) return joinRows(there.rows ?? [], value.rows).length === there.rows?.length;
      return same({ ...there, updatedAt: 0 }, { ...value, updatedAt: 0 });
    };
  }, [...guest.keys()].map((key) => scope + key).concat(scope + 'sync'));
}

/** Does the object of the account hold everything in `value`? Where both have something different, `value` counts: then it does not. */
function holdsObject(key, there, value) {
  const { read } = OBJECTS[key], mine = read(there);
  const { value: joined } = joinParts(key, mine, { ...read(value), updatedAt: Number.MAX_SAFE_INTEGER }, read(null), { sum: false });
  return same({ ...joined, updatedAt: 0 }, { ...mine, updatedAt: 0 });
}

/** A word or a German card nobody has touched. */
const blankOf = (key) => { const at = key.startsWith('p:') ? parseItemKey(key) : null; return at ? defaultItem(at.c, at.id) : {}; };

/** A record of the guest and the one made in the new account meanwhile. */
function joinGuest(key, theirs, mine) {
  if (!mine || same(theirs, mine)) return theirs;
  if (key.startsWith('prep:')) return joinItem(key, theirs, mine).value;
  const [earlier, later] = versionOf(theirs) > versionOf(mine) ? [mine, theirs] : [theirs, mine];
  return { ...joinWord(blankOf(key), earlier, later), updatedAt: versionOf(later) + 1 };
}

const itemsIn = (records) => Object.keys(records).filter((k) => isItem(k) && (!k.startsWith('p:') || parseItemKey(k)));
/** Where the guest's records are, when the raw entries of the storage are known; null: nobody is named as the owner. */
const guestScope = (raw) => (raw.get('profileOwner') == null ? null : raw.get('profileOwner') === 'guest' ? '' : 'profile:guest:');

/**
 * While the guest's progress waits to move: is an entry or a review of the server known in this browser, as it is here or
 * with the guest? Anything else was made on another device. `(entry) => boolean`, to ask before the entry is applied.
 */
export async function knownHere() {
  const raw = new Map((await storage.entries()) ?? []), from = guestScope(raw), guest = from === null ? new Map() : ofProfile(raw, from);
  const reserved = guest.get('marks')?.movingTo;
  if (reserved && reserved !== ownerOf(auth.peek())) guest.clear();
  const ids = new Set((guest.get('reviews') ?? []).map(reviewId));
  return (x) => (x.key ? [localStamp(x.key), versionOf(guest.get(x.key))].includes(Number(x.updatedAt)) : ids.has(reviewId(x)) || reviews.peek().some((r) => r.k === x.k && r.t === x.t));
}

/** Joins records of the guest with what is in the memory; `moved`: see `change`, when they come out of another profile. */
function takeOver(guest, moved = null) {
  batch(() => {
    const maps = { p: new Map(progress.value), de: new Map(german.value), prep: new Map(prep.value) }, items = itemsIn(guest);
    for (const k of items) {
      const i = k.indexOf(':');
      maps[k.slice(0, i)].set(k.slice(i + 1), joinGuest(k, readItem(k, guest[k]), valueOf(k)));
    }
    progress.value = maps.p;
    german.value = maps.de;
    prep.value = maps.prep;
    for (const k of items) touch(k, { pending: true });
    if (Array.isArray(guest.reviews)) {
      const mine = new Set(reviews.value.map(reviewId)), news = guest.reviews.map(reviewId).filter((id) => !mine.has(id));
      reviews.value = joinReviews(guest.reviews, reviews.value, REVIEWS_LIMIT);
      for (const id of news) { own.reviews.add(id); unstored.add(id); }
      syncMeta.value = { ...syncMeta.value, reviewQueue: [...new Set([...syncMeta.value.reviewQueue, ...news])] };
      touch('reviews');
    }
    for (const k of SYNCED_KEYS) {
      // A tab that could not read the storage has asked the first questions again: what was chosen before counts.
      if (!guest[k] || (!moved && k === 'settings' && settings.value.onboardingDone)) continue;
      // What was changed in the account counts, everything else is the guest's. The same version is the same work.
      const { signal: sig, read } = OBJECTS[k], { value } = joinParts(k, read(guest[k]), sig.peek(), read(null), { sum: versionOf(guest[k]) !== versionOf(sig.peek()) });
      if (k === 'settings') value.name = settings.value.name || value.name;
      // They keep their time: what the learner has changed in the account since, in another tab, is later.
      setSynced(k, sig, value, versionOf(value));
      if (!moved) continue;
      // Another tab may be moving the same progress in: like an answer of the server, it is never added to the stored numbers.
      change.pulled.set(k, valueOf(k));
      moved.get(k).as = valueOf(k);
    }
    if (!moved && guest.lessonDraft && !lessonDraft.value) { lessonDraft.value = guest.lessonDraft; touch('lessonDraft'); }
  });
}

/**
 * A learner studied without an account and then created one: the progress of this browser moves into the
 * account. Only into an account that was empty when the server first answered (`newAccount`), so nothing is ever mixed
 * with other people's or older progress; what was learnt in the account before that answer is joined with it. The guest
 * profile is emptied in the write that stores it there, so a second account cannot get it too and a write that fails
 * loses nothing. In any other account only a copy left by such a failure is removed.
 * Returns the number of words moved.
 */
export async function adoptGuest() {
  const scope = prefix;
  if (!auth.value?.user || (compared && !syncMeta.value.newAccount)) return 0;
  const raw = new Map((await storage.entries()) ?? []);
  // The learner may have signed out while the storage was read. Without an owner the read has failed: the next sync tries again.
  const from = guestScope(raw);
  if (prefix !== scope || !auth.value?.user || from === null || from === scope) return 0;
  const owner = ownerOf(auth.peek()), markKey = from + 'marks';
  const previous = raw.get(markKey);
  const foreign = previous?.movingTo && previous.movingTo !== owner;
  const guest = {};
  const moved = new Map();
  for (const [k, v] of raw) {
    if (typeof k !== 'string' || k === 'profileOwner' || !scoped(k)) continue;
    if (from ? !k.startsWith(from) : k.startsWith('profile:')) continue;
    moved.set(k.slice(from.length), { at: k, value: v ?? null });
    if (v != null) guest[k.slice(from.length)] = v;
  }
  if (!syncMeta.value.newAccount) {
    // A previous tab may have sent just one page before crashing. Replay only
    // missing records from an unchanged reservation, never a later guest edit,
    // a deleted word, or counters that the account already received.
    if (previous?.movingTo === owner && previous.reservedAt === (previous.n ?? 0)) {
      const missing = itemsIn(guest).filter(k => !valueOf(k) && !syncMeta.peek().tombstones?.[k]);
      if (missing.length) {
        const rest = Object.fromEntries(missing.map(k => [k, guest[k]]));
        if (guest.reviews) rest.reviews = guest.reviews;
        for (const k of SYNCED_KEYS) if (guest[k] && !versionOf(valueOf(k))) rest[k] = guest[k];
        takeOver(rest);
      }
    }
    const done = foreign || await dropCopy(moved, scope);
    if (prefix === scope) compared = done;
    return 0;
  }
  const items = itemsIn(guest);
  const words = items.filter((k) => k.startsWith('p:'));
  const started = words.length || items.some((k) => k.startsWith('prep:')) || guest.reviews?.length || Object.keys(guest.theory?.exams ?? {}).length || Object.keys(guest.theory?.reading ?? {}).length || Object.keys(guest.theory?.route?.steps ?? {}).length;
  const wasSent = (key, value) => Boolean(copied?.has(key)) && same(copied.get(key).value, value);
  const isCopy = copied && [...moved].every(([k, x]) => !isWork(k) || x.value === null || wasSent(k, x.value));
  if (foreign || !started || isCopy) {
    updateSyncMeta({ newAccount: false });
    if (started && isCopy && await dropGuest(moved, () => wasSent)) copied = null;
    return 0;
  }
  // Reserve before exposing even the first page to sync. If the large write fails and
  // the tab dies, a different account must never adopt the remaining snapshot.
  const claim = { ...previous, movingTo: owner, reservedAt: previous?.n ?? 0 };
  let granted = false;
  await storage.transact([markKey], (stored) => {
    if (!same(stored.get(markKey) ?? null, previous ?? null)) return {};
    granted = true;
    return { set: [[markKey, claim]] };
  });
  if (prefix !== scope || ownerOf(auth.peek()) !== owner) return 0;
  if (!granted) throw new Error('Прогресс изменился в другой вкладке. Повторим перенос при синхронизации.');
  moved.set('marks', { at: markKey, value: claim });
  batch(() => {
    takeOver(guest, moved);
    change.moved = moved;
    updateSyncMeta({ newAccount: false });
  });
  await flush();
  return words.length;
}

/** Local-only keys. */
let switching=Promise.resolve();
export function switchProfile(next) {
  const run=async()=>{
    await flush();
    if(next?.user && !auth.peek()) await reconnect();
    if(ownerOf(next) !== ownerOf(auth.peek())) await load(next);
    setAuth(next);
    await flush();
    if(typeof BroadcastChannel!=='undefined' && typeof window!=='undefined' && window.BroadcastChannel){
      const channel=new window.BroadcastChannel('wr-profile');
      channel.postMessage(ownerOf(next));channel.close();
    }
  };
  switching=switching.then(run,run);
  return switching;
}

export function setAuth(value) {
  if ((value?.user?.id??null)!==(auth.peek()?.user?.id??null)) {
    lessonDraft.value=null;
    touch('lessonDraft');
  }
  auth.value = value && value.user ? value : null;
  touch('auth');
}

/** The fields cursor, lastSync, syncedUser; the queue changes only with the data. */
export function updateSyncMeta(patch) {
  if (patch.cursor === 0) change.restart = true;
  Object.assign(change.meta, patch);
  syncMeta.value = { ...syncMeta.value, ...patch };
  touch('sync');
}

export function updateOfflineMeta(patch) {
  offlineMeta.value = { ...offlineMeta.value, ...(typeof patch === 'function' ? patch(offlineMeta.value) : patch) };
  touch('offline');
}

// ---------------------------------------------------------------- reviews
/** Appends a review record {k, r, t, mode, ms}. */
export function addReview(review) {
  const r = { k: review.k, r: review.r, t: review.t ?? Date.now(), mode: review.mode ?? 'card', ms: Math.max(0, Math.round(review.ms ?? 0)) };
  const list = reviews.value;
  reviews.value = list.length >= REVIEWS_LIMIT ? [...list.slice(list.length - REVIEWS_LIMIT + 1), r] : [...list, r];
  const queue = syncMeta.value.reviewQueue || [];
  syncMeta.value = { ...syncMeta.value, reviewQueue: [...(queue.length >= REVIEWS_LIMIT ? queue.slice(1) : queue), reviewId(r)] };
  own.reviews.add(reviewId(r));
  unstored.add(reviewId(r));
  touch('reviews');
  emit({ key: 'reviews', value: r, deleted: false, source: 'local' });
  return r;
}

/** Clears the local review log (Settings → «Сбросить прогресс»). The server copy is append-only. */
export function clearReviews() {
  reviews.value = [];
  syncMeta.value = { ...syncMeta.value, reviewQueue: [] };
  own.reviews.clear();
  unstored.clear();
  change.cleared = true;
  change.goal = null; // finished before the reset
  touch('reviews');
}

/** Up to `limit` reviews recorded here and not yet accepted by the server, oldest first. */
export function pendingReviews(limit = Infinity) {
  const queue = syncMeta.value.reviewQueue || [];
  if (!queue.length) return [];
  const want = new Set(queue);
  const out = [];
  for (const r of reviews.value) {
    if (want.has(reviewId(r))) {
      out.push(r);
      if (out.length >= limit) break;
    }
  }
  // Ids whose review left the local log (trimmed, reset) can never be sent: drop them.
  if (out.length < limit && out.length < queue.length) {
    const found = new Set(out.map(reviewId));
    dequeue(queue.filter((id) => !found.has(id)));
  }
  return out;
}

function dequeue(ids) {
  const done = new Set(ids);
  for (const id of done) { change.reviews.add(id); own.reviews.delete(id); }
  syncMeta.value = { ...syncMeta.value, reviewQueue: (syncMeta.value.reviewQueue || []).filter((id) => !done.has(id)) };
  touch('sync');
}

/** After the server accepted these reviews. */
export function markReviewsPushed(sent) {
  if (sent?.length) dequeue(sent.map(reviewId));
}

/** Merges reviews from the server (dedupe by k+t). Not echoed back. */
export function mergeReviews(incoming) {
  if (!incoming?.length) return 0;
  const seen = new Set(reviews.value.map((r) => `${r.k}|${r.t}`));
  const add = incoming.filter((r) => r && r.k && !seen.has(`${r.k}|${r.t}`));
  if (!add.length) return 0;
  const merged = [...reviews.value, ...add].sort((a, b) => a.t - b.t).slice(-REVIEWS_LIMIT);
  reviews.value = merged;
  touch('reviews');
  emit({ key: 'reviews', value: null, deleted: false, source: 'remote' });
  return add.length;
}

// ---------------------------------------------------------------- remote merge (sync)
function localStamp(key) {
  if (key.startsWith('p:')) {
    const item = progress.value.get(key.slice(2));
    if (item) return item.updatedAt || 0;
    return syncMeta.value.tombstones?.[key] ?? 0;
  }
  if (key.startsWith('prep:') && !prep.value.has(key.slice(5))) return syncMeta.value.tombstones?.[key] ?? 0;
  return valueOf(key)?.updatedAt ?? 0;
}

/**
 * Applies one server entry {key, value, updatedAt, deleted} with last-writer-wins.
 * Only a merge with unsent work needs another push. Returns true if applied.
 */
export function applyRemote(entry, { force = false } = {}) {
  const { key, deleted } = entry || {};
  let value = entry?.value;
  let updatedAt = Number(entry?.updatedAt) || 0;
  if (typeof key !== 'string' || !isSyncedKey(key)) return false;
  // Exam and reading results are joined, never replaced: a device that comes back after a week must not erase them.
  const joined = key === 'theory' && !deleted && value ? joinResults(theory.value, value) : null;
  // A route begun before signing in stays when the account has none yet.
  const route = key === 'theory' && !deleted && value && !value.route ? theory.value.route : null;
  // Ties go to the server (it keeps the first value it accepted), so every device converges.
  // force: the first sync of an account keeps the server's settings/daily/focus (see sync.js).
  if (!force && updatedAt < localStamp(key)) {
    if (joined && !same(joined, joinResults(theory.value, {}))) { updateTheory(joined); change.pulled.set(key, theory.value); }
    return false;
  }
  // Notes written in the account before its first answer came.
  const notes = force && key === 'focus' && !deleted && value && syncMeta.value.syncedUser == null ? joinList([], value.notes, focus.value.notes, true) : [];
  const moreNotes = notes.length > (value?.notes?.length ?? 0);
  if (force && !deleted && value && typeof value === 'object') value = mergeFirstSync(key, value);
  // A concurrent answer can be newer than an unsent note. Keep the answer,
  // merge personal fields only for pending words and publish a distinct version.
  let resend = false;
  if (!deleted && value && /^(p|de):/.test(key) && syncMeta.peek().pending.includes(key)) {
    const local = valueOf(key);
    if (local) {
      const remote = readItem(key, { ...value, updatedAt });
      const merged = joinOwn(blankOf(key), null, local, remote);
      if (merged !== remote) { value = merged; resend = true; }
    }
  }
  accept([{ key, at: updatedAt }]);
  if (resend) updatedAt += 1;
  if (key.startsWith('de:')) {
    const next=new Map(german.value);
    if(deleted || !value) next.delete(key.slice(3));
    else next.set(key.slice(3),{...value,updatedAt});
    german.value=next;
  } else if (key.startsWith('prep:')) {
    const next = new Map(prep.value);
    if (deleted || !value) next.delete(key.slice(5)); else next.set(key.slice(5), { ...value, updatedAt });
    prep.value = next;
    if (deleted || !value) syncMeta.value = { ...syncMeta.value, tombstones: { ...syncMeta.value.tombstones, [key]: updatedAt } };
  } else if (key.startsWith('p:')) {
    const parsed = parseItemKey(key);
    const map = new Map(progress.value);
    if (deleted || value == null) {
      map.delete(`${parsed.c}:${parsed.id}`);
      progress.value = map;
      syncMeta.value = { ...syncMeta.value, tombstones: { ...(syncMeta.value.tombstones || {}), [key]: updatedAt } };
      dirty.add('sync');
    } else {
      map.set(`${parsed.c}:${parsed.id}`, { ...defaultItem(parsed.c, parsed.id), ...value, c: parsed.c, id: parsed.id, updatedAt });
      progress.value = map;
    }
  } else if (!deleted && value) {
    const sig = key === 'settings' ? settings : key === 'daily' ? daily : key === 'theory' ? theory : focus;
    const base = key === 'settings' ? DEFAULT_SETTINGS : key === 'daily' ? defaultDaily() : key === 'theory' ? defaultTheory() : defaultFocus();
    sig.value = { ...base, ...(key === 'settings' ? upgradeSettings(value) : value), updatedAt };
    if (key === 'daily') daily.value = rollDaily(daily.value, dayKey());
  }
  touch(key, { pending: resend });
  emit({ key, value: deleted ? null : valueOf(key), deleted: Boolean(deleted), source: 'remote' });
  // This device has exam results the server does not: send the joined value. Compared with the trimmed
  // remote value, so that two app versions with different limits never answer each other for ever.
  if (joined && !same(joined, joinResults({}, value))) updateTheory(joined);
  if (route) updateTheory({ route });
  if (moreNotes) updateFocus({ notes: fitNotes(notes) });
  if (OBJECTS[key]) change.pulled.set(key, valueOf(key));
  return true;
}

/** First sync of an account: the server's object wins, keeping what this device already did. */
function mergeFirstSync(key, remote) {
  if (key === 'settings') {
    return { ...remote, onboardingDone: Boolean(remote.onboardingDone || settings.value.onboardingDone) };
  }
  if (key === 'daily') {
    const local = daily.value;
    if (!local || local.date !== remote.date) return remote;
    return {
      ...remote,
      newDone: Math.max(remote.newDone || 0, local.newDone || 0),
      reviewsDone: Math.max(remote.reviewsDone || 0, local.reviewsDone || 0),
      minutes: Math.max(remote.minutes || 0, local.minutes || 0),
      goalMet: Boolean(remote.goalMet || local.goalMet),
      lessonDone: Boolean(remote.lessonDone || local.lessonDone),
      grammar: Math.max(remote.grammar || 0, local.grammar || 0),
      exam: Math.max(remote.exam || 0, local.exam || 0),
      streak: Math.max(remote.streak || 0, local.streak || 0),
    };
  }
  return remote;
}

/** Entries to push: [{key, value, updatedAt, deleted}] for every pending key. */
export function pendingEntries() {
  const meta = syncMeta.value;
  return meta.pending.flatMap((key) => {
    const value = valueOf(key);
    if (value) return [{ key, value, updatedAt: value.updatedAt || 0, deleted: false }];
    // No value and no deletion on record: nothing to say. Guessing a deletion here could erase the server's copy.
    return meta.tombstones?.[key] ? [{ key, value: null, updatedAt: meta.tombstones[key], deleted: true }] : [];
  });
}

/** After a successful push: drop keys that did not change since they were sent. */
export const clearPending = (sent) => accept(sent.map((e) => ({ key: e.key, at: e.updatedAt })), true);

// ---------------------------------------------------------------- change listeners
/**
 * Subscribes to changes: fn({key, value, deleted, source: 'local'|'remote'|'tab'}).
 * Returns an unsubscribe function.
 */
export function onChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// ---------------------------------------------------------------- daily
/** Rolls `daily` over to `today`, keeping the streak if yesterday (or today) counted. */
export function rollDaily(d, today = dayKey()) {
  if (d && d.date === today) return d;
  const last = d?.lastActiveDate ?? null;
  const alive = last === today || last === addDays(today, -1);
  return {
    ...defaultDaily(today),
    streak: alive ? d?.streak ?? 0 : 0,
    lastActiveDate: last,
    updatedAt: d?.updatedAt ?? 0,
  };
}

/** Streak to show today (0 when the chain is broken). */
export function currentStreak(d, today = dayKey()) {
  if (!d?.lastActiveDate) return 0;
  return d.lastActiveDate === today || d.lastActiveDate === addDays(today, -1) ? d.streak || 0 : 0;
}

/**
 * Pure: adds activity to a daily object. A day counts for the streak when `goalMet`
 * is passed (a lesson, a grammar step, an exam set finished) or reviewsDone reaches 10. Only `lessonDone` ends
 * the plan of the day: ten reviews in «Упражнения» must not take the rest of the lesson away.
 */
export function bumpDaily(d, { newDone = 0, reviewsDone = 0, minutes = 0, goalMet = false, lessonDone = false, kind = null } = {}, today = dayKey()) {
  const cur = rollDaily(d, today);
  const next = {
    ...cur,
    newDone: cur.newDone + newDone,
    reviewsDone: cur.reviewsDone + reviewsDone,
    minutes: Math.round((cur.minutes + minutes) * 10) / 10,
    ...(lessonDone ? { lessonDone: true } : {}),
    ...(kind ? { [kind]: (cur[kind] || 0) + 1 } : {}), // grammar, exam: steps and sets finished today
  };
  const counts = goalMet || next.reviewsDone >= 10;
  if (counts && !cur.goalMet) {
    const prevAlive = cur.lastActiveDate === addDays(today, -1);
    next.goalMet = true;
    next.streak = cur.lastActiveDate === today ? cur.streak : prevAlive ? (cur.streak || 0) + 1 : 1;
    next.lastActiveDate = today;
  }
  return next;
}

/** Records activity in today's daily object. */
export function recordDaily(delta) {
  const today = dayKey();
  if (delta?.goalMet) change.goal = today;
  return updateDaily(bumpDaily(daily.value, delta, today));
}

// ---------------------------------------------------------------- testing
/** Test helper: swap the storage backend and reset all signals. */
export function __resetStore({ storage: s } = {}) {
  prefix='';
  if (s) storage = s;
  if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
  dirty.clear();
  listeners.clear();
  tabs?.close();
  tabs = held = null;
  flushing = Promise.resolve();
  own = { keys: new Set(), reviews: new Set() };
  unstored = new Set();
  change = newChange();
  seen = { n: 0, clears: 0 };
  base.clear();
  copied = unread = null;
  compared = warned = false;
  writeFailed = false;
  batch(() => {
    progress.value = new Map();
    prep.value = new Map();
    lessonDraft.value = null;
    german.value = new Map();
    settings.value = { ...DEFAULT_SETTINGS };
    daily.value = defaultDaily();
    focus.value = defaultFocus();
    theory.value = defaultTheory();
    reviews.value = [];
    auth.value = null;
    syncMeta.value = defaultSync();
    offlineMeta.value = { levels: {} };
    loaded.value = false;
  });
}

export const __storage = () => storage;
