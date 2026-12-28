// Progress of the themed lessons: theory.themes = { [theme]: { [part]: [day, right, total], later: [day, right, total] } }.
import { addDays, dayKey, isValidDayKey } from '../../lib/date.js';

const isPart = (v) => Array.isArray(v) && isValidDayKey(v[0]);
export function mergeThemes(a, b) {
  const out = {};
  for (const src of [a, b]) for (const [id, row] of Object.entries(src ?? {})) for (const [part, v] of Object.entries(row ?? {})) {
    if (!isPart(v)) continue;
    const old = out[id]?.[part];
    if (!old || v[0] > old[0] || (v[0] === old[0] && (v[1] ?? 0) > (old[1] ?? 0))) (out[id] ??= {})[part] = v;
  }
  return out;
}
export const withPart = (theory, id, part, right = 0, total = 0, day = dayKey()) => ({ themes: mergeThemes(theory?.themes, { [id]: { [part]: [day, right, total] } }) });
export const partOf = (theory, id, part) => (isPart(theory?.themes?.[id]?.[part]) ? theory.themes[id][part] : null);

/**
 * The theme the learner is in: { theme, left: [parts], later } — `later` when its words are due in a new situation.
 * A started theme goes first, then a due check, then the closest theme not opened yet. `list`: themesFor(level).
 */
export function currentTheme(theory, list, parts, laterDays, today = dayKey()) {
  const left = (t) => parts.filter((p) => !partOf(theory, t.id, p.id));
  const due = list.find((t) => { const w = partOf(theory, t.id, 'words'); return w && !partOf(theory, t.id, 'later') && addDays(w[0], laterDays) <= today; });
  if (due) return { theme: due, left: left(due), later: true };
  const open = list.find((t) => left(t).length && left(t).length < parts.length);
  if (open) return { theme: open, left: left(open), later: false };
  const fresh = list.find((t) => left(t).length);
  return fresh ? { theme: fresh, left: left(fresh), later: false } : null;
}
