// The plan from day to day: it goes on where the learner stopped, and every block can be finished.
import { describe, expect, it } from 'vitest';
import { addDays, dayKey, daysBetween } from '../src/lib/date.js';
import { seeded } from '../src/views/exams/model.js';
import { dueAt, dueRules, errorList, ruleCards } from '../src/views/exams/prep/errors.js';
import { answerRow, appendRows, eventsOf } from '../src/views/exams/prep/log.js';
import { diagnosticSize, pickDue } from '../src/views/exams/prep/pick.js';
import { buildPlan, defaultPlan, lostVariants, minutesOn, moveDay, planState, resetDay, setDay, todayPlan } from '../src/views/exams/prep/plan.js';

const KINDS = [['a1-a4', 4, 1], ['a5', 1, 1], ['a6', 1, 1], ['a7-a8', 2, 1], ['a9-a12', 4, 1], ['a13-a14', 2, 1], ['a15-a18', 4, 1], ['b1-b3', 3, 2], ['b4-b8', 5, 2], ['b9-b18', 10, 2], ['b19-b22', 4, 2]];
const SKILLS = ['g.tense', 'g.article', 'g.comp', 'g.nonfin', 'v.syn', 's.react', 'r.detail', 'v.govern', 'g.link', 'g.pron', 'v.form.noun'];
const exam = {
  id: 'ct', structure: KINDS.map(([topic, count, points]) => ({ topic, tasks: topic, what: topic, count, points })),
  topics: KINDS.map(([id], i) => ({ id, sk: { [SKILLS[i]]: 50 } })), tests: [{ id: 'test-1' }],
};
const TODAY = '2027-01-11'; // Monday
const at = (date, time = '18:00') => new Date(`${date}T${time}`).getTime();
const answer = (ms, topic, id, right, extra = {}) => answerRow({ at: ms, topic, id, right, skills: [SKILLS[KINDS.findIndex(([k]) => k === topic)]], options: 4, seconds: 30, mode: 'x', ...extra });
const read = (rows) => eventsOf(new Map(appendRows(new Map(), 'ct', 'dev1', rows).set), 'ct');
const plan = { ...defaultPlan(), mix: 100 }, date = '2027-05-20';
const planOn = (rows, today, o = {}) => todayPlan(exam, o.plan ?? plan, read(rows), { today, date: o.date ?? date });
const calendar = (rows, today, time = '23:00', o = {}) => buildPlan(exam, o.plan ?? plan, planState(exam, read(rows), at(today, time)), { today, date: o.date ?? date, length: o.length ?? 7 });
/** `n` right answers a day: work that leaves no mistakes. */
const fine = (from, days, n = 12) => Array.from({ length: days }, (_, d) => Array.from({ length: n }, (_, i) => answer(at(addDays(from, d)) + i * 40_000, 'a5', `f${from}${d}-${i}`, true))).flat();
const shape = (day) => day.blocks.map((b) => [b.id, b.skills ?? null]);

describe('turns', () => {
  const week = () => {
    const rng = seeded('turns'), rows = [];
    for (let d = 7; d > 0; d--) for (let i = 0; i < 33; i++) rows.push(answer(at(addDays(TODAY, -d)) + i * 40_000, KINDS[i % 11][0], `w${d}-${i}`, rng() < 0.4, { mode: 'c' }));
    return rows;
  };
  /** Everything the plan of a day asks for, done. */
  const work = (rows, today) => {
    const rng = seeded(today); let no = 0;
    for (const b of planOn(rows, today).blocks) for (let i = 0; i < b.n; i++) {
      const topic = b.kind === 'topic' ? b.topic : b.kind === 'weak' ? KINDS[SKILLS.indexOf(b.skills[i % b.skills.length])][0] : null;
      if (topic) rows.push(answer(at(today) + no++ * 40_000, topic, `${today}-${no}`, rng() < 0.4, { mode: b.kind === 'weak' ? 'w' : 'x' }));
    }
  };
  it('days that were followed do not repeat the same kind of task and the same skills', () => {
    const rows = week(), topics = [], skills = new Set();
    for (let d = 0; d < 5; d++) { const today = addDays(TODAY, d), day = planOn(rows, today); topics.push(...day.blocks.filter((b) => b.kind === 'topic').map((b) => b.topic)); day.blocks.flatMap((b) => b.skills ?? []).forEach((s) => skills.add(s)); work(rows, today); }
    expect(new Set(topics).size).toBeGreaterThanOrEqual(3);
    expect(skills.size).toBeGreaterThanOrEqual(6);
  });
  it('tomorrow comes as the calendar showed it', () => {
    const rows = week();
    for (let d = 0; d < 4; d++) {
      const today = addDays(TODAY, d);
      work(rows, today);
      expect(shape(planOn(rows, addDays(today, 1)))).toEqual(shape(calendar(rows, today)[1]));
    }
  });
  it('a kind of task hardly begun stays the next one', () => {
    const rows = week(), topicOf = (day) => day.blocks.find((b) => b.kind === 'topic').topic, first = topicOf(planOn(rows, TODAY));
    rows.push(answer(at(TODAY), first, 'one', false));
    expect(topicOf(planOn(rows, addDays(TODAY, 1)))).toBe(first);
  });
});

describe('repetition of mistakes', () => {
  const pool = (topic, skill, n) => Array.from({ length: n }, (_, i) => ({ id: `${topic}-${i}`, topic, key: `${topic}|${topic}-${i}`, twin: null, item: { type: 'choice', options: [`${i}a`, `${i}b`], answer: 0, sk: [skill] } }));
  it('asks for as many tasks as a few rules can give', () => {
    for (const mix of [50, 100]) {
      const own = { ...defaultPlan(), mix }, rows = [...fine('2027-01-09', 2, 20), answer(at('2027-01-10', '12:00'), 'a5', 'a5-0', false)], now = at(TODAY);
      const block = planOn(rows, TODAY, { plan: own }).blocks.find((b) => b.kind === 'due');
      const round = pickDue(pool('a5', 'g.article', 30), dueRules(ruleCards(read(rows), { now }), now), { n: block.n });
      expect(round).toHaveLength(block.n);
      rows.push(...round.map((q, i) => answer(now + i * 40_000, 'a5', q.id, true, { mode: 'e' })));
      const day = planOn(rows, TODAY, { plan: own });
      expect(day.blocks.find((b) => b.kind === 'due').state).toBe('done');
      // The time it does not need goes to the other blocks.
      expect(day.blocks.reduce((n, b) => n + b.minutes, 0)).toBeGreaterThanOrEqual(day.minutes - 5);
    }
  });
  it('a rule missed in a kind of task without training tasks for it still gets some', () => {
    const now = at(TODAY), cards = ruleCards(read([answer(at('2027-01-09'), 'b9-b18', 'test:t:b9', false, { mode: 't', skills: ['g.there'] })]), { now });
    expect(pickDue(pool('a6', 'g.there', 10), dueRules(cards, now), { n: 4 })).toHaveLength(4);
  });
  it('is not planned when no rule is due, whatever mistakes stay open', () => {
    const rows = fine('2027-01-01', 1, 30);
    for (let i = 0; i < 4; i++) rows.push(answer(at('2027-01-02') + i * 40_000, 'a5', `bad${i}`, false));
    let today = '2027-01-02', no = 0;
    const cardOn = (day) => ruleCards(read(rows), { now: at(day) }).get('g.article');
    while (!cardOn(today).done && no < 30) { today = dayKey(new Date(dueAt(cardOn(today)))); rows.push(answer(at(today), 'a5', `new${no++}`, true, { mode: 'e' })); }
    expect(cardOn(today).done).toBe(true);
    expect(errorList(read(rows), at(today)).filter((e) => e.state === 'open').length).toBeGreaterThanOrEqual(3);
    const kinds = planOn(rows, addDays(today, 1), { date: null, plan: { ...plan, week: Array(7).fill(30) } }).blocks.map((b) => b.kind);
    expect(kinds.length).toBeGreaterThan(0); expect(kinds).not.toContain('due');
  });
  it('a rule is due the whole day, not from the hour of the mistake', () => {
    const rows = [...fine('2027-01-09', 1, 30), answer(at('2027-01-10', '21:00'), 'a5', 'late', false)], now = at(TODAY, '08:00'), cards = ruleCards(read(rows), { now });
    expect(dayKey(new Date(dueAt(cards.get('g.article'))))).toBe(TODAY); expect(dueAt(cards.get('g.article'))).toBeGreaterThan(now);
    expect(dueRules(cards, now)).toHaveLength(1);
    expect(dueRules(cards, at('2027-01-10', '23:30'))).toHaveLength(0);
  });
});

describe('the first days after a break', () => {
  it('stay short after the learner has come back', () => {
    const rows = fine('2026-12-08', 3, 20), shown = calendar(rows, TODAY, '09:00');
    expect(shown.slice(0, 4).map((d) => [d.mode, d.minutes])).toEqual([['back', 15], ['back', 20], ['back', 25], ['long', 30]]);
    for (let d = 0; d < 4; d++) {
      const today = addDays(TODAY, d), day = planOn(rows, today);
      expect([day.mode, day.minutes]).toEqual([shown[d].mode, shown[d].minutes]);
      rows.push(...fine(today, 1, 10));
    }
  });
  it('days off by the plan are not a break', () => {
    const own = { ...plan, week: [0, 0, 0, 0, 0, 60, 60] }, rows = [...fine('2027-01-02', 2, 20), ...fine('2027-01-09', 2, 20)];
    expect(planOn(rows, '2027-01-16', { plan: own })).toMatchObject({ mode: 'long', minutes: 60 });
    expect(planOn(rows, '2027-02-06', { plan: own }).mode).toBe('back'); // weeks without any study are
  });
});

describe('changed days', () => {
  const own = { ...plan, week: [30, 30, 30, 30, 30, 90, 0] }, rows = fine('2027-01-06', 5, 20), exams = { date: '2027-02-08', length: 28 };
  const tests = (p) => calendar(rows, TODAY, '09:00', { ...exams, plan: p }).filter((d) => d.test).map((d) => d.date);
  it('a variant moves together with its day', () => {
    const usual = tests(own); expect(usual[0]).toBe('2027-01-16');
    for (const to of ['2027-01-17', '2027-01-15']) expect(tests(moveDay(own, '2027-01-16', to))).toEqual([to, ...usual.slice(1)]);
  });
  it('a day made short takes no variant', () => expect(tests(setDay(own, '2027-01-16', 15))).not.toContain('2027-01-16'));
  it('a variant stays on its day when other days change', () => {
    const calm = (p) => tests(p).slice(0, 2), usual = calm(plan);
    expect(usual[0]).toBe('2027-01-16'); // the last of six equal days
    for (const p of [moveDay(plan, '2027-01-12', '2027-01-13'), setDay(plan, '2027-01-13', 45), setDay(plan, '2027-01-14', 30)]) expect(calm(p)).toEqual(usual);
    for (const to of ['2027-01-17', '2027-01-15']) expect(calm(moveDay(plan, '2027-01-16', to))[0]).toBe(to);
    // Of two changed days the variant takes the one next to its own.
    expect(calm(moveDay(moveDay(plan, '2027-01-12', '2027-01-13'), '2027-01-16', '2027-01-17'))[0]).toBe('2027-01-17');
  });
  it('a week without usual days gives no variant to a short day', () => {
    expect(tests(setDay({ ...plan, week: Array(7).fill(0) }, '2027-01-13', 15))).toEqual([]);
  });
  it('work moved onto a long day never shortens it', () => {
    expect(minutesOn(moveDay(setDay(plan, '2027-01-13', 120), '2027-01-12', '2027-01-13'), '2027-01-13')).toBe(120);
    expect(minutesOn(moveDay(plan, '2027-01-12', '2027-01-13'), '2027-01-13')).toBe(60);
  });
  it('a variant moved into the next week stays in the plan', () => {
    const usual = tests(own); expect(usual.slice(0, 3)).toEqual(['2027-01-16', '2027-01-23', '2027-01-30']);
    // The next one is a week after the usual day; when it gets too close it gives way.
    expect(tests(moveDay(own, '2027-01-16', '2027-01-18')).slice(0, 2)).toEqual(['2027-01-18', '2027-01-30']);
    const sunday = { ...own, week: [30, 30, 30, 30, 30, 30, 90] };
    expect(tests(sunday)[0]).toBe('2027-01-17');
    expect(tests(moveDay(sunday, '2027-01-17', '2027-01-18'))).toEqual(['2027-01-18', ...tests(sunday).slice(1)]); // six days to the next one
    expect(tests(setDay(moveDay(sunday, '2027-01-17', '2027-01-18'), '2027-01-18', 60))).not.toContain('2027-01-18'); // too short
  });
  it('in the calm mode a variant moved by some days does not skip a turn', () => {
    const calm = { ...own, mode: 'long' }, far = (p) => calendar(rows, TODAY, '09:00', { date: '2027-06-20', length: 56, plan: p }).filter((d) => d.test).map((d) => d.date);
    const usual = far(calm); expect(usual).toEqual(['2027-01-16', '2027-02-06', '2027-02-27']);
    for (const to of ['2027-01-18', '2027-01-22', '2027-01-13']) expect(far(moveDay(calm, usual[0], to))).toEqual([to, ...usual.slice(1)]);
  });
  it('a move that costs a variant is known beforehand', () => {
    const own = { ...plan, mode: 'intense', week: [30, 30, 30, 30, 30, 90, 0] };
    const state = planState(exam, read(rows), at(TODAY, '09:00')), lost = (next, from = own) => lostVariants(exam, from, next, state, { today: TODAY });
    for (const to of ['2027-01-15', '2027-01-17']) expect(lost(moveDay(own, '2027-01-16', to))).toEqual([]);
    expect(lost(moveDay(own, '2027-01-12', '2027-01-13'))).toEqual([]);
    expect(lost(moveDay(own, '2027-01-16', '2027-01-20'))).toEqual(['2027-01-23']); // too close to the next one
    expect(lost(moveDay(own, '2027-01-30', '2027-02-06'))).toEqual(['2027-01-30']);
    expect(lost(setDay(own, '2027-01-23', 15))).toEqual(['2027-01-23']);
    const moved = moveDay(own, '2027-01-16', '2027-01-17');
    expect(lost(resetDay(moved, '2027-01-17'), moved)).toEqual(['2027-01-17']);
  });
  it('a plan that only comes earlier loses no variant', () => {
    const today = '2027-01-02', o = { date: '2027-03-10', today }, calm = { ...defaultPlan(), mode: 'long', week: [30, 0, 30, 90, 60, 30, 30] };
    const state = planState(exam, read(fine('2027-01-01', 1, 80)), at(today, '12:00'));
    const dates = (p) => buildPlan(exam, p, state, { ...o, length: 98 }).filter((d) => d.test).map((d) => d.date);
    const short = setDay(calm, '2027-01-28', 45), back = resetDay(short, '2027-01-28');
    expect([dates(short), dates(back)]).toEqual([['2027-01-07', '2027-02-04', '2027-02-25', '2027-03-05'], ['2027-01-07', '2027-01-28', '2027-02-18', '2027-03-05']]);
    expect(lostVariants(exam, short, back, state, o)).toEqual([]);
    // Two weeks earlier.
    const shorter = setDay(short, '2027-02-04', 45), again = resetDay(shorter, '2027-01-28');
    expect(dates(again).length).toBeGreaterThanOrEqual(dates(shorter).length);
    expect(lostVariants(exam, shorter, again, state, o)).toEqual([]);
  });
  it('random changes never bring two variants close together, and none goes without a word', () => {
    const rng = seeded('moves'), state = planState(exam, read(rows), at(TODAY, '09:00')), o = { date: null, today: TODAY };
    const all = (p) => buildPlan(exam, p, state, { ...o, length: 56 }).filter((d) => d.test).map((d) => d.date);
    for (let run = 0; run < 150; run++) {
      let p = { ...own, mode: ['intense', 'long'][run % 2], week: Array.from({ length: 7 }, () => [0, 30, 60, 90][Math.floor(rng() * 4)]) };
      for (let n = 0; n < 4; n++) {
        const from = addDays(TODAY, Math.floor(rng() * 40)), next = rng() < 0.7 ? moveDay(p, from, addDays(from, Math.floor(rng() * 12) - 3)) : setDay(p, from, [0, 15, 90][Math.floor(rng() * 3)]);
        const was = all(p), now = all(next);
        for (let i = 1; i < now.length; i++) expect(daysBetween(now[i - 1], now[i])).toBeGreaterThanOrEqual(6);
        if (now.length < was.length - 1) expect(lostVariants(exam, p, next, state, o)).not.toEqual([]);
        p = next;
      }
    }
  });
  it('a variant lost later than eight weeks ahead is named too when the exam has a date', () => {
    const today = '2027-01-02', o = { date: '2027-03-21', today }, calm = { ...defaultPlan(), mode: 'long', week: [45, 45, 120, 90, 45, 30, 90] };
    const state = planState(exam, read(fine('2027-01-01', 1, 80)), at(today, '12:00'));
    const dates = (p) => buildPlan(exam, p, state, { ...o, length: 98 }).filter((d) => d.test).map((d) => d.date);
    const next = setDay(calm, '2027-02-17', 60);
    expect([dates(calm), dates(next)]).toEqual([['2027-01-06', '2027-01-27', '2027-02-17', '2027-03-10', '2027-03-16'], ['2027-01-06', '2027-01-27', '2027-02-24', '2027-03-16']]);
    expect(lostVariants(exam, calm, next, state, o)).toEqual(['2027-03-10']);
  });
  it('random changes up to a far exam: fewer variants are never passed over, and no more are named than lost', () => {
    const today = '2027-01-02', rng = seeded('far'), state = planState(exam, read(fine('2027-01-01', 1, 80)), at(today, '12:00')), pick = (a) => a[Math.floor(rng() * a.length)];
    for (let run = 0; run < 40; run++) {
      const o = { date: addDays(today, 57 + Math.floor(rng() * 90)), today }, dates = (p) => buildPlan(exam, p, state, { ...o, length: 200 }).filter((d) => d.test).map((d) => d.date);
      let p = { ...defaultPlan(), mode: pick(['auto', 'long', 'intense', 'keep']), week: Array.from({ length: 7 }, () => pick([30, 45, 60, 90, 120])) };
      for (let n = 0; n < 3; n++) {
        const was = dates(p), from = pick(was) ?? today, next = rng() < 0.6 ? moveDay(p, from, addDays(from, pick([1, 2, 4, 7, 10]))) : setDay(p, from, pick([0, 15, 60]));
        const now = dates(next), lost = lostVariants(exam, p, next, state, o).length, at = `run ${run}.${n}`;
        if (now.length < was.length) expect(lost, at).toBeGreaterThan(0);
        expect(lost, at).toBeLessThanOrEqual(Math.max(0, was.length - now.length));
        p = next;
      }
    }
  });
  it('two variants are never closer than six days', () => {
    const days = tests(moveDay(own, '2027-01-23', '2027-01-20'));
    for (let i = 1; i < days.length; i++) expect(daysBetween(days[i - 1], days[i])).toBeGreaterThanOrEqual(6);
  });
});

describe('a newcomer', () => {
  it('is offered the quick diagnostic once, with its real size', () => {
    const first = planOn([], TODAY).blocks[0];
    expect(first).toMatchObject({ kind: 'diag', n: 22 }); expect(diagnosticSize(exam, 'quick')).toBe(22);
    const diag = Array.from({ length: 22 }, (_, i) => answer(at(TODAY) + i * 40_000, KINDS[i % 11][0], `d${i}`, i % 3 > 0, { mode: 'd' }));
    expect(planOn(diag, TODAY).blocks[0].state).toBe('done');
    expect(planOn(diag, addDays(TODAY, 1)).blocks.map((b) => b.kind)).not.toContain('diag');
    expect(planOn(diag.slice(0, 8), addDays(TODAY, 1)).blocks[0].kind).toBe('diag'); // broken off at the start
  });
});
