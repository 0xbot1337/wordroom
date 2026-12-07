// Details loading with a small per-item cache (data.js caches the files; this caches the
// normalised result and lets a session prefetch the next cards).
import { useEffect, useState } from 'preact/hooks';

const cache = new Map(); // key → { promise, value, error, done }

/** Loads (once) the Details of a StudyItem. Resolves null when the item has none or loading failed. */
export function loadDetails(item) {
  if (!item?.key) return Promise.resolve(null);
  let entry = cache.get(item.key);
  if (entry) return entry.promise;
  entry = { value: null, error: null, done: false };
  entry.promise = Promise.resolve()
    .then(() => (typeof item.details === 'function' ? item.details() : item.details ?? null))
    .then(
      (value) => {
        entry.value = value ?? null;
        entry.done = true;
        return entry.value;
      },
      (error) => {
        entry.error = error;
        entry.done = true;
        // let a later attempt retry (offline now, online later)
        if (cache.get(item.key) === entry) cache.delete(item.key);
        return null;
      },
    );
  cache.set(item.key, entry);
  return entry.promise;
}

/** Details already loaded for a key (undefined while unknown). */
export function peekDetails(key) {
  const e = cache.get(key);
  return e?.done ? e.value : undefined;
}

/** Starts loading details for several items (next cards of a session). */
export function prefetchDetails(items) {
  for (const it of items) if (it) loadDetails(it);
}

/** Test helper. */
export function clearDetailsCache() {
  cache.clear();
}

/**
 * Hook: { details, ready, error } for an item. `ready` turns true when loading finished
 * (details may still be null) or after `timeout` ms, so a slow network never blocks a card.
 */
export function useDetails(item, { timeout = 0 } = {}) {
  const key = item?.key ?? null;
  const known = key ? peekDetails(key) : null;
  const [state, setState] = useState(() => ({ key, details: known ?? null, ready: !key || known !== undefined, error: null }));
  useEffect(() => {
    if (!key) {
      setState({ key, details: null, ready: true, error: null });
      return undefined;
    }
    const pre = peekDetails(key);
    if (pre !== undefined) {
      setState({ key, details: pre, ready: true, error: null });
      return undefined;
    }
    let alive = true;
    setState({ key, details: null, ready: false, error: null });
    const timer = timeout > 0 ? setTimeout(() => { if (alive) setState((s) => (s.key === key && !s.ready ? { ...s, ready: true } : s)); }, timeout) : null;
    loadDetails(item).then((details) => {
      if (!alive) return;
      setState({ key, details, ready: true, error: null });
    });
    return () => { alive = false; if (timer) clearTimeout(timer); };
  }, [key]);
  // A stale state from the previous item must never leak into the next one.
  if (state.key !== key) return { details: known ?? null, ready: !key || known !== undefined, error: null };
  return state;
}
