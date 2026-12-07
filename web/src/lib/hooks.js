// Small hooks shared by views.
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';

/**
 * Runs an async loader and tracks its state.
 *   const { data, error, loading, slow, reload } = useAsync(() => getLevel('A1'), ['A1']);
 * `slow` turns true after 300 ms of loading (show a Skeleton only then).
 * Stale results (deps changed meanwhile) are ignored.
 */
export function useAsync(fn, deps = [], { slowAfter = 300 } = {}) {
  const [state, setState] = useState({ data: undefined, error: null, loading: true, slow: false });
  const [nonce, setNonce] = useState(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: null, slow: false }));
    const slowTimer = setTimeout(() => { if (alive) setState((s) => (s.loading ? { ...s, slow: true } : s)); }, slowAfter);
    Promise.resolve()
      .then(() => fnRef.current())
      .then(
        (data) => { if (alive) setState({ data, error: null, loading: false, slow: false }); },
        (error) => { if (alive) setState({ data: undefined, error, loading: false, slow: false }); },
      )
      .finally(() => clearTimeout(slowTimer));
    return () => { alive = false; clearTimeout(slowTimer); };
  }, [...deps, nonce]);
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return { ...state, reload };
}

/** True while a media query matches: useMediaQuery('(min-width: 1280px)'). */
export function useMediaQuery(query) {
  const get = () => (typeof matchMedia === 'function' ? matchMedia(query).matches : false);
  const [matches, setMatches] = useState(get);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return undefined;
    const mq = matchMedia(query);
    const on = () => setMatches(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return matches;
}

/** Debounced copy of a value (search inputs). */
export function useDebouncedValue(value, ms = 150) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Calls fn every `ms` while mounted (timers). */
export function useInterval(fn, ms) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (ms == null) return undefined;
    const t = setInterval(() => ref.current(), ms);
    return () => clearInterval(t);
  }, [ms]);
}

/** Sets document.title to «<title> — Wordroom» while mounted. */
export function useDocumentTitle(title) {
  useEffect(() => {
    if (title) document.title = `${title} — Wordroom`;
  }, [title]);
}
