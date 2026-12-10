// Hash router: URLs look like index.html#/word/A1%3Ayou?from=library
// Works on GitHub Pages sub-paths and inside Telegram. Old-site hashes (#study/…, #plan/…,
// #review-pool/…, #home) are redirected to the closest new route.
import { signal, computed } from '@preact/signals';
import { useEffect } from 'preact/hooks';

/** Current route: { path, params, query, name, meta, def, hash } */
export const route = signal({ path: '/', params: {}, query: {}, name: null, meta: {}, def: null, hash: '' });

/** Number of mounted useSessionMode(true) callers (views switch session mode for sub-states). */
export const sessionOverride = signal(0);

/**
 * True while a study session runs (route meta.session or a view's useSessionMode). The shell keeps
 * its chrome visible (v3); this flag drives the session layout, music ducking and focus mode.
 */
export const inSession = computed(() => Boolean(route.value.meta?.session) || sessionOverride.value > 0);

/** Number of mounted useBareMode(true) callers (first-run onboarding hides all chrome). */
export const bareOverride = signal(0);

/** True when the shell must hide all its chrome (rail, tab bar, focus panel): meta.bare or useBareMode. */
export const inBare = computed(() => Boolean(route.value.meta?.bare) || bareOverride.value > 0);

let table = [];
let started = false;
let lastHash = null;
let idx = 0;
const scrollPositions = new Map();

// ---------------------------------------------------------------- matching (pure)
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** '/practice/:mode(cards|quiz)' → { re, keys } */
export function compilePath(path) {
  if (path === '/' || path === '') return { re: /^\/?$/, keys: [] };
  const keys = [];
  const src = path
    .split('/')
    .filter(Boolean)
    .map((seg) => {
      const m = /^:(\w+)(?:\(([^)]+)\))?$/.exec(seg);
      if (!m) return escapeRe(seg);
      keys.push(m[1]);
      return m[2] ? `(${m[2]})` : '([^/]+)';
    })
    .join('/');
  return { re: new RegExp(`^/${src}/?$`), keys };
}

/** Sets the route table: [{ path, name, title, meta, load }]. */
export function setRoutes(list) {
  table = list.map((r) => ({ ...r, ...compilePath(r.path), meta: r.meta || {} }));
}

/** Finds the route for a path: { def, params } or null. */
export function matchRoute(path, list = table) {
  for (const def of list) {
    const m = def.re.exec(path);
    if (!m) continue;
    const params = {};
    def.keys.forEach((k, i) => {
      try { params[k] = decodeURIComponent(m[i + 1]); } catch { params[k] = m[i + 1]; }
    });
    return { def, params };
  }
  return null;
}

/** '#/library/difficult?q=go' → { path: '/library/difficult', query: { q: 'go' } } */
export function parseHash(hash) {
  const h = String(hash || '').replace(/^#/, '');
  if (!h.startsWith('/')) return { path: '/', query: {}, foreign: h || null };
  const qi = h.indexOf('?');
  const rawPath = qi < 0 ? h : h.slice(0, qi);
  const query = qi < 0 ? {} : Object.fromEntries(new URLSearchParams(h.slice(qi + 1)));
  const path = rawPath.replace(/\/{2,}/g, '/').replace(/(.)\/+$/, '$1') || '/';
  return { path, query, foreign: null };
}

const LEGACY_WORDS = {
  home: '/', cards: '/practice/cards', tests: '/practice/quiz', spelling: '/practice/spelling',
  sentences: '/practice/sentences', library: '/library', favorites: '/library/favorites', difficult: '/library/difficult',
};

/**
 * New hash for an old-site hash, or null when nothing to do.
 * '#study/words/home' → '#/', '#study/words/cards' → '#/practice/cards', '#plan/review/words' → '#/review'.
 * Telegram launch parameters (#tgWebAppData=…) are left alone.
 */
export function legacyRedirect(hash) {
  const h = String(hash || '').replace(/^#/, '');
  if (!h || h.startsWith('/') || /^tgWebApp/.test(h)) return null;
  if (h === 'home' || h === 'today') return '#/';
  let m = /^study\/(words|phrasal|images)(?:\/([\w-]+))?/.exec(h);
  if (m) {
    const [, c, view = 'home'] = m;
    if (c === 'words') return `#${LEGACY_WORDS[view] ?? '/'}`;
    const base = c === 'phrasal' ? '/phrasal' : '/images';
    if (['cards', 'tests', 'spelling', 'sentences'].includes(view)) {
      const mode = view === 'tests' ? 'quiz' : view;
      return `#/practice/${mode}?c=${c}`;
    }
    if (view === 'favorites' || view === 'difficult') return `#/library/${view}`;
    return `#${base}`;
  }
  m = /^plan\/(new|review)/.exec(h);
  if (m) return m[1] === 'new' ? '#/learn' : '#/review';
  if (/^review-pool/.test(h)) return '#/review';
  return '#/';
}

/** Builds a path from a pattern: buildPath('/word/:id', { id: 'A1:you' }) → '/word/A1%3Ayou'. */
export function buildPath(pattern, params = {}, query = null) {
  const path = pattern.replace(/:(\w+)(\([^)]*\))?/g, (_, k) => encodeURIComponent(params[k] ?? ''));
  const qs = query ? new URLSearchParams(Object.entries(query).filter(([, v]) => v != null && v !== '')).toString() : '';
  return qs ? `${path}?${qs}` : path;
}

/** href for links: href('/library') → '#/library'. */
export const href = (path) => `#${path.startsWith('/') ? path : `/${path}`}`;

// ---------------------------------------------------------------- runtime
function resolve(hash) {
  const { path, query } = parseHash(hash);
  const found = matchRoute(path);
  const def = found?.def ?? table.find((r) => r.name === 'not-found') ?? null;
  return {
    path,
    params: found?.params ?? {},
    query,
    name: def?.name ?? null,
    meta: def?.meta ?? {},
    def,
    hash,
  };
}

function update({ restore = false } = {}) {
  if (typeof window === 'undefined') return;
  const hash = window.location.hash;
  const redirect = legacyRedirect(hash);
  if (redirect) {
    window.history.replaceState({ idx }, '', redirect);
    return update({ restore });
  }
  if (hash === lastHash) return;
  lastHash = hash;
  route.value = resolve(hash);
  const target = restore ? scrollPositions.get(idx) ?? 0 : 0;
  window.requestAnimationFrame?.(() => window.scrollTo?.(0, target));
}

function onPop(e) {
  const next = typeof e?.state?.idx === 'number' ? e.state.idx : idx;
  idx = next;
  update({ restore: true });
}

/** Starts listening. Call once with the route table (main.jsx). */
export function startRouter(list) {
  if (list) setRoutes(list);
  if (typeof window === 'undefined') return () => {};
  if (typeof window.history.state?.idx === 'number') idx = window.history.state.idx;
  else window.history.replaceState({ ...(window.history.state || {}), idx: 0 }, '', window.location.href);
  lastHash = null;
  update();
  if (!started) {
    started = true;
    window.addEventListener('popstate', onPop);
    window.addEventListener('hashchange', () => update());
    if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';
  }
  return () => {
    started = false;
    window.removeEventListener('popstate', onPop);
  };
}

/**
 * Goes to a path ('/word/A1%3Ayou' or '#/word/…').
 * { replace: true } replaces the current history entry.
 */
export function navigate(to, { replace = false } = {}) {
  if (typeof window === 'undefined') return;
  const hash = to.startsWith('#') ? to : href(to);
  scrollPositions.set(idx, window.scrollY || 0);
  if (hash === window.location.hash) {
    lastHash = null;
    update();
    return;
  }
  if (replace) window.history.replaceState({ idx }, '', hash);
  else window.history.pushState({ idx: ++idx }, '', hash);
  update();
}

/** True when there is an in-app page to go back to. */
export const canGoBack = () => idx > 0;

/** Back within the app, or to `fallback` when the app was opened on this page. */
export function back(fallback = '/') {
  if (typeof window === 'undefined') return;
  if (idx > 0) window.history.back();
  else navigate(fallback, { replace: true });
}

/** Nav helper: is `path` the current route (or its parent when exact = false)? */
export function isActive(path, { exact = false } = {}) {
  const cur = route.value.path;
  if (exact || path === '/') return cur === path;
  return cur === path || cur.startsWith(`${path}/`);
}

/**
 * Views call useBareMode(true) when the shell chrome must disappear entirely (first-run onboarding).
 */
export function useBareMode(active = true) {
  useEffect(() => {
    if (!active) return undefined;
    bareOverride.value += 1;
    return () => { bareOverride.value = Math.max(0, bareOverride.value - 1); };
  }, [active]);
}

/**
 * Views call useSessionMode(true) for sub-states that are study sessions on a non-session route
 * (e.g. a running listening drill or placement test). The chrome stays; the optional «Фокус-режим»
 * button appears.
 */
export function useSessionMode(active = true) {
  useEffect(() => {
    if (!active) return undefined;
    sessionOverride.value += 1;
    return () => { sessionOverride.value = Math.max(0, sessionOverride.value - 1); };
  }, [active]);
}

/** Test helper. */
export function __resetRouter() {
  table = [];
  lastHash = null;
  idx = 0;
  sessionOverride.value = 0;
  bareOverride.value = 0;
  scrollPositions.clear();
}
