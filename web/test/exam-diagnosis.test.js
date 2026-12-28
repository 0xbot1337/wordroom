import { describe, expect, it } from 'vitest';
import { attempts, forecast, notebook, timetable, topicStates } from '../src/views/exams/diagnosis.js';
import { saveAnswer, saveSet, saveTest } from '../src/views/exams/progress.js';
import { skillNumbers } from '../src/views/account/summary.js';

const NOW = Date.UTC(2026, 11, 28, 9);
const topic = (id) => ({ id, tasks: id.toUpperCase(), title: id, sets: [{ id: 's1' }, { id: 's2' }] });
const exam = { id: 'ct', topics: ['a1', 'a2', 'a3', 'a4'].map(topic), tests: [{ id: 't1', title: 'Тест 1' }] };
const run = (steps) => steps.reduce((t, f) => ({ ...t, ...f(t) }), {});

describe('exam diagnosis', () => {
  const th = run([
    (t) => saveSet(t, 'ct', 'a1', 's1', 4, 10, NOW), (t) => saveSet(t, 'ct', 'a2', 's1', 8, 10, NOW), (t) => saveSet(t, 'ct', 'a3', 's1', 10, 10, NOW),
    (t) => saveAnswer(t, 'ct', 'a1', 'q1', false, NOW),
  ]);
  it('sorts topics by what is weak', () => {
    expect(topicStates(th, exam, NOW).map((t) => [t.topic.id, t.state])).toEqual([['a1', 'weak'], ['a2', 'ok'], ['a3', 'strong'], ['a4', 'new']]);
    expect(notebook(th, exam, NOW).map((n) => [n.topic.id, n.open])).toEqual([['a1', ['q1']]]);
  });
  it('gives a wide range and nothing without data', () => {
    expect(forecast({}, exam)).toBeNull();
    expect(forecast(th, exam)).toMatchObject({ by: 'topics', from: 56, to: 80 });
    const two = run([() => th, (t) => saveTest(t, 'ct', 't1', { points: 20, max: 40, minutes: 90 }, NOW - 86_400_000 * 9), (t) => saveTest(t, 'ct', 't1', { points: 30, max: 40, minutes: 80 }, NOW)]);
    expect(attempts(two, exam).map((a) => [a.percent, a.change])).toEqual([[75, 25], [50, null]]);
    expect(forecast(two, exam)).toMatchObject({ by: 'tests', from: 53, to: 73 });
    expect(skillNumbers(two, new Map()).gain).toBe(25);
  });
  it('puts the topics into weeks, the last one is for rest', () => {
    const plan = timetable(th, exam, '2027-01-25', '2026-12-28', NOW);
    expect(plan).toHaveLength(4);
    expect(plan[0].topics[0].id).toBe('a1');
    expect(plan.at(-1)).toMatchObject({ rest: true, test: true, topics: [], to: '2027-01-25' });
    expect(new Set(plan.flatMap((w) => w.topics.map((t) => t.id)))).toEqual(new Set(['a1', 'a2', 'a4']));
    expect(timetable(th, exam, null, '2026-12-28')).toEqual([]);
    expect(timetable(th, exam, '2026-12-30', '2026-12-28', NOW)).toHaveLength(1);
  });
});

describe('writing hints', () => {
  it('sees a missing be before -ing and leaves correct sentences alone', async () => {
    const { writingHints } = await import('../src/lib/writing-hints.js');
    expect(writingHints('Hello. I flying to London.')[0].better).toBe('I am flying');
    expect(writingHints('They going home.')[0].better).toBe('They are going');
    for (const s of ['I bring food.', 'I saw him flying home.', 'Are they going home?', 'We sing at school.']) expect(writingHints(s)).toEqual([]);
  });
});
