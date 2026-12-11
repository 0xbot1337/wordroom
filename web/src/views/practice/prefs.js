// Last practice choices, kept in settings.practice (synced with the other settings):
//   { mode, c, scopes: { words, phrasal, images, custom }, list, tag, pool, n, dir, type, order }
// The scope is remembered per collection, so switching collections keeps each choice.
import { settings, updateSettings } from '../../lib/store.js';
import { normalizeOptions, PRACTICE_MODES } from './deck.js';

/** Saved prefs (raw, possibly empty). */
export function readPrefs() {
  const p = settings.peek().practice;
  return p && typeof p === 'object' ? p : {};
}

/** Saved base options for collection `c` (or the saved collection). */
export function baseOptions(c = null, prefs = readPrefs()) {
  const coll = c ?? prefs.c ?? 'words';
  return { ...prefs, c: coll, scope: prefs.scopes?.[coll] ?? null };
}

/** Options for a setup or a run: query values win, then saved prefs, then defaults. */
export function resolveOptions(raw = {}, prefs = readPrefs()) {
  const level = settings.peek().level;
  const c = raw.c ?? prefs.c ?? 'words';
  return normalizeOptions(raw, baseOptions(c, prefs), { level });
}

/** Saved mode, if valid. */
export function savedMode(prefs = readPrefs()) {
  return PRACTICE_MODES.includes(prefs.mode) ? prefs.mode : 'cards';
}

/** Remembers the choices of a run that was started from the setup panel. */
export function savePrefs(mode, o) {
  const prev = readPrefs();
  const listRun = o.c === 'all' && o.list !== 'all'; // a progress list across collections is not remembered as the collection
  const next = {
    mode,
    c: listRun ? prev.c ?? 'words' : o.c,
    scopes: listRun ? { ...(prev.scopes || {}) } : { ...(prev.scopes || {}), [o.c]: o.scope },
    list: o.list,
    tag: o.tag,
    pool: o.pool,
    n: o.n,
    dir: o.dir,
    type: o.type,
    order: o.order,
  };
  if (JSON.stringify(prev) === JSON.stringify(next)) return prev;
  updateSettings({ practice: next });
  return next;
}
