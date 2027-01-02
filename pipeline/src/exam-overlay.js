// Editorial layer over the exam content. Authors' files (content/exams/<exam>/topics|bank|tests) are never rewritten by a
// check: every decision lives in content/exams/<exam>/review/<package>.json and is applied when the exams are published,
// so a regenerated bank keeps the corrections.
//
// A package: { id, by, at, groups: { "<topic | test:<id>>": { "<item>": entry } } }, entry:
//   v     fingerprint of the item the decision was made about; another text means the decision is out of date
//   st    'model' (checked by a language model) | 'queue' (an editor must look, hidden from learners) | 'editor' (approved by a person) | 'out' (excluded)
//   set   { field: [from, to] } corrections; applied only while the field still holds `from`, those of the question (FIELDS)
//         all together and only to the text the decision was made about
//   whyNot, sk    explanations of the wrong options (null for the right one), skills
//   flags, note   what was found and why it was decided so
//   was   earlier decisions, the oldest first
// Passages: entries with the key «#<set or section index>/<passage>» and { set: { text: [from, to] } }.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export const FIELDS = ['type', 'q', 'options', 'answer', 'answers', 'parts', 'fix', 'base'];
/** Statuses in the published files (`st`): 0 not checked, 1 by a program, 2 by a language model, 4 approved by an editor. */
export const STATUS = { none: 0, auto: 1, model: 2, queue: 3, editor: 4, out: 5 };

export function hash(text) {
  let a = 0x811c9dc5, b = 0x1b873593;
  for (const c of text) { const n = c.codePointAt(0); a = Math.imul(a ^ n, 16777619) >>> 0; b = Math.imul(b ^ n, 2246822519) >>> 0; }
  return (a.toString(36) + b.toString(36)).slice(0, 9);
}
/** Changes with the text or the key of the task, not with its explanation. */
export const fingerprint = (item, passage = null) => hash(JSON.stringify([...FIELDS.map((f) => item[f] ?? null), passage?.text ?? null]));
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const read = (f) => JSON.parse(readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));

/** All packages of an exam joined: Map «group» -> Map «item» -> entry. Of two decisions about one item the later package wins, a person's always. */
export function loadReview(examDir) {
  const dir = join(examDir, 'review'), out = new Map();
  if (!existsSync(dir)) return out;
  const packs = readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => read(join(dir, f))).sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : 1));
  for (const p of packs) {
    for (const [group, items] of Object.entries(p.groups ?? {})) {
      if (!out.has(group)) out.set(group, new Map());
      const map = out.get(group);
      for (const [id, e] of Object.entries(items)) {
        const old = map.get(id);
        if (old?.st === 'editor' && e.st !== 'editor' && old.v === e.v) continue;
        // A later package may bring only explanations or skills: what it does not mention stays.
        map.set(id, old && old.v === e.v ? { ...old, ...e, set: { ...old.set, ...e.set } } : e);
      }
    }
  }
  return out;
}

/** One item with its decision: { item | null, st, stale: [corrected fields that no longer fit] }. */
export function applyEntry(item, entry, passage = null) {
  if (!entry) return { item, st: STATUS.auto, stale: [] };
  const current = entry.v === fingerprint(item, passage);
  if (current && (entry.st === 'out' || entry.st === 'queue')) return { item: null, st: STATUS[entry.st], stale: [] };
  const next = { ...item }, set = Object.entries(entry.set ?? {}), fits = ([f, [from, to]]) => same(item[f], from) || same(item[f], to);
  // A corrected key must not land on options the author has changed since.
  const question = set.filter(([f]) => FIELDS.includes(f)), whole = question.every(([f, [, to]]) => same(item[f], to)) || (current && question.every(fits));
  const stale = set.filter((c) => (FIELDS.includes(c[0]) ? !whole : !fits(c))).map(([f]) => f);
  for (const [f, [, to]] of set) if (!stale.includes(f)) { if (to == null) delete next[f]; else next[f] = to; }
  if (current && entry.whyNot?.length === next.options?.length) next.whyNot = entry.whyNot;
  return { item: next, st: current && !stale.length ? STATUS[entry.st] ?? STATUS.auto : STATUS.auto, stale };
}

/** Topic or test file with the decisions applied and every item marked: sk (skills), st (status), v (version). `skills(topic, item, own)`. */
export function overlay(json, review, skills, log = () => {}) {
  const isTest = Boolean(json.sections), name = isTest ? `test:${json.id}` : json.id;
  const map = review.get(name) ?? new Map(), hidden = [];
  const groups = (json.sections ?? json.sets).map((g, gi) => {
    const key = isTest ? gi : g.id;
    const passages = g.passages && Object.fromEntries(Object.entries(g.passages).map(([id, p]) => {
      const e = map.get(`#${key}/${id}`)?.set?.text;
      return [id, e && p.text === e[0] ? { ...p, text: e[1] } : p];
    }));
    const items = [];
    for (const raw of g.items) {
      const entry = map.get(raw.id), passage = raw.passage != null ? g.passages?.[raw.passage] : null;
      const r = applyEntry(raw, entry, passage);
      if (r.stale.length) log(`  exams: ${name}/${raw.id}: the correction of ${r.stale.join(', ')} no longer fits the text and was left out`);
      // A full variant keeps its forty tasks: a disputed one there is corrected, never dropped.
      if (!r.item && !isTest) { hidden.push({ group: name, id: raw.id, st: r.st, entry, item: raw, passage }); continue; }
      if (!r.item) { log(`  exams: ${name}/${raw.id} is marked «${entry.st}» but belongs to a full variant`); hidden.push({ group: name, id: raw.id, st: r.st, entry, item: raw, passage }); }
      const item = r.item ?? raw;
      items.push({ ...item, sk: skills(isTest ? g.topic : json.id, item, entry?.sk), st: r.st, v: fingerprint(item, passage && passages[item.passage]) });
    }
    return { ...g, ...(passages ? { passages } : {}), items };
  }).filter((g) => g.items.length);
  return { json: { ...json, [isTest ? 'sections' : 'sets']: groups }, hidden };
}
