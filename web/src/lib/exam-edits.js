// The editor's decisions over the published exam files (server/src/routes/exam-bank.js). They are asked for once a session
// and kept on the device, so without a connection the last known ones work. A release may bring its own change of the
// same task: then the two are compared field by field, and a change that no longer fits is not applied by halves.
import { detectServer, request } from './api.js';
import { fetchData } from './data.js';

const STORE = 'wr_exam_edits:';
const SOLID = ['q', 'options', 'answer', 'answers', 'parts', 'fix', 'whyNot'];
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** { item, conflict }: conflict is a list of fields changed by both. Fields of the question itself go together or not at all. */
export function mergeEdit(item, e) {
  if (!e.p) return { item, conflict: [] };
  const conflict = Object.keys(e.p).filter((k) => !same(item[k], e.b?.[k]) && !same(item[k], e.p[k]));
  const broken = conflict.some((k) => SOLID.includes(k));
  const fields = Object.entries(e.p).filter(([k]) => !conflict.includes(k) && !(broken && SOLID.includes(k)));
  return { item: fields.length ? { ...item, ...Object.fromEntries(fields), st: 4 } : item, conflict };
}

/** A topic or a test with the decisions laid over; the same object when there are none. */
export function applyEdits(file, edits) {
  const mine = new Map(edits.filter((e) => e.g === file?.id).map((e) => [e.i, e]));
  if (!mine.size) return file;
  const groups = (list) => list.map((g) => ({ ...g, items: g.items.flatMap((it) => { const e = mine.get(it.id); return !e ? [it] : e.a === 'exclude' ? [] : e.a === 'approve' ? [{ ...it, st: 4 }] : [mergeEdit(it, e).item]; }) })).filter((g) => g.items.length);
  return file.sections ? { ...file, sections: groups(file.sections) } : { ...file, sets: groups(file.sets ?? []) };
}

const saved = (exam) => { try { const v = JSON.parse(localStorage.getItem(STORE + exam) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const asked = new Map();
async function load(exam) {
  try {
    if (!(await detectServer())) return saved(exam);
    const { items } = await request('GET', `/api/exams/${exam}/edits`);
    if (!Array.isArray(items)) return saved(exam);
    try { localStorage.setItem(STORE + exam, JSON.stringify(items)); } catch { /* a full storage keeps the old copy */ }
    return items;
  } catch { return saved(exam); }
}
/** Not longer than two seconds: a slow server must not keep the tasks closed. */
export function editsOf(exam) {
  if (!asked.has(exam)) asked.set(exam, Promise.race([load(exam), new Promise((r) => setTimeout(() => r(saved(exam)), 2000))]));
  return asked.get(exam);
}
export const forgetEdits = () => asked.clear();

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
