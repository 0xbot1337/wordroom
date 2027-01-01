// Simulated learners against the models of the exam preparation: the models must be careful, not clever.
import { describe, expect, it } from 'vitest';
import { answerRow, answersOf, appendRows, eventsOf, isWhole, markRow, unfinishedRow, MAX_CHUNKS } from '../src/views/exams/prep/log.js';
import { habits, skillStates, weakSkillsOf } from '../src/views/exams/prep/mastery.js';
import { errorList, ruleCards, dueRules } from '../src/views/exams/prep/errors.js';
import { distance, forecastOf, pointsFor } from '../src/views/exams/prep/forecast.js';
import { buildPlan, defaultPlan, moveDay, planState, todayPlan } from '../src/views/exams/prep/plan.js';
import { seeded } from '../src/views/exams/model.js';
import { dayKey, addDays } from '../src/lib/date.js';

const DAY = 86_400_000, NOW = Date.UTC(2027, 2, 1, 12);
const ROWS = [['a1-a4', 4, 1, 4, 'g.tense'], ['a5', 1, 1, 4, 'g.article'], ['a6', 1, 1, 4, 'g.comp'], ['a7-a8', 2, 1, 5, 'g.nonfin'], ['a9-a12', 4, 1, 4, 'v.syn'], ['a13-a14', 2, 1, 4, 's.react'],
  ['a15-a18', 4, 1, 4, 'r.detail'], ['b1-b3', 3, 2, 0, 'v.govern'], ['b4-b8', 5, 2, 0, 'g.link'], ['b9-b18', 10, 2, 0, 'g.double'], ['b19-b22', 4, 2, 0, 'v.form.noun']];
const exam = {
  id: 'ct', variant: { minutes: 120, scale: [[0, 0], [30, 48], [40, 58], [50, 70], [60, 95], [62, 100]] },
  structure: ROWS.map(([topic, count, points]) => ({ topic, tasks: topic, what: topic, count, points })),
  topics: ROWS.map(([id, , , , sk]) => ({ id, sk: { [sk]: 50 } })), tests: [{ id: 'test-1' }],
};
/** knows(row) → probability that the learner knows the answer. */
function learner(seed, knows, { guesses = true, confidence = 0 } = {}) {
  const rng = seeded(seed), rows = []; let no = 0;
  const say = (row, at, mode, id = `q${no++}`) => {
    const [topic, , , options, sk] = row, known = rng() < knows(row), right = known || (guesses && options > 0 && rng() < 1 / options);
    rows.push(answerRow({ at, topic, id, right, skills: [sk], level: 'medium', seconds: 30, mode, options, confidence, chosen: right ? 0 : 1 }));
    return right;
  };
  return {
    rows, say,
    practice: (day, n) => { for (let i = 0; i < n; i++) say(ROWS[Math.floor(rng() * ROWS.length)], NOW - day * DAY + i * 60_000, 'p'); },
    variant(day, test = `test-${day}`) {
      let points = 0; const at = NOW - day * DAY;
      ROWS.forEach((row) => { for (let i = 0; i < row[1]; i++) if (say(row, at, 't', `test:${test}:${row[0]}-${i}`)) points += row[2]; });
      return { test, at, minutes: 100, points, max: 62, fresh: true };
    },
  };
}
const read = (rows) => { const store = new Map(appendRows(new Map(), 'ct', 'dev1', rows).set); return eventsOf(store, 'ct'); };

describe('log', () => {
  it('keeps answers in small pieces and gives them back once', () => {
    const l = learner('log', () => 0.5); l.practice(10, 950);
    const { set } = appendRows(new Map(), 'ct', 'dev1', l.rows);
    expect(set).toHaveLength(3);
    for (const [, v] of set) expect(JSON.stringify(v).length).toBeLessThan(60_000);
    const store = new Map(set); store.set('ct:log:dev2:1', set[0][1]); // the same rows from a moved guest profile
    expect(eventsOf(store, 'ct')).toHaveLength(950);
    expect(eventsOf(store, 'ielts')).toHaveLength(0);
  });
  it('drops the oldest pieces, ignores broken rows and another device never touches a foreign piece', () => {
    let store = new Map(Array.from({ length: MAX_CHUNKS }, (_, i) => [`ct:log:dev1:${i + 1}`, { rows: Array(400).fill(0) }]));
    const r = appendRows(store, 'ct', 'dev1', [answerRow({ topic: 'a5', id: 'x', right: true })]);
    expect(r.drop).toEqual(['ct:log:dev1:1']);
    store = new Map([['ct:log:dev1:1', { rows: [null, 5, ['m', 1, 'a', 'b', 'nope'], [1, 2]] }]]);
    expect(eventsOf(store, 'ct')).toEqual([]);
    expect(appendRows(store, 'ct', 'dev2', [markRow({ topic: 'a5', id: 'x', reason: 'rule' })]).set[0][0]).toBe('ct:log:dev2:1');
  });
});

describe('mastery', () => {
  const state = (l) => skillStates(answersOf(read(l.rows)), NOW);
  it('says nothing after one answer and does not fall to zero after one mistake', () => {
    const one = learner('one', () => 1); one.say(ROWS[1], NOW - DAY, 'p');
    expect(state(one).get('g.article').state).toBe('none');
    const good = learner('good', () => 1); for (let d = 9; d > 1; d--) for (let i = 0; i < 4; i++) good.say(ROWS[1], NOW - d * DAY + i * 1000, 'p');
    const before = state(good).get('g.article');
    good.rows.push(answerRow({ at: NOW - DAY, topic: 'a5', id: 'bad', right: false, skills: ['g.article'], options: 4, seconds: 20 }));
    const after = state(good).get('g.article');
    expect(before.state).toBe('strong');
    expect(after.mean).toBeGreaterThan(0.7);
  });
  it('a repeated familiar task is not mastery', () => {
    const l = learner('same', () => 1); for (let i = 0; i < 40; i++) l.say(ROWS[1], NOW - (40 - i) * 3_600_000, 'p', 'same');
    expect(state(l).get('g.article').state).toBe('none');
  });
  it('tells a strong learner from a weak one, and grammar from vocabulary', () => {
    const l = learner('mixed', ([, , , , sk]) => (sk.startsWith('g.') ? 0.95 : 0.25));
    for (let d = 12; d > 0; d--) l.practice(d, 30);
    const s = state(l);
    expect(s.get('g.double').state).toBe('strong');
    expect(s.get('v.form.noun').state).toBe('weak');
    expect(weakSkillsOf(s).slice(0, 3).every((x) => !x.id.startsWith('g.'))).toBe(true);
  });
  it('a guesser does not become strong in tasks with options', () => {
    let strong = 0;
    for (let k = 0; k < 20; k++) { const l = learner(`guess${k}`, () => 0); for (let d = 10; d > 0; d--) for (let i = 0; i < 4; i++) l.say(ROWS[1], NOW - d * DAY + i * 1000, 'p'); if (['strong', 'mid'].includes(state(l).get('g.article').state)) strong++; }
    expect(strong).toBeLessThanOrEqual(1);
  });
  it('after a long break the doubt grows', () => {
    const l = learner('gone', () => 1); for (let d = 130; d > 120; d--) for (let i = 0; i < 4; i++) l.say(ROWS[1], NOW - d * DAY + i * 1000, 'p');
    const old = skillStates(answersOf(read(l.rows)), NOW - 119 * DAY).get('g.article'), now = state(l).get('g.article');
    expect(now.hi - now.lo).toBeGreaterThan(old.hi - old.lo);
    expect(now.mean).toBeLessThan(old.mean);
  });
  it('sees wrong answers given with confidence', () => {
    const l = learner('sure', () => 0.3, { confidence: 5 }); l.practice(3, 60);
    const h = habits(answersOf(read(l.rows)));
    expect(h.confidence.n).toBe(60); expect(h.confidence.right).toBeLessThan(0.6);
  });
});

describe('mistakes and rules', () => {
  const a = (day, id, right, extra = {}) => answerRow({ at: NOW - day * DAY, topic: 'a5', id, right, skills: ['g.article'], options: 4, seconds: 20, ...extra });
  it('the same answer learnt by heart does not move the rule past the first step', () => {
    const c = ruleCards(read([a(30, 'x', false), a(29, 'x', true), a(25, 'x', true), a(20, 'x', true), a(10, 'x', true)]), { now: NOW }).get('g.article');
    expect(c.step).toBe(2); expect(c.done).toBe(false);
  });
  it('climbs through new sentences, other kinds of tasks, texts and a variant; a guess does not count', () => {
    const rows = [a(60, 'x', false), a(59, 'x', true), a(55, 'y', true), a(50, 'z', true, { topic: 'a7-a8' }), a(45, 'w', true, { topic: 'b4-b8' })];
    expect(ruleCards(read(rows), { now: NOW }).get('g.article').step).toBe(5);
    expect(ruleCards(read([a(60, 'x', false), a(59, 'y', true, { guess: true })]), { now: NOW }).get('g.article').step).toBe(1);
    expect(ruleCards(read([...rows, a(40, 'test:t:1', true, { topic: 'a5', mode: 't' })]), { now: NOW }).get('g.article').done).toBe(true);
    expect(ruleCards(read([...rows, a(40, 'q', false)]), { now: NOW }).get('g.article')).toMatchObject({ step: 4, lapses: 1 });
  });
  it('a mistake is due soon, «исправлено» needs another day, own marks are kept', () => {
    const ev = read([a(3, 'x', false), markRow({ at: NOW - 3 * DAY + 5000, topic: 'a5', id: 'x', reason: 'rule' }), a(2.999, 'x', true)]);
    expect(errorList(ev, NOW)[0]).toMatchObject({ state: 'again', wrong: 1, reason: 'rule' });
    expect(dueRules(ruleCards(ev, { now: NOW }), NOW)).toHaveLength(1);
    expect(errorList(read([a(3, 'x', false), a(1, 'x', true)]), NOW)[0].state).toBe('fixed');
  });
});

describe('forecast', () => {
  const run = (l, tries = []) => forecastOf(exam, answersOf(read(l.rows)), tries, NOW);
  it('gives nothing to a new learner', () => {
    const l = learner('new', () => 0.5); l.practice(1, 10);
    expect(run(l).ready).toBe(false); expect(run(l).need).toBe(20);
  });
  it('covers the real result of most learners of every strength', () => {
    let inside = 0, n = 0;
    for (const skill of [0.2, 0.5, 0.75, 0.95]) {
      for (let k = 0; k < 40; k++) {
        const l = learner(`f${skill}${k}`, () => skill), tries = [20, 14, 7].map((d) => l.variant(d)), f = run(l, tries);
        const real = learner(`real${skill}${k}`, () => skill).variant(0).points;
        n++; if (real >= f.lo && real <= f.hi) inside++;
      }
    }
    expect(inside / n).toBeGreaterThan(0.75); // the range promises about 80 %
  });
  it('a familiar variant solved again changes nothing', () => {
    const l = learner('again', () => 0.4), tries = [l.variant(20), l.variant(10)], before = run(l, tries);
    for (let d = 9; d > 0; d--) l.rows.push(...l.rows.slice(0, 40).map((r) => { const x = [...r]; x[0] = Math.round((NOW - d * DAY - Date.UTC(2026, 0, 1)) / 1000); x[3] = 1; return x; }));
    expect(run(l, tries).points).toBeCloseTo(before.points, 5);
  });
  it('more variants narrow the range and raise the reliability, a guesser stays low', () => {
    const few = learner('few', () => 0.7), many = learner('few', () => 0.7);
    const f1 = run(few, [few.variant(5)]), f2 = run(many, [35, 28, 20, 12, 5].map((d) => many.variant(d)));
    expect([f1.reliability, f2.reliability]).toEqual(['low', 'good']);
    expect(f2.hi - f2.lo).toBeLessThanOrEqual(f1.hi - f1.lo);
    const g = learner('random', () => 0); expect(run(g, [g.variant(9), g.variant(4)]).points).toBeLessThan(12);
  });
  it('counts the way to the goal', () => {
    expect(pointsFor(exam.variant.scale, 70)).toBe(50);
    const l = learner('goal', () => 0.5), f = run(l, [l.variant(9), l.variant(4)]);
    expect(distance(exam, f, 95).gap).toBeGreaterThan(10); expect(distance(exam, f, null)).toBeNull();
  });
});

describe('a variant that was given up', () => {
  it('does not move the forecast and does not become new later', () => {
    const l = learner(5, () => 0.8); l.practice(20, 120); const good = l.variant(10);
    const before = forecastOf(exam, answersOf(read(l.rows)), [good], NOW);
    const at = NOW - DAY, empty = [];
    ROWS.forEach((row) => { for (let i = 0; i < row[1]; i++) empty.push(unfinishedRow(answerRow({ at, topic: row[0], id: `test:t9:${row[0]}-${i}`, right: false, blank: i > 0, skills: [row[4]], mode: 't', options: row[3], seconds: 1 }), true)); });
    const after = forecastOf(exam, answersOf(read([...l.rows, ...empty])), [good, { test: 't9', at, points: 1, max: 62, fresh: false }], NOW);
    expect([after.lo, after.hi]).toEqual([before.lo, before.hi]);
  });
  it('is told from a solved one by answers and time', () => {
    expect(isWhole(Array.from({ length: 40 }, () => [1, 40]))).toBe(true);
    expect(isWhole(Array.from({ length: 40 }, () => [1, 0]))).toBe(true); // time unknown
    expect(isWhole(Array.from({ length: 40 }, () => [1, 2]))).toBe(false);
    expect(isWhole(Array.from({ length: 40 }, (_, i) => [i < 20 ? 1 : -1, 40]))).toBe(false);
  });
});

describe('plan', () => {
  const today = dayKey(new Date(NOW)), plan = { ...defaultPlan(), mix: 100, week: [30, 30, 30, 30, 30, 90, 0] };
  const make = (events, o = {}) => buildPlan(exam, { ...plan, ...o.plan }, planState(exam, events, NOW), { date: o.date ?? addDays(today, 90), today, length: 28 });
  it('starts with diagnostics, keeps days off and the promised minutes', () => {
    const days = make([]);
    expect(days[0].blocks[0].kind).toBe('diag');
    for (const d of days) if (!d.test) expect(d.blocks.reduce((n, b) => n + b.minutes, 0)).toBeLessThanOrEqual(d.minutes + 5);
    expect(days.filter((d) => d.rest).length).toBe(4);
  });
  it('differs between learners and gives weak skills their time', () => {
    const l = learner('p1', ([, , , , s]) => (s.startsWith('g.') ? 0.95 : 0.2)), m = learner('p2', ([, , , , s]) => (s.startsWith('g.') ? 0.2 : 0.95));
    for (let d = 8; d > 0; d--) { l.practice(d, 30); m.practice(d, 30); }
    const first = (x) => make(read(x.rows)).flatMap((d) => d.blocks).filter((b) => b.kind === 'weak').flatMap((b) => b.skills).slice(0, 4);
    expect(first(l).some((s) => s.startsWith('v.') || s.startsWith('r.') || s.startsWith('s.'))).toBe(true);
    expect(first(m).every((s) => s.startsWith('g.'))).toBe(true);
  });
  it('after a month away the first days are short and nothing piles up', () => {
    const l = learner('gone', () => 0.6); for (let d = 60; d > 32; d--) l.practice(d, 20);
    const days = make(read(l.rows));
    expect(days[0].mode).toBe('back'); expect(days[0].minutes).toBeLessThanOrEqual(30);
    expect(Math.max(...days.filter((d) => !d.test).map((d) => d.minutes))).toBeLessThanOrEqual(90);
  });
  it('the last week has one variant at most, the eve is free, the plan ends with the exam', () => {
    const l = learner('end', () => 0.6); for (let d = 20; d > 0; d--) l.practice(d, 20);
    const days = make(read(l.rows), { date: addDays(today, 7) });
    expect(days).toHaveLength(7); expect(days.at(-1)).toMatchObject({ rest: true, eve: true });
    expect(days.filter((d) => d.test).length).toBeLessThanOrEqual(1);
  });
  it('moves a day and does not change today while the learner works', () => {
    const moved = moveDay(plan, today, addDays(today, 1));
    expect(moved.days[today]).toEqual({ off: true }); expect(moved.days[addDays(today, 1)].min).toBe(60);
    const l = learner('day', () => 0.6); for (let d = 5; d > 0; d--) l.practice(d, 30);
    const a = todayPlan(exam, plan, read(l.rows), { today, date: addDays(today, 60) });
    l.rows.push(...Array.from({ length: 12 }, (_, i) => answerRow({ at: new Date(`${today}T10:00`).getTime() + i * 1000, topic: 'a5', id: `n${i}`, right: false, skills: ['g.article'], mode: 'w' })));
    const b = todayPlan(exam, plan, read(l.rows), { today, date: addDays(today, 60) });
    expect(b.blocks.map((x) => x.id)).toEqual(a.blocks.map((x) => x.id));
    expect(b.blocks.find((x) => x.kind === 'weak')?.state).not.toBe('todo');
  });
});
