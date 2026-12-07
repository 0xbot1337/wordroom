// Cloud sync (ARCHITECTURE §5), only when signed in and a server exists.
// Push: pending keys (p:*, settings, daily, focus) + reviews newer than the last push.
// Pull: everything changed on the server since our cursor. Merge: last-writer-wins by
// updatedAt, applied with store.applyRemote (no echo). Runs on login, every 5 minutes,
// when the browser comes online, when the tab becomes visible, and 20 s after local changes.
// Failures back off exponentially (5 s … 5 min).
import { signal } from '@preact/signals';
import { api, detectServer, ApiError } from './api.js';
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
let intervalTimer = null;
let retryTimer = null;
let changeTimer = null;
let failures = 0;
let unsubscribe = null;

const setStatus = (patch) => { syncStatus.value = { ...syncStatus.value, ...patch }; };

/** Pure: should a server entry replace the local value? (last-writer-wins, ties keep local) */
export const remoteWins = (localUpdatedAt, remoteUpdatedAt) => (Number(remoteUpdatedAt) || 0) > (Number(localUpdatedAt) || 0);

/** Backoff delay after n consecutive failures. */
export const backoffDelay = (n) => Math.min(5 * 60_000, 5000 * 2 ** Math.max(0, n - 1));

async function pushPull() {
  // Pull-only when nothing is pending.
  let pushedAny = false;
  for (let guard = 0; guard < 50; guard++) {
    const meta = store.syncMeta.value;
    const items = store.pendingEntries().slice(0, ITEM_BATCH);
    const reviews = store.reviews.value.filter((r) => r.t > (meta.reviewsPushed || 0)).slice(0, REVIEW_BATCH);
    if (!items.length && !reviews.length) break;
    const res = await api.post('/api/sync', { since: meta.cursor || 0, items, reviews });
    applyResponse(res);
    if (items.length) store.clearPending(items);
    const lastT = reviews.length ? reviews[reviews.length - 1].t : meta.reviewsPushed || 0;
    store.updateSyncMeta({ reviewsPushed: Math.max(meta.reviewsPushed || 0, lastT) });
    pushedAny = true;
  }
  if (!pushedAny) {
    const res = await api.get(`/api/sync?since=${encodeURIComponent(store.syncMeta.value.cursor || 0)}`);
    applyResponse(res);
  }
}

function applyResponse(res) {
  if (!res || typeof res !== 'object') throw new ApiError('bad_response');
  for (const entry of res.items || []) store.applyRemote(entry);
  store.mergeReviews(res.reviews || []);
  if (res.rev != null) store.updateSyncMeta({ cursor: Math.max(Number(res.rev) || 0, store.syncMeta.value.cursor || 0) });
}

/** Runs one sync now (coalesces concurrent calls). Resolves true on success. */
export function syncNow() {
  if (!store.isSignedIn.value) { setStatus({ state: 'disabled', error: null }); return Promise.resolve(false); }
  if (!store.online.value) { setStatus({ state: 'offline' }); return Promise.resolve(false); }
  if (running) { again = true; return running; }
  running = (async () => {
    setStatus({ state: 'syncing', error: null });
    try {
      if (!(await detectServer())) throw new ApiError('no_server');
      await pushPull();
      failures = 0;
      clearTimeout(retryTimer);
      const now = Date.now();
      store.updateSyncMeta({ lastSync: now });
      setStatus({ state: 'idle', lastSync: now, error: null });
      return true;
    } catch (err) {
      failures++;
      if (err?.code === 'unauthorized') {
        store.setAuth(null);
        setStatus({ state: 'disabled', error: err });
        toast(err.message, { tone: 'error', id: 'sync-auth', duration: 8000 });
        return false;
      }
      setStatus({ state: err?.code === 'network' || err?.code === 'timeout' ? 'offline' : 'error', error: err });
      if (err?.code !== 'no_server') {
        clearTimeout(retryTimer);
        retryTimer = setTimeout(() => syncNow(), backoffDelay(failures));
      }
      return false;
    } finally {
      running = null;
      if (again) { again = false; setTimeout(() => syncNow(), 0); }
    }
  })();
  return running;
}

function onOnline() { detectServer({ force: true }).then(() => syncNow()); }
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
      clearTimeout(changeTimer);
      changeTimer = setTimeout(() => syncNow(), CHANGE_DELAY);
    });
  }
  return syncNow();
}

/** Stops timers (logout). */
export function stopSync() {
  started = false;
  clearInterval(intervalTimer);
  clearTimeout(retryTimer);
  clearTimeout(changeTimer);
  unsubscribe?.();
  unsubscribe = null;
  if (typeof window !== 'undefined') {
    window.removeEventListener('online', onOnline);
    document.removeEventListener('visibilitychange', onVisibility);
  }
  setStatus({ state: 'disabled', error: null });
}

/** Forget the server cursor (another account signs in on this device). */
export function resetSyncCursor() {
  store.updateSyncMeta({ cursor: 0, lastSync: 0, reviewsPushed: 0 });
}
