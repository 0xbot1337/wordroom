// Exam progress inside the synced kv `theory` (theory.exams). Pure: lib/store.js uses the merge.
//
// theory.exams = { <exam>: {
//   sets:  { <topic>: { <set>: [best %, last ok, last total, at] } },
//   wrong: { <topic>: { <item>: at | -at | -at.5 } },       at: still a mistake, -at: corrected since, -at.5: right
//                                                           again days later; a question of a full test: test:<test>:<item>
//   tests: { <test>: { best: [points, max, scaled|null, at], log: [[at, points, max, scaled|null, minutes]] } },
// } }
// Times are minutes since 2026. The whole `theory` value must fit into 256 KB (lib/sync.js) together with
// grammar, speaking and «Мой маршрут», so records are short arrays and only the newest ones keep a place
// (LIMITS: about 60 KB at worst; `sets` is more than all exams have). Keeping «the newest N» also makes the merge give the same answer in
// any order, so two devices always end up with equal values and stop sending them to each other.

export const LIMITS = { sets: 1000, wrong: 300, fixed: 120, closed: 60, tests: 90, log: 8, logAll: 60 };

const EPOCH = Date.UTC(2026, 0, 1);
const stamp = (ms) => Math.max(1, Math.floor((ms - EPOCH) / 60_000));
const toMs = (at) => EPOCH + at * 60_000;

const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const obj = (v) => (isObj(v) ? v : {});
const rows = (v) => Object.entries(obj(v)).filter(([k]) => k !== '__proto__');
const num = (v) => typeof v === 'number' && Number.isFinite(v);
const score = (v) => v === null || num(v);

const isSet = (v) => Array.isArray(v) && v.length === 4 && v.every(num);
const isBest = (v) => Array.isArray(v) && v.length === 4 && num(v[0]) && num(v[1]) && score(v[2]) && num(v[3]);
const isLog = (v) => Array.isArray(v) && v.length === 5 && num(v[0]) && num(v[1]) && num(v[2]) && score(v[3]) && num(v[4]);
const isMark = (v) => num(v) && v !== 0;

const ratio = (ok, total) => (total > 0 ? ok / total : 0);
export const percent = (ok, total) => Math.round(ratio(ok, total) * 100);

/** Order-independent choice: the higher key wins, compared position by position. */
function pick(a, b, key) {
  const ka = key(a);
  const kb = key(b);
  for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i] > kb[i] ? a : b;
  return a;
}

const mergeSet = (a, b) => [Math.max(a[0], b[0]), ...pick(a, b, (v) => [v[3], v[1], v[2]]).slice(1)];
const mergeBest = (a, b) => pick(a, b, (v) => [ratio(v[0], v[1]), v[1], v[2] ?? -1, v[3]]);
// The later event wins; in the same minute a correction beats the mistake.
const mergeMark = (a, b) => pick(a, b, (v) => [Math.abs(v), v < 0 ? 1 : 0]);

/** Records of one part from both sides, joined by exam + group + id. Broken values are left out. */
function join(sides, part, valid, merge) {
  const map = new Map();
  for (const side of sides) {
    for (const [exam, e] of rows(side)) {
      for (const [group, list] of rows(e?.[part])) {
        for (const [id, v] of rows(list)) {
          if (!valid(v)) continue;
          const key = JSON.stringify([exam, group, id]);
          const cur = map.get(key);
          map.set(key, { key, exam, group, id, v: cur ? merge(cur.v, v) : v });
        }
      }
    }
  }
  return [...map.values()];
}

const newest = (list, at, limit = Infinity) => list
  .sort((a, b) => at(b) - at(a) || (a.key < b.key ? -1 : 1))
  .slice(0, limit);

function put(out, part, { exam, group, id, v }) {
  const p = out[exam][part] ??= {};
  (p[group] ??= {})[id] = v;
}

/**
 * Joins the exam progress of two devices: best results stay, later results replace earlier ones, test
 * histories are put together. Fields this version does not know come from `remote`.
 */
export function mergeExams(local, remote) {
  const sides = [local, remote];
  const out = {};
  for (const side of sides) {
    for (const [exam, e] of rows(side)) {
      const { sets, wrong, tests, ...rest } = obj(e); // eslint-disable-line no-unused-vars
      out[exam] = { ...out[exam], ...rest };
    }
  }
  for (const r of newest(join(sides, 'sets', isSet, mergeSet), (x) => x.v[3], LIMITS.sets)) put(out, 'sets', r);

  const marks = join(sides, 'wrong', isMark, mergeMark);
  const when = (x) => Math.abs(x.v);
  for (const r of newest(marks.filter((x) => x.v > 0), when, LIMITS.wrong)) put(out, 'wrong', r);
  // Mistakes that wait for a second check and those closed for good are counted apart: the closed ones are newer.
  const waits = (x) => Number.isInteger(x.v);
  for (const r of newest(marks.filter((x) => x.v < 0 && waits(x)), when, LIMITS.fixed)) put(out, 'wrong', r);
  for (const r of newest(marks.filter((x) => x.v < 0 && !waits(x)), when, LIMITS.closed)) put(out, 'wrong', r);

  const best = join(sides, 'tests', isBest, mergeBest).filter((r) => r.id === 'best');
  for (const r of newest(best, (x) => x.v[3], LIMITS.tests)) put(out, 'tests', r);

  const logs = new Map();
  for (const side of sides) {
    for (const [exam, e] of rows(side)) {
      for (const [group, t] of rows(e?.tests)) {
        for (const v of Array.isArray(t?.log) ? t.log.filter(isLog) : []) {
          const key = JSON.stringify([exam, group, v]);
          logs.set(key, { key, exam, group, v });
        }
      }
    }
  }
  const count = new Map();
  const kept = newest([...logs.values()], (x) => x.v[0]).filter((r) => {
    const key = JSON.stringify([r.exam, r.group]);
    count.set(key, (count.get(key) ?? 0) + 1);
    return count.get(key) <= LIMITS.log;
  }).slice(0, LIMITS.logAll);
  for (const { exam, group, v } of kept) {
    const t = (out[exam].tests ??= {})[group] ??= {};
    (t.log ??= []).push(v);
  }
  return out;
}

/** Deep equality that ignores the order of keys (PostgreSQL jsonb reorders them). */
export function sameExams(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => sameExams(v, b[i]));
  }
  if (!isObj(a) || !isObj(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => Object.hasOwn(b, k) && sameExams(a[k], b[k]));
}

// ---------------------------------------------------------------- reading
/** Progress of one exam with defaults filled in (old profiles have no theory.exams). */
function examOf(theory, exam) {
  const e = obj(obj(theory?.exams)[exam]);
  return { sets: obj(e.sets), wrong: obj(e.wrong), tests: obj(e.tests) };
}

/** { best: %, ok, total (last result) } of a set, or null when it was never finished. */
export function setResult(theory, exam, topic, set) {
  const v = obj(examOf(theory, exam).sets[topic])[set];
  return isSet(v) ? { best: v[0], ok: v[1], total: v[2] } : null;
}

/** Item ids answered wrongly and not corrected yet, the latest first. */
export function mistakes(theory, exam, topic) {
  return rows(examOf(theory, exam).wrong[topic])
    .filter(([, at]) => num(at) && at > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => id);
}

/** A corrected mistake is asked once more after this many days: right at once does not mean remembered. */
export const AGAIN_DAYS = 7;

/** Item ids corrected at least AGAIN_DAYS ago and not checked again yet, the oldest first. */
export function rechecks(theory, exam, topic, now = Date.now()) {
  const limit = stamp(now) - AGAIN_DAYS * 1440;
  return rows(examOf(theory, exam).wrong[topic])
    .filter(([, at]) => Number.isInteger(at) && at < 0 && -at <= limit)
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => id);
}

/** Id of a question of a full test in the list of mistakes, and the test an id belongs to. */
export const testItem = (test, item) => `test:${test}:${item}`;
export const testOf = (id) => /^test:([^:]+):/.exec(id)?.[1] ?? null;

/**
 * What to do next for an exam: { kind, topic?, n?, … }. Mistakes first, then corrected ones to check again, topics
 * never opened (the exam's order), weak ones, a full test once a week, then the topic with the fewest sets done.
 */
export function examStep(theory, exam, now = Date.now()) {
  const list = exam.topics.map((topic) => ({ topic, ...topicSummary(theory, exam.id, topic), again: rechecks(theory, exam.id, topic.id, now).length }))
    .filter((t) => t.sets);
  const most = (key) => list.reduce((a, b) => (b[key] > (a?.[key] ?? 0) ? b : a), null);
  const wrong = most('mistakes');
  if (wrong?.mistakes >= 5) return { kind: 'mistakes', topic: wrong.topic, n: wrong.mistakes };
  const again = most('again');
  if (again?.again >= 3) return { kind: 'again', topic: again.topic, n: again.again };
  const fresh = list.find((t) => !t.done);
  if (fresh) return { kind: 'topic', topic: fresh.topic };
  const weak = list.filter((t) => t.average < 70 && t.done < t.sets).sort((a, b) => a.average - b.average)[0];
  if (weak) return { kind: 'weak', topic: weak.topic, average: weak.average };
  if (wrong) return { kind: 'mistakes', topic: wrong.topic, n: wrong.mistakes };
  const last = Math.max(0, ...rows(examOf(theory, exam.id).tests).flatMap(([id]) => testResult(theory, exam.id, id).log.map((l) => l.at)));
  if ((exam.tests?.length || exam.variant) && now - last > 7 * 86_400_000) return { kind: 'test' };
  const open = list.filter((t) => t.done < t.sets).sort((a, b) => a.done / a.sets - b.done / b.sets)[0];
  return open ? { kind: 'practice', topic: open.topic, done: open.done, sets: open.sets } : { kind: 'test' };
}

/** Days to the exam, sets left and how many a week that makes. `date`, `today`: YYYY-MM-DD. */
export function pace(theory, exam, date, today) {
  const { sets, done } = examSummary(theory, exam);
  const left = sets - done;
  if (!date) return { days: null, left, perWeek: null };
  const days = Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
  // The last week is for full tests and rest.
  return { days, left, perWeek: days > 0 ? Math.max(1, Math.ceil(left / Math.max(1, (days - 7) / 7))) : null };
}

/** { best: {points,max,scaled,at}|null, log: [{at,points,max,scaled,minutes}] } of a full test; `at` in ms. */
export function testResult(theory, exam, test) {
  const t = obj(examOf(theory, exam).tests[test]);
  return {
    best: isBest(t.best) ? { points: t.best[0], max: t.best[1], scaled: t.best[2], at: toMs(t.best[3]) } : null,
    log: (Array.isArray(t.log) ? t.log : []).filter(isLog)
      .map(([at, points, max, scaled, minutes]) => ({ at: toMs(at), points, max, scaled, minutes })),
  };
}

/** Summary of a topic row of the index: { done, sets, average (of the best results, %) | null, mistakes }. */
export function topicSummary(theory, exam, topic) {
  const results = (topic.sets ?? []).map((s) => setResult(theory, exam, topic.id, s.id)).filter(Boolean);
  return {
    done: results.length,
    sets: topic.sets?.length ?? 0,
    average: results.length ? Math.round(results.reduce((n, r) => n + r.best, 0) / results.length) : null,
    mistakes: mistakes(theory, exam, topic.id).length,
  };
}

/** Summary of an exam row of the index: { sets, done, started, topics, best } (best: { …result, test }). */
export function examSummary(theory, exam) {
  const list = (exam.topics ?? []).map((t) => topicSummary(theory, exam.id, t));
  let best = null;
  for (const test of exam.tests ?? []) {
    const r = testResult(theory, exam.id, test.id).best;
    if (r && (!best || ratio(r.points, r.max) > ratio(best.points, best.max))) best = { ...r, test };
  }
  return {
    sets: list.reduce((n, s) => n + s.sets, 0),
    done: list.reduce((n, s) => n + s.done, 0),
    started: list.filter((s) => s.done || s.mistakes).length,
    topics: list.length,
    best,
  };
}

// ---------------------------------------------------------------- writing: patches for updateTheory()
const patch = (theory, change) => ({ exams: mergeExams(theory?.exams, change) });

/** Result of a finished set. */
export function saveSet(theory, exam, topic, set, ok, total, now = Date.now()) {
  const old = obj(examOf(theory, exam).sets[topic])[set];
  const at = Math.max(stamp(now), isSet(old) ? old[3] + 1 : 1);
  return patch(theory, { [exam]: { sets: { [topic]: { [set]: [percent(ok, total), ok, total, at] } } } });
}

/**
 * One practice answer: a mistake enters the list, a right answer takes it out; right again AGAIN_DAYS later closes it
 * for good. Null when nothing changes, also for an answer older than the saved mark (an expired test submitted days
 * later). A mark from the future comes from a fast clock and must not block anything.
 */
export function saveAnswer(theory, exam, topic, item, right, now = Date.now()) {
  const saved = obj(examOf(theory, exam).wrong[topic])[item];
  const old = num(saved) ? saved : 0;
  // Several answers in one minute move the mark ahead of the clock: for an answer given now the two conditions never hold together.
  if (stamp(now) + 1 < Math.floor(Math.abs(old)) && Math.abs(old) <= stamp(Date.now()) + 1) return null;
  const again = right && old < 0 && Number.isInteger(old) && stamp(now) + old >= AGAIN_DAYS * 1440;
  if (right && old <= 0 && !again) return null;
  const at = Math.max(stamp(now), Math.floor(Math.abs(old)) + 1);
  if (again) return patch(theory, { [exam]: { wrong: { [topic]: { [item]: -(at + 0.5) } } } });
  return patch(theory, { [exam]: { wrong: { [topic]: { [item]: right ? -at : at } } } });
}

/** Result of a submitted test. */
export function saveTest(theory, exam, test, { points, max, scaled = null, minutes = 0 }, now = Date.now()) {
  const at = stamp(now);
  return patch(theory, { [exam]: { tests: { [test]: { best: [points, max, scaled, at], log: [[at, points, max, scaled, minutes]] } } } });
}
