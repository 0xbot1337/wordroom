// The editor's decisions over the published exam files (server/src/routes/exam-bank.js). One answer of the
// server serves the whole session and is kept on the device, so without a connection the last known ones work. A release
// may bring its own change of the same task: then a change that no longer fits is not applied by halves.
import { detectServer, request } from './api.js';
import { fetchData } from './data.js';

const STORE = 'wr_exam_edits:';
const QUESTION = ['q', 'options', 'answer', 'answers', 'parts', 'fix'], SOLID = [...QUESTION, 'whyNot'];
/** A short fingerprint (FNV-1a) of a question. */
const mark = (v) => { let h = 0x811c9dc5; for (const c of JSON.stringify(v)) h = Math.imul(h ^ c.codePointAt(0), 0x01000193) >>> 0; return h.toString(36); };
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * { item, conflict }: conflict is a list of fields that are not applied. Fields of the question itself go together or not
 * at all, and only onto the version they were made for: a key must not land on options that a release has changed.
 * A changed question gets a version of its own, so answers and remarks before and after the edit are told apart. It is made
 * of the question, not of the edit: a later edit of the explanation alone keeps it.
 */
export function mergeEdit(item, e) {
  if (!e.p) return { item, conflict: [] };
  const from = e.pv ?? e.v, moved = Boolean(from && item.v) && from !== item.v;
  const conflict = Object.keys(e.p).filter((k) => !same(item[k], e.p[k]) && ((moved && SOLID.includes(k)) || !same(item[k], e.b?.[k])));
  const broken = conflict.some((k) => SOLID.includes(k));
  const fields = Object.entries(e.p).filter(([k]) => !conflict.includes(k) && !(broken && SOLID.includes(k)));
  if (!fields.length) return { item, conflict };
  const next = { ...item, ...Object.fromEntries(fields), ...(conflict.length ? {} : { st: 4 }) };
  if (item.v && QUESTION.some((k) => !same(item[k], next[k]))) next.v = `${item.v}.${mark(QUESTION.map((k) => next[k] ?? null))}`;
  return { item: next, conflict };
}

/** A task under the decision in force: { item | null, conflict }. Used by the site and by the panel, so both show the same. */
export function decide(item, e) {
  if (e.a === 'exclude') return { item: null, conflict: [] };
  const m = mergeEdit(item, e);
  if (e.a !== 'approve') return m;
  // An approval of an older text says nothing about this one; an approval of this one settles the conflict with the edit.
  if (e.v && e.v !== item.v) return { item: m.item, conflict: m.conflict.length ? m.conflict : ['text'] };
  return { item: { ...m.item, st: 4 }, conflict: e.v ? [] : m.conflict };
}

/** A topic or a test with the decisions laid over; the same object when there are none. */
export function applyEdits(file, edits) {
  const mine = new Map(edits.filter((e) => e.g === file?.id).map((e) => [e.i, e]));
  if (!mine.size) return file;
  const groups = (list) => list.map((g) => ({ ...g, items: g.items.flatMap((it) => { const e = mine.get(it.id); return e ? [decide(it, e).item].filter(Boolean) : [it]; }) })).filter((g) => g.items.length);
  return file.sections ? { ...file, sections: groups(file.sections) } : { ...file, sets: groups(file.sets ?? []) };
}

const saved = (exam) => { try { const v = JSON.parse(localStorage.getItem(STORE + exam) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const RECHECK = 60_000; // a site without a server is not asked on every page
const asked = new Map(), kept = new Map();
let down = false, checked = 0;
/** The same array while the decisions are the same: examFile compares by it. */
const keep = (exam, items) => { const old = kept.get(exam); if (old && same(old, items)) return old; kept.set(exam, items); return items; };
/** The list from the server, or null when it has not answered. */
async function load(exam) {
  try {
    const force = down && Date.now() - checked > RECHECK;
    if (force || !down) checked = Date.now();
    down = !(await detectServer({ force }));
    if (down) return null;
    const { items } = await request('GET', `/api/exams/${exam}/edits`);
    if (!Array.isArray(items)) return null;
    try { localStorage.setItem(STORE + exam, JSON.stringify(items)); } catch { /* a full storage keeps the old copy */ }
    return keep(exam, items);
  } catch { return null; }
}
/**
 * Not longer than two seconds: a slow server must not keep the tasks closed. Only its answer is remembered: it replaces
 * the saved copy however late it comes, and after a failure the next opening asks again.
 */
export function editsOf(exam) {
  if (asked.has(exam)) return asked.get(exam);
  const old = () => keep(exam, saved(exam)), answer = load(exam);
  const first = Promise.race([answer.then((items) => items ?? old()), new Promise((r) => setTimeout(() => r(old()), 2000))]);
  asked.set(exam, first);
  answer.then((items) => { if (asked.get(exam) !== first) return; if (items) asked.set(exam, Promise.resolve(items)); else asked.delete(exam); });
  return first;
}
export const forgetEdits = () => asked.clear();
if (typeof window !== 'undefined') window.addEventListener('online', () => { checked = 0; forgetEdits(); });

const done = new Map();
export async function examFile(path) {
  const exam = /^exams\/([a-z0-9]+)-/.exec(path)?.[1], file = await fetchData(path);
  if (!exam || !file) return file;
  const edits = await editsOf(exam), old = done.get(path);
  if (old?.edits === edits && old.file === file) return old.value;
  const value = applyEdits(file, edits);
  done.set(path, { edits, file, value });
  return value;
}
