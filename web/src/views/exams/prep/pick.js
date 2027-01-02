// Which tasks to give: weak skills, rules to repeat, diagnostics, a check of one topic. Pure.
// Full variants are the control bank: their tasks never come here, whatever the training asks for.
import { allQuestions, seeded } from '../model.js';
import { inSkill } from './skills.js';

const TEXT = new Set(['a1-a4', 'b4-b8', 'b19-b22', 'a15-a18']);
/** All training tasks of the loaded topics: [{ …question, topic, key }]. */
export const poolOf = (files) => files.flatMap((f) => allQuestions(f.sets).filter((q) => ['choice', 'write', 'error'].includes(q.item.type)).map((q) => ({ ...q, passageKey: q.passageKey && `${f.id}:${q.passageKey}`, topic: f.id, twin: q.item.tw ?? null, key: `${f.id}|${q.id}` })));

const mixed = (list, rng) => list.map((x) => ({ x, r: rng() })).sort((a, b) => a.r - b.r).map((o) => o.x);
const LEVELS = { easy: 1, medium: 2, hard: 3, top: 4 };

/** Times each task was answered. */
export function seenOf(answers) { const m = new Map(); for (const e of answers) m.set(`${e.topic}|${e.id}`, { n: (m.get(`${e.topic}|${e.id}`)?.n ?? 0) + 1, at: e.at }); return m; }

/** The same for a pool: a task whose twin (almost the same sentence, `tw` of the published file) was answered is not new either. */
function seenIn(pool, answers) {
  const seen = seenOf(answers), at = new Map();
  for (const q of pool) if (q.twin && seen.has(q.key)) at.set(q.twin, Math.max(at.get(q.twin) ?? 0, seen.get(q.key).at));
  for (const q of pool) if (q.twin && at.has(q.twin) && !seen.has(q.key)) seen.set(q.key, { n: 0, at: at.get(q.twin) });
  return seen;
}

/** New tasks first, then those not met for the longest time; equal ones in a random order. */
function order(list, seen, rng, level = null) {
  const far = (q) => (level ? Math.abs((LEVELS[q.item.level] ?? 2) - level) : 0);
  return mixed(list, rng).sort((a, b) => (seen.get(a.key)?.at ?? 0) - (seen.get(b.key)?.at ?? 0) || far(a) - far(b));
}

/** One text gives at most two tasks, and no two tasks in a round have the same answer and the same rule. */
function spread(list, n) {
  const out = [], texts = new Map(), said = new Set(), twins = new Set();
  const take = (strict) => {
    for (const q of list) {
      if (out.length >= n) return;
      if (out.includes(q) || (q.twin && twins.has(q.twin))) continue;
      const text = q.passageKey, say = `${q.item.sk?.[0]}|${(q.item.answers?.[0] ?? q.item.fix ?? q.item.options?.[q.item.answer] ?? '').toLowerCase()}`;
      if (strict && ((text && (texts.get(text) ?? 0) >= 2) || said.has(say))) continue;
      out.push(q); said.add(say); if (q.twin) twins.add(q.twin); if (text) texts.set(text, (texts.get(text) ?? 0) + 1);
    }
  };
  take(true); take(false);
  return out;
}

/** Training of chosen skills: an equal share for each. level: 1–3 or null for any. */
export function pickSkills(pool, skills, { n = 20, answers = [], level = null, rng = Math.random, topics = null } = {}) {
  const seen = seenIn(pool, answers), base = pool.filter((q) => (!topics || topics.includes(q.topic)) && (!level || (LEVELS[q.item.level] ?? 2) === level || (level === 3 && q.item.level === 'top')));
  const lists = skills.map((id) => spread(order(base.filter((q) => inSkill(q.item.sk?.[0] ?? '', id)), seen, rng), n)), out = [];
  for (let i = 0; out.length < n && lists.some((l) => l.length > i); i++) for (const l of lists) if (l[i] && !out.includes(l[i]) && !(l[i].twin && out.some((q) => q.twin === l[i].twin)) && out.length < n) out.push(l[i]);
  return out;
}

/** The most tasks one rule gets in a round. */
export const PER_RULE = 4;
/** Tasks for the rules whose time has come: each in the form its step asks for (errors.js STEPS). */
export function pickDue(pool, rules, { n = 15, answers = [], rng = Math.random } = {}) {
  const seen = seenIn(pool, answers), per = Math.max(1, Math.min(PER_RULE, Math.ceil(n / Math.max(1, rules.length)))), out = [];
  for (const rule of rules) {
    if (out.length >= n) break;
    const all = pool.filter((q) => q.item.sk?.[0] === rule.skill);
    const own = all.filter((q) => rule.tasks.has(q.key)), known = new Set(own.map((q) => q.twin).filter(Boolean));
    // A twin of the failed task is the same sentence in another frame: it proves nothing new.
    const fresh = all.filter((q) => !rule.tasks.has(q.key) && !known.has(q.twin)), same = fresh.filter((q) => rule.topics.has(q.topic));
    const other = fresh.filter((q) => !rule.topics.has(q.topic)), text = fresh.filter((q) => TEXT.has(q.topic));
    const want = { 1: [own, same, other], 2: [same, other], 3: [other, same], 4: [text, other, same], 5: [text, other, same] }[rule.step];
    const list = [...new Set(want.flatMap((l) => order(l, seen, rng)))];
    // The first step shows the old task once, the rest are new sentences.
    const first = rule.step === 1 && own.length ? [order(own, seen, rng)[0]] : [];
    for (const q of [...first, ...spread(list.filter((x) => !first.includes(x) && !(rule.step === 1 && own.includes(x))), per - first.length)]) if (!out.includes(q) && !(q.twin && out.some((x) => x.twin === q.twin)) && out.length < n) out.push(q);
  }
  return out;
}

export const DIAGNOSTICS = {
  quick: { title: 'Быстрая', n: 22, minutes: 15, text: 'По два задания каждого вида. Покажет, с чего начать.' },
  full: { title: 'Расширенная', n: 44, minutes: 35, text: 'По четыре задания каждого вида разной трудности. Точнее по навыкам.' },
};
const perTopic = (exam, kind) => Math.round(DIAGNOSTICS[kind].n / exam.topics.length);
/** Tasks a diagnostic really has: the same number of every kind. */
export const diagnosticSize = (exam, kind) => perTopic(exam, kind) * exam.topics.length;
/** Every kind of task gets an equal share, from easy to hard, with as many different skills as possible. */
export function pickDiagnostic(pool, exam, kind, { answers = [], rng = Math.random } = {}) {
  const seen = seenIn(pool, answers), per = perTopic(exam, kind), out = [];
  for (const t of exam.topics) {
    const fresh = order(pool.filter((q) => q.topic === t.id && (q.item.st ?? 2) >= 1), seen, rng), used = new Set(), mine = [];
    const want = per > 2 ? [1, 2, 2, 3] : [2, 3];
    for (let i = 0; i < per; i++) {
      const fits = (strict) => fresh.find((q) => !mine.includes(q) && (!strict || (!used.has(q.item.sk?.[0]) && (LEVELS[q.item.level] ?? 2) === want[i % want.length])));
      const q = fits(true) ?? fits(false);
      if (q) { mine.push(q); used.add(q.item.sk?.[0]); }
    }
    out.push(...mine.sort((a, b) => (LEVELS[a.item.level] ?? 2) - (LEVELS[b.item.level] ?? 2)));
  }
  return out;
}
/** A short check of one kind of task or skill on tasks never met before. */
export const pickCheck = (pool, { skill = null, topic = null }, { n = 10, answers = [], rng = Math.random } = {}) => {
  const seen = seenIn(pool, answers), list = pool.filter((q) => (!skill || inSkill(q.item.sk?.[0] ?? '', skill)) && (!topic || q.topic === topic));
  const fresh = list.filter((q) => !seen.has(q.key));
  return spread(order(fresh.length >= n ? fresh : list, seen, rng), n);
};
export { seeded };
