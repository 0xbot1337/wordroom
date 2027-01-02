// Client state (ARCHITECTURE §3): signals mirrored to IndexedDB.
// - progress: Map '<collection>:<id>' → progress item (storage key 'p:<collection>:<id>')
// - settings, daily, focus, theory: synced objects with updatedAt (last-writer-wins)
// - reviews: append-only log (last 20 000 kept locally)
// - auth, sync, offline: device-local
// Writes are debounced (300 ms) and flushed on visibilitychange(hidden) / pagehide.
// Never mutate a signal's value in place: always assign a new object.
import { signal, computed, batch } from '@preact/signals';
import { storage as defaultStorage } from './storage.js';
import { dayKey, addDays } from './date.js';
import { mergeExams, sameExams } from '../views/exams/progress.js';
import { mergeSlips } from './slips.js';
import { mergeThemes } from '../views/themes/state.js';
import { mergeDays } from './journal.js';
import { upgradeSettings } from './limits.js';
import { mergeBooks } from './book-marks.js';
import { mergeReading } from '../views/reading/results.js';
import { joinRows } from '../views/exams/prep/log.js';

export const COLLECTION_IDS = ['words', 'phrasal', 'images', 'custom', 'colloc'];
export const SYNCED_KEYS = ['settings', 'daily', 'focus', 'theory'];
export const REVIEWS_LIMIT = 20_000;
export const FLUSH_DELAY = 300;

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

// reviewQueue: ids ('<k>|<t>') of reviews recorded on this device and not yet accepted by the
// server. Reviews pulled from the server never enter it. syncedUser: the account the cursor
// and the queue belong to (null until the first successful sync).
export const defaultSync = () => ({ cursor: 0, lastSync: 0, pending: [], tombstones: {}, reviewQueue: [], syncedUser: null });

export const reviewId = (r) => `${r.k}|${r.t}`;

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
  const pending = new Set(syncMeta.peek().pending);
  for (const [id, item] of entries) {
    next.set(id, {...item,updatedAt:stamp(next.get(id)?.updatedAt)});
    pending.add('de:'+id);
    touch('de:'+id);
  }
  german.value = next;
  updateSyncMeta({pending:[...pending]});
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
  for (const [key, value] of entries) next.set(key, { ...value, updatedAt: stamp(next.get(key)?.updatedAt) });
  for (const key of gone) next.delete(key);
  prep.value = next;
  for (const [key] of entries) touch(`prep:${key}`, { pending: true });
  if (gone.length) {
    const meta = syncMeta.value, tombstones = { ...(meta.tombstones || {}) }, now = stamp();
    for (const key of gone) tombstones[`prep:${key}`] = now;
    syncMeta.value = { ...meta, tombstones, pending: [...new Set([...meta.pending, ...gone.map((k) => `prep:${k}`)])] };
    for (const key of gone) touch(`prep:${key}`);
    touch('sync');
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
  // Only in memory: the other tab has stored the queue already, and this copy does not know its other unsent changes.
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
let flushTimer = null;
let flushing = Promise.resolve();
const listeners = new Set();
let lifecycleAttached = false;

const stamp = (prev = 0) => Math.max(Date.now(), (prev || 0) + 1);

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
  const exists = !key.startsWith('p:') || progress.value.has(key.slice(2));
  const hasTombstone = Boolean(meta.tombstones && key in meta.tombstones);
  const inPending = meta.pending.includes(key);
  if (inPending && !(exists && hasTombstone)) return;
  const tombstones = { ...(meta.tombstones || {}) };
  if (exists) delete tombstones[key];
  syncMeta.value = { ...meta, pending: inPending ? meta.pending : [...meta.pending, key], tombstones };
  dirty.add('sync');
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
  if (!dirty.size) return flushing;
  const keys = [...dirty];
  dirty.clear();
  const scope=prefix;
  const sets = [];
  const dels = [];
  for (const k of keys) {
    const v = valueOf(k);
    if (v === undefined || v === null) dels.push(profileKey(k));
    else sets.push([profileKey(k), v]);
  }
  flushing = flushing
    .then(async () => {
      if (sets.length) await storage.setMany(sets);
      if (dels.length) await storage.delMany(dels);
    })
    .catch((err) => {
      console.warn('[wordroom] could not save progress', err);
      if(scope===prefix)for (const k of keys) dirty.add(k);
    });
  return flushing;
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
/**
 * Reads everything from storage into the signals. Call once at startup (main.jsx).
 * Safe to call again (re-reads).
 */
export async function load(account = undefined) {
  openTabs();
  held ??= [];
  const all = await storage.entries();
  const raw=new Map(all);
  const target=account===undefined ? raw.get('auth') : account;
  let original=raw.get('profileOwner');
  if (original==null) {
    original=String(raw.get('sync')?.syncedUser ?? raw.get('auth')?.user?.id ?? 'guest');
    await storage.set('profileOwner',original);
  }
  const owner=ownerOf(target);
  const scope=owner===original ? '' : 'profile:'+owner+':';
  // Never run an old pending write under a different profile.
  if(dirty.size) await flush();
  prefix=scope;
  const map = new Map();
  const de = new Map();
  const pr = new Map();
  const found = {};
  for (const [rawKey, v] of all) {
    if(typeof rawKey!=='string'||rawKey==='profileOwner'||rawKey==='auth')continue;
    if(rawKey!=='offline' && (scope ? !rawKey.startsWith(scope) : rawKey.startsWith('profile:'))) continue;
    const k=rawKey==='offline' ? rawKey : rawKey.slice(scope.length);
    if (typeof k !== 'string' || v == null) continue;
    if (k.startsWith('de:')) de.set(k.slice(3),v);
    else if (k.startsWith('prep:')) pr.set(k.slice(5), v);
    else if (k.startsWith('p:')) {
      const parsed = parseItemKey(k);
      if (!parsed) continue;
      const item = { ...defaultItem(parsed.c, parsed.id), ...v, c: parsed.c, id: parsed.id };
      map.set(`${parsed.c}:${parsed.id}`, item);
    } else {
      found[k] = v;
    }
  }
  batch(() => {
    lessonDraft.value = found.lessonDraft ?? null;
    progress.value = map;
    german.value = de;
    prep.value = pr;
    settings.value = { ...DEFAULT_SETTINGS, ...upgradeSettings(found.settings || {}) };
    daily.value = rollDaily(found.daily ? { ...defaultDaily(), ...found.daily } : defaultDaily(), dayKey());
    focus.value = { ...defaultFocus(), ...(found.focus || {}) };
    theory.value = { ...defaultTheory(), ...(found.theory || {}) };
    reviews.value = Array.isArray(found.reviews) ? found.reviews : [];
    auth.value = target?.user ? target : null;
    syncMeta.value = upgradeSyncMeta(found.sync, Array.isArray(found.reviews) ? found.reviews : []);
    offlineMeta.value = { levels: {}, ...(found.offline || {}) };
    loaded.value = true;
  });
  const late = held ?? [];
  held = null;
  late.forEach(fromTab);
  attachLifecycle();
  return { items: map.size, storage: await storage.ready() };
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
  for (const item of nextItems) {
    const key = itemKey(item.c, item.id);
    touch(key, { pending: source === 'local' });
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
    const next = { ...prev, ...p, c, id, updatedAt: stamp(prev.updatedAt) };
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
  const keys = [];
  for (const [c, id] of list) {
    if (map.delete(`${c}:${id}`)) keys.push(itemKey(c, id));
  }
  if (!keys.length) return 0;
  progress.value = map;
  const meta = syncMeta.value;
  const now = stamp();
  const tombstones = { ...(meta.tombstones || {}) };
  for (const key of keys) tombstones[key] = now;
  const inPending = new Set(meta.pending);
  syncMeta.value = { ...meta, tombstones, pending: [...meta.pending, ...keys.filter((k) => !inPending.has(k))] };
  dirty.add('sync');
  for (const key of keys) touch(key);
  scheduleFlush();
  for (const key of keys) emit({ key, value: null, deleted: true, source: 'local' });
  return keys.length;
}

// ---------------------------------------------------------------- objects
function setSynced(key, sig, patch) {
  const prev = sig.value;
  const p = typeof patch === 'function' ? patch(prev) : patch;
  if (!p) return prev;
  const next = { ...prev, ...p, updatedAt: stamp(prev.updatedAt) };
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

/**
 * A learner studied without an account and then created one: the progress of this browser moves into the
 * account. Only into an account that is empty after its first sync, so nothing is ever mixed with other
 * people's or older progress; the guest profile is emptied, so a second account cannot get it too.
 * Returns the number of words moved.
 */
export async function adoptGuest() {
  const scope = prefix;
  const blank = () => !progress.value.size && !reviews.value.length && !settings.value.onboardingDone;
  if (!auth.value?.user || !blank()) return 0;
  const raw = new Map(await storage.entries());
  const from = (raw.get('profileOwner') ?? 'guest') === 'guest' ? '' : 'profile:guest:';
  if (from === scope) return 0;
  const guest = {};
  const keys = [];
  for (const [k, v] of raw) {
    if (typeof k !== 'string' || k === 'profileOwner' || !scoped(k)) continue;
    if (from ? !k.startsWith(from) : k.startsWith('profile:')) continue;
    keys.push(k);
    if (v != null) guest[k.slice(from.length)] = v;
  }
  const words = Object.keys(guest).filter((k) => k.startsWith('p:') && parseItemKey(k));
  const prepKeys = Object.keys(guest).filter((k) => k.startsWith('prep:') && !prep.value.has(k.slice(5)));
  const started = words.length || prepKeys.length || guest.reviews?.length || Object.keys(guest.theory?.exams ?? {}).length || Object.keys(guest.theory?.reading ?? {}).length || Object.keys(guest.theory?.route?.steps ?? {}).length;
  // The learner may have signed out or answered something while the storage was read.
  if (!started || prefix !== scope || !auth.value?.user || !blank()) return 0;
  batch(() => {
    const map = new Map(progress.value);
    for (const k of words) {
      const { c, id } = parseItemKey(k);
      map.set(`${c}:${id}`, { ...defaultItem(c, id), ...guest[k], c, id });
    }
    progress.value = map;
    const de = new Map(german.value);
    const deKeys = Object.keys(guest).filter((k) => k.startsWith('de:') && !de.has(k.slice(3)));
    for (const k of deKeys) de.set(k.slice(3), guest[k]);
    german.value = de;
    if (prepKeys.length) prep.value = new Map([...prep.value, ...prepKeys.map((k) => [k.slice(5), guest[k]])]);
    for (const k of [...words, ...deKeys, ...prepKeys]) touch(k, { pending: true });
    if (Array.isArray(guest.reviews)) {
      reviews.value = guest.reviews;
      syncMeta.value = { ...syncMeta.value, reviewQueue: guest.reviews.map(reviewId) };
      touch('reviews');
      touch('sync');
    }
    if (guest.settings) updateSettings({ ...upgradeSettings(guest.settings), name: settings.value.name || guest.settings.name || '' });
    if (guest.theory) updateTheory({ ...guest.theory });
    if (guest.focus) updateFocus({ ...guest.focus });
    if (guest.daily) updateDaily(rollDaily({ ...defaultDaily(), ...guest.daily }, dayKey()));
  });
  await flush();
  if (prefix === scope) await storage.delMany(keys);
  return words.length;
}

/** Local-only keys. */
let switching=Promise.resolve();
export function switchProfile(next) {
  const run=async()=>{
    await flush();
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

export function updateSyncMeta(patch) {
  syncMeta.value = { ...syncMeta.value, ...(typeof patch === 'function' ? patch(syncMeta.value) : patch) };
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
  dirty.add('sync');
  touch('reviews');
  emit({ key: 'reviews', value: r, deleted: false, source: 'local' });
  return r;
}

/** Clears the local review log (Settings → «Сбросить прогресс»). The server copy is append-only. */
export function clearReviews() {
  reviews.value = [];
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
    syncMeta.value = { ...syncMeta.value, reviewQueue: queue.filter((id) => found.has(id)) };
    touch('sync');
  }
  return out;
}

/** After the server accepted these reviews. */
export function markReviewsPushed(sent) {
  if (!sent?.length) return;
  const done = new Set(sent.map(reviewId));
  syncMeta.value = { ...syncMeta.value, reviewQueue: (syncMeta.value.reviewQueue || []).filter((id) => !done.has(id)) };
  touch('sync');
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

/** What two devices did apart: exam results, texts read and the journal of days. */
const joinResults = (a, b) => ({ exams: mergeExams(a.exams, b.exams), reading: mergeReading(a.reading, b.reading), days: mergeDays(a.days, b.days), slips: mergeSlips(a.slips, b.slips), themes: mergeThemes(a.themes, b.themes), books: mergeBooks(a.books, b.books) });

/**
 * Applies one server entry {key, value, updatedAt, deleted} with last-writer-wins.
 * Does not mark the key as pending, so nothing is echoed back. Returns true if applied.
 */
export function applyRemote(entry, { force = false } = {}) {
  const { key, deleted } = entry || {};
  let value = entry?.value;
  const updatedAt = Number(entry?.updatedAt) || 0;
  if (typeof key !== 'string' || !isSyncedKey(key)) return false;
  // Exam and reading results are joined, never replaced: a device that comes back after a week must not erase them.
  const joined = key === 'theory' && !deleted && value ? joinResults(theory.value, value) : null;
  // A route begun before signing in stays when the account has none yet.
  const route = key === 'theory' && !deleted && value && !value.route ? theory.value.route : null;
  // Ties go to the server (it keeps the first value it accepted), so every device converges.
  // force: the first sync of an account keeps the server's settings/daily/focus (see sync.js).
  if (!force && updatedAt < localStamp(key)) {
    if (joined && !sameExams(joined, joinResults(theory.value, {}))) updateTheory(joined);
    return false;
  }
  if (force && !deleted && value && typeof value === 'object') value = mergeFirstSync(key, value);
  const meta = syncMeta.value;
  if (meta.pending.includes(key)) {
    syncMeta.value = { ...meta, pending: meta.pending.filter((k) => k !== key) };
    dirty.add('sync');
  }
  if (key.startsWith('de:')) {
    const next=new Map(german.value);
    if(deleted || !value) next.delete(key.slice(3));
    else next.set(key.slice(3),{...value,updatedAt});
    german.value=next;
  } else if (key.startsWith('prep:')) {
    const next = new Map(prep.value);
    if (deleted || !value) next.delete(key.slice(5)); else next.set(key.slice(5), { ...value, updatedAt });
    prep.value = next;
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
  touch(key);
  emit({ key, value: deleted ? null : valueOf(key), deleted: Boolean(deleted), source: 'remote' });
  // This device has exam results the server does not: send the joined value. Compared with the trimmed
  // remote value, so that two app versions with different limits never answer each other for ever.
  if (joined && !sameExams(joined, joinResults({}, value))) updateTheory(joined);
  if (route) updateTheory({ route });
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
  return meta.pending.map((key) => {
    const value = valueOf(key);
    if (value === undefined || value === null) {
      return { key, value: null, updatedAt: meta.tombstones?.[key] ?? Date.now(), deleted: true };
    }
    return { key, value, updatedAt: value.updatedAt || 0, deleted: false };
  });
}

/** After a successful push: drop keys that did not change since they were sent. */
export function clearPending(sent) {
  const meta = syncMeta.value;
  const done = new Set(sent.filter((e) => localStamp(e.key) <= e.updatedAt).map((e) => e.key));
  const tombstones = { ...(meta.tombstones || {}) };
  for (const k of done) delete tombstones[k];
  syncMeta.value = { ...meta, pending: meta.pending.filter((k) => !done.has(k)), tombstones };
  touch('sync');
}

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
  const next = bumpDaily(daily.value, delta, dayKey());
  return updateDaily(next);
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
