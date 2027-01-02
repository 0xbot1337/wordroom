// Cloud sync (ARCHITECTURE §5), only when signed in and a server exists.
// Push: pending keys (p:*, settings, daily, focus) + reviews recorded here and not yet accepted.
// Pull: everything changed on the server since our cursor. Merge: last-writer-wins by
// updatedAt, applied with store.applyRemote (no echo). Runs on login, every 5 minutes,
// when the browser comes online, when the tab becomes visible, and 20 s after local changes.
// Failures back off exponentially (5 s … 5 min).
import { signal } from '@preact/signals';
import { api, detectServer, serverAvailable, ApiError } from './api.js';
import * as store from './store.js';
import { toast } from './toast.js';

const INTERVAL = 5 * 60_000;
const CHANGE_DELAY = 20_000;
const ITEM_BATCH = 500;
const REVIEW_BATCH = 2000;

/** { state: 'disabled'|'idle'|'syncing'|'offline'|'error', lastSync, error } */
export const syncStatus = signal({ state: 'disabled', lastSync: 0, error: null });

let running = null;
let again = false;
let started = false;
let generation=0;
let account = null; // whose data the running sync carries: it may begin while the profile is being switched
const isStale = (g) => g !== generation || store.user.value?.id !== account;
function ensureProfile(g){if(isStale(g)) throw new Error('Профиль изменён')}
let intervalTimer = null;
let retryTimer = null;
let changeTimer = null;
let againTimer = null;
let failures = 0;
let unsubscribe = null;

const setStatus = (patch) => { syncStatus.value = { ...syncStatus.value, ...patch }; };

/** Pure: should a server entry replace the local value? (last-writer-wins; on a tie the server's value wins) */
export const remoteWins = (localUpdatedAt, remoteUpdatedAt) => (Number(remoteUpdatedAt) || 0) >= (Number(localUpdatedAt) || 0);

const MAX_PAGES = 50;
let lastMore = false;
// clock_skew: the device clock is far ahead; retrying cannot help until the learner changes something.
let paused = false;

/** Backoff delay after n consecutive failures. */
export const backoffDelay = (n) => Math.min(5 * 60_000, 5000 * 2 ** Math.max(0, n - 1));

/** The server refuses a whole push when one value is over 64 KB (MAX_VALUE_BYTES). */
export const MAX_VALUE_BYTES = 64 * 1024;
/** Lessons, exams and the grammar route together (MAX_THEORY_BYTES on the server). */
export const MAX_THEORY_BYTES = 256 * 1024;
const encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
export const valueBytes = (value) => {
  const json = JSON.stringify(value ?? null) ?? 'null';
  return encoder ? encoder.encode(json).length : json.length * 3;
};
const tooLargeWarned = new Set();

const KEY_NAMES = { settings: 'настройки', daily: 'план на день', focus: 'заметки и таймер фокуса', theory: 'прогресс по грамматике' };
const keyName = (key) => KEY_NAMES[key] ?? (key.startsWith('prep:') ? 'ответы на задания экзамена' : null) ?? (key.startsWith('p:custom:') ? 'своё слово' : `слово ${key.split(':').slice(2).join(':')}`);

/** Pending entries that fit the server's size limit; oversized ones stay pending and are named once. */
function pushableEntries() {
  const out = [];
  for (const e of store.pendingEntries()) {
    if (store.isUnsaved(e.key)) continue;
    const max = e.key === 'theory' ? MAX_THEORY_BYTES : MAX_VALUE_BYTES;
    if (!e.deleted && valueBytes(e.value) > max - 256) {
      if (!tooLargeWarned.has(e.key)) {
        tooLargeWarned.add(e.key);
        toast(`Не получилось синхронизировать ${keyName(e.key)}: слишком много текста (больше ${max / 1024} КБ). Сократи заметки — остальное синхронизируется.`, { tone: 'error', id: `sync-size-${e.key}`, duration: 10000 });
      }
      continue;
    }
    out.push(e);
    if (out.length >= ITEM_BATCH) break;
  }
  return out;
}

/** Memory and storage are equal, with what other tabs have stored and not sent, closed ones too (lib/store.js, defaultSync). */
async function upToDate(g) {
  await store.refresh();
  ensureProfile(g);
}

/** What this browser has itself (store.knownHere). Needed only while the guest's progress waits to move in. */
let known = () => false;
/** Does an answer of the server hold progress? Only an account without any takes the guest's (store.adoptGuest). */
const holdsProgress = (res, isKnown = () => false) => (res?.reviews || []).some((r) => !isKnown(r)) || (res?.items || []).some((x) => { const { key, value, deleted } = x; return !deleted && value && (/^(p|de|prep):/.test(key)
  || (key === 'settings' && value.onboardingDone) || (key === 'theory' && Object.values(value).some((v) => v && typeof v === 'object' && Object.keys(v).length))) && !isKnown(x); });

async function pullAll({ first = false } = {}) {
  const g=generation;
  let found = Boolean(store.syncMeta.value.cursor); // something was read before, nobody knows what
  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await api.get(`/api/sync?since=${encodeURIComponent(store.syncMeta.value.cursor || 0)}`);
    ensureProfile(g);await upToDate(g);
    const isFirst = first && store.syncMeta.value.syncedUser !== store.user.value?.id;
    found ||= holdsProgress(res);
    applyResponse(res, { first: isFirst, newAccount: isFirst && !res?.more ? !found : null });
    if (!res.more) break;
  }
}

async function pushPull() {
  const g=generation;
  const uid = store.user.value?.id ?? null;
  await upToDate(g);
  const meta0 = store.syncMeta.value;
  // First sync of this account on this device: pull before pushing, and let the server's
  // settings/daily/focus win over values this device stamped before signing in (defaults from
  // onboarding, a v1 migration). Otherwise a fresh device would overwrite the learner's settings.
  // Done by another tab, it is not repeated here: that would undo changes made since.
  const first = meta0.syncedUser !== uid && (!meta0.cursor || meta0.syncedUser != null);
  if (first) await pullAll({ first: true });
  ensureProfile(g);
  if (store.syncMeta.value.newAccount) {
    known = await store.knownHere();
    ensureProfile(g);
    // The move has waited for this sync: meanwhile another device may have filled the account.
    if (!first) await pullAll();
    ensureProfile(g);
  }
  const moved = await store.adoptGuest();
  if (moved) toast('Прогресс из этого браузера теперь в твоём аккаунте.', { tone: 'success', id: 'guest-moved', duration: 8000 });
  ensureProfile(g);
  if (first) store.updateSyncMeta({ syncedUser: uid });
  let pushedAny = false;
  for (let guard = 0; guard < MAX_PAGES; guard++) {
    await upToDate(g);
    const meta = store.syncMeta.value;
    const items = pushableEntries();
    const reviews = store.pendingReviews(REVIEW_BATCH);
    if (!items.length && !reviews.length) break;
    const res = await api.post('/api/sync', { since: meta.cursor || 0, items, reviews });
    ensureProfile(g);await upToDate(g);applyResponse(res);
    if (items.length) store.clearPending(items);
    store.markReviewsPushed(reviews);
    pushedAny = true;
  }
  // Pull (again after pushing when the server paged its answer: res.more).
  if ((!pushedAny && !first) || lastMore) await pullAll();
  ensureProfile(g);
  if (uid != null && store.syncMeta.value.syncedUser !== uid) store.updateSyncMeta({ syncedUser: uid });
}

function applyResponse(res, { first = false, newAccount = null } = {}) {
  if (!res || typeof res !== 'object') throw new ApiError('bad_response');
  if (newAccount == null && store.syncMeta.value.newAccount && holdsProgress(res, known)) newAccount = false;
  for (const entry of res.items || []) {
    store.applyRemote(entry, { force: first && store.SYNCED_KEYS.includes(entry?.key) && !entry?.deleted });
  }
  store.mergeReviews(res.reviews || []);
  // In one step with the cursor: the first answer comes only once.
  if (newAccount != null) store.updateSyncMeta({ newAccount });
  if (res.rev != null) store.updateSyncMeta({ cursor: Math.max(Number(res.rev) || 0, store.syncMeta.value.cursor || 0) });
  lastMore = Boolean(res.more);
}

/**
 * Runs one sync now (coalesces concurrent calls). Resolves true on success.
 * Busy/unavailable answers (429 sync_busy, 503 unavailable) are retried with backoff.
 * { manual: true } — the learner pressed «Синхронизировать сейчас» (also lifts a clock_skew pause).
 */
export function syncNow(opts) {
  if (opts?.manual) paused = false;
  if (!store.isSignedIn.value) { setStatus({ state: 'disabled', error: null }); return Promise.resolve(false); }
  if (!store.online.value) { setStatus({ state: 'offline' }); return Promise.resolve(false); }
  if (paused) return Promise.resolve(false);
  if (running && !isStale(generation)) { again = true; return running; }
  if (running) generation++; // it belongs to the account before
  account = store.user.value.id;
  const g=generation;
  running = (async () => {
    lastMore = false;
    setStatus({ state: 'syncing', error: null });
    try {
      // Re-check unless the server already answered: a first check that failed offline or on a
      // slow network must not switch sync off for the rest of the page session.
      if (!(await detectServer({ force: serverAvailable.value !== true }))) throw new ApiError('no_server');
      ensureProfile(g);await pushPull();ensureProfile(g);
      failures = 0;
      clearTimeout(retryTimer);
      const now = Date.now();
      store.updateSyncMeta({ lastSync: now });
      setStatus({ state: 'idle', lastSync: now, error: null });
      return true;
    } catch (err) {
      if(g!==generation)return false;
      if (isStale(g)) { setStatus({ state: 'disabled', error: null }); return false; }
      failures++;
      if (err?.code === 'unauthorized') {
        await store.switchProfile(null).catch(() => null); // the storage cannot be read: the next sync tries again
        setStatus({ state: 'disabled', error: err });
        toast(err.message, { tone: 'error', id: 'sync-auth', duration: 8000 });
        return false;
      }
      if (err?.code === 'clock_skew') {
        // Stop automatic retries until the next local change (see startSync's onChange).
        paused = true;
        setStatus({ state: 'error', error: err });
        toast(err.message || 'Часы на устройстве спешат. Проверь дату и время, затем измени что-нибудь, чтобы повторить синхронизацию.', { tone: 'error', id: 'sync-clock', duration: 10000 });
        return false;
      }
      setStatus({ state: err?.code === 'network' || err?.code === 'timeout' ? 'offline' : 'error', error: err });
      // Everything else (including no_server: timeout, network, 503 at the health check) is retried with backoff.
      clearTimeout(retryTimer);
      retryTimer = setTimeout(() => syncNow(), backoffDelay(failures));
      return false;
    } finally {
      if(g!==generation)return false;
      running = null;
      if (again) { again = false; againTimer = setTimeout(() => syncNow(), 0); }
    }
  })();
  return running;
}

function onOnline() { detectServer({ force: true }).then(() => { if (started) syncNow(); }); }
function onVisibility() { if (document.visibilityState === 'visible') syncNow(); }

/** Starts periodic sync (idempotent). Called at startup when signed in and after login. */
export function startSync() {
  if (!started) {
    started = true;
    intervalTimer = setInterval(() => syncNow(), INTERVAL);
    if (typeof window !== 'undefined') {
      window.addEventListener('online', onOnline);
      document.addEventListener('visibilitychange', onVisibility);
    }
    unsubscribe = store.onChange((change) => {
      if (change.source !== 'local' || !store.isSignedIn.value) return;
      paused = false;
      clearTimeout(changeTimer);
      changeTimer = setTimeout(() => syncNow(), CHANGE_DELAY);
    });
  }
  return syncNow();
}

/** Stops timers (logout). */
export function stopSync() {
  generation++; running=null; again=false;
  started = false;
  paused = false;
  clearInterval(intervalTimer);
  clearTimeout(retryTimer);
  clearTimeout(changeTimer);
  clearTimeout(againTimer);
  unsubscribe?.();
  unsubscribe = null;
  if (typeof window !== 'undefined') {
    window.removeEventListener('online', onOnline);
    document.removeEventListener('visibilitychange', onVisibility);
  }
  setStatus({ state: 'disabled', error: null });
}

/**
 * Forget the server cursor (another account signs in on this device). Reviews already pushed
 * stay marked as pushed, so the previous account's log is never uploaded to the new one.
 */
export function resetSyncCursor() {
  store.updateSyncMeta({ cursor: 0, lastSync: 0, syncedUser: null });
}
