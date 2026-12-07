// Key-value persistence: IndexedDB database "wordroom", object store "kv" (via idb-keyval).
// Falls back to an in-memory Map when IndexedDB is unavailable (some private modes,
// file://, blocked storage). The fallback keeps the app usable; `storageKind` tells the UI.
import { createStore, get, set, setMany, getMany, del, delMany, entries, keys, clear } from 'idb-keyval';
import { signal } from '@preact/signals';

export const DB_NAME = 'wordroom';
export const STORE_NAME = 'kv';

/** 'pending' until the first operation, then 'idb' or 'memory'. */
export const storageKind = signal('pending');
/** Last write error (quota, blocked) or null. */
export const storageError = signal(null);

function memoryBackend(map = new Map()) {
  const clone = (v) => (v === undefined ? undefined : structuredCloneSafe(v));
  return {
    kind: 'memory',
    get: async (k) => clone(map.get(k)),
    getMany: async (ks) => ks.map((k) => clone(map.get(k))),
    set: async (k, v) => { map.set(k, clone(v)); },
    setMany: async (list) => { for (const [k, v] of list) map.set(k, clone(v)); },
    del: async (k) => { map.delete(k); },
    delMany: async (ks) => { for (const k of ks) map.delete(k); },
    entries: async () => [...map.entries()].map(([k, v]) => [k, clone(v)]),
    keys: async () => [...map.keys()],
    clear: async () => { map.clear(); },
  };
}

function structuredCloneSafe(v) {
  try {
    return typeof structuredClone === 'function' ? structuredClone(v) : JSON.parse(JSON.stringify(v));
  } catch {
    return JSON.parse(JSON.stringify(v));
  }
}

function idbBackend(idbStore) {
  return {
    kind: 'idb',
    get: (k) => get(k, idbStore),
    getMany: (ks) => getMany(ks, idbStore),
    set: (k, v) => set(k, v, idbStore),
    setMany: (list) => setMany(list, idbStore),
    del: (k) => del(k, idbStore),
    delMany: (ks) => delMany(ks, idbStore),
    entries: () => entries(idbStore),
    keys: () => keys(idbStore),
    clear: () => clear(idbStore),
  };
}

const withTimeout = (promise, ms) =>
  Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('IndexedDB timeout')), ms))]);

async function detect({ dbName, storeName, timeout }) {
  try {
    if (typeof indexedDB === 'undefined' || !indexedDB) throw new Error('IndexedDB is not available');
    const backend = idbBackend(createStore(dbName, storeName));
    await withTimeout(backend.get('__probe__'), timeout);
    return backend;
  } catch (err) {
    if (typeof console !== 'undefined') console.warn('[wordroom] IndexedDB unavailable, progress is kept in memory only:', err?.message ?? err);
    return memoryBackend();
  }
}

/**
 * Creates a storage facade. All methods are async and never throw on read;
 * write errors are reported through `storageError` and rethrown.
 */
export function createStorage({ dbName = DB_NAME, storeName = STORE_NAME, timeout = 3000, memory = false } = {}) {
  let backendPromise = null;
  const backend = () => {
    if (!backendPromise) {
      backendPromise = (memory ? Promise.resolve(memoryBackend()) : detect({ dbName, storeName, timeout })).then((b) => {
        storageKind.value = b.kind;
        return b;
      });
    }
    return backendPromise;
  };
  const read = (fn, fallback) => async (...args) => {
    const b = await backend();
    try {
      return await b[fn](...args);
    } catch (err) {
      console.warn(`[wordroom] storage.${fn} failed`, err);
      return fallback;
    }
  };
  const write = (fn) => async (...args) => {
    const b = await backend();
    try {
      const out = await b[fn](...args);
      if (storageError.value) storageError.value = null;
      return out;
    } catch (err) {
      storageError.value = err;
      throw err;
    }
  };
  return {
    ready: () => backend().then((b) => b.kind),
    get: read('get', undefined),
    getMany: read('getMany', []),
    entries: read('entries', []),
    keys: read('keys', []),
    set: write('set'),
    setMany: write('setMany'),
    del: write('del'),
    delMany: write('delMany'),
    clear: write('clear'),
  };
}

/** The app-wide storage instance. */
export const storage = createStorage();
