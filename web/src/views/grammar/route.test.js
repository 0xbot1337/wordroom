import { describe, it, expect } from 'vitest';
import {
  addDays, ASSUMED, dueSteps, isRight, itemsOf, keepSentence, levelTotals, nextStep, placeAt, placement, record, sample, stepState, testItems, testSteps,
} from './route-model.js';

const T = '2026-12-25';
const step = (id, level, lesson = id) => ({ id, level, lesson, part: 0, ex: ['e1', 'e2'], title: id });
const STEPS = [step('a', 'A1'), step('b', 'A2'), step('c', 'A2', 'b'), step('d', 'B1'), step('e', 'B2')];

describe('the route', () => {
  it('starts at the level and spreads checks of what is below, nearest first', () => {
    const route = placeAt(STEPS, 'B1', T);
    expect(route.steps).toEqual({ b: [ASSUMED, '2026-12-26', 0, 0], c: [ASSUMED, '2026-12-26', 0, 0], a: [ASSUMED, '2026-12-26', 0, 0] });
    expect(nextStep(STEPS, route).id).toBe('d');
    expect(dueSteps(STEPS, route, T)).toEqual([]);
    expect(dueSteps(STEPS, route, '2026-12-26').map((s) => s.id)).toEqual(['a', 'b', 'c']);
    expect(placeAt(STEPS, 'B2', T, { a: [3, '2027-01-01', 5, 5] }).steps.a).toEqual([3, '2027-01-01', 5, 5]);
  });

  it('a failed check below the level becomes the next step', () => {
    const route = placeAt(STEPS, 'B1', T);
    route.steps.a = record(route.steps.a, { ok: 1, total: 2, check: true }, T);
    expect(stepState(route.steps.a, T)).toBe('again');
    expect(nextStep(STEPS, route).id).toBe('a');
    expect(record([ASSUMED, T, 0, 0], { ok: 2, total: 2, check: true }, T)).toEqual([3, '2027-01-24', 2, 2]);
  });

  it('a learned step comes back after 2, 7, 30 and 90 days', () => {
    let r = record(null, { ok: 6, total: 8 }, T);
    const days = [];
    for (let i = 0; i < 4; i++) { days.push(r[1]); r = record(r, { ok: 2, total: 2, check: true }, r[1]); }
    expect(days).toEqual([addDays(T, 2), addDays(T, 9), addDays(T, 39), addDays(T, 129)]);
    expect(record(null, { ok: 5, total: 8 }, T)[0]).toBe(0);
  });

  it('after the last level the open steps below the start remain', () => {
    const route = { level: 'B2', steps: { e: [1, T, 1, 1] } };
    expect(nextStep(STEPS, route).id).toBe('a');
    expect(nextStep(STEPS, { level: 'A1', steps: Object.fromEntries(STEPS.map((s) => [s.id, [1, T, 1, 1]])) })).toBeNull();
  });

  it('counts a level', () => {
    const route = { level: 'B1', steps: { b: [1, addDays(T, 2), 1, 1], c: [ASSUMED, T, 0, 0] } };
    expect(levelTotals(STEPS, route, T)[1]).toMatchObject({ level: 'A2', total: 2, done: 1, assumed: 1 });
  });

  it('keeps the last sentences only', () => {
    let route = {};
    for (let i = 0; i < 35; i++) route = keepSentence(route, { text: String(i) });
    expect([route.mine.length, route.mine[0].text]).toEqual([30, '34']);
  });
});

describe('level test', () => {
  it('goes up and down and stops between a passed and a failed level', () => {
    expect(placement({}, 'B1')).toEqual({ ask: 'B1' });
    expect(placement({ B1: [2, 0] }, 'B1')).toEqual({ ask: 'B2' });
    expect(placement({ B1: [2, 1], B2: [0, 2] }, 'B1')).toEqual({ level: 'B2' });
    expect(placement({ B1: [1, 2] }, 'B1')).toEqual({ ask: 'A2' });
    expect(placement({ B1: [1, 2], A2: [2, 0] }, 'B1')).toEqual({ level: 'B1' });
    expect(placement({ B1: [0, 2], A2: [0, 2], A1: [0, 2] }, 'B1')).toEqual({ level: 'A1' });
    expect(placement({ C1: [2, 0], C2: [2, 0] }, 'C1')).toEqual({ level: 'C2' });
  });
});

describe('questions of the level test', () => {
  it('come from the core lessons and are not coin tosses', () => {
    const steps = [{ id: '19.1.B1', level: 'B1' }, { id: '03.2.B1', level: 'B1' }, { id: '19.1.C1', level: 'C1' }];
    expect(testSteps(steps, 'B1').map((s) => s.id)).toEqual(['03.2.B1']);
    expect(testSteps(steps, 'C1').map((s) => s.id)).toEqual(['19.1.C1']);
    const x = (n) => ({ item: { q: 'I ___ it.', answers: ['do'], options: n ? Array(n).fill('o') : undefined } });
    expect(testItems([x(2), x(0), x(3)])).toEqual([x(3)]);
    expect(testItems([x(2), x(0)])).toEqual([x(0)]);
    expect(testItems([x(2)])).toEqual([x(2)]);
    const rewrite = { item: { q: 'Rewrite the sentence.', answers: ['It is done.'] } };
    expect(testItems([rewrite, x(0)])).toEqual([x(0)]);
  });
});

describe('items', () => {
  const practice = { parts: [{ exercises: [
    { id: 'e1', kind: 'choice', items: [{ n: 1, q: 'I ___ here.', options: ['a) am', 'b) is'], answers: ['a'] }, { n: 2, q: 'x', options: ['a) 1', 'b) 2'], answers: ['b'] }] },
    { id: 'e2', kind: 'items', items: [{ n: 1, q: 'She ___ (go).', answers: ['goes'] }, { n: 2, q: 'no key', answers: [] }] },
    { id: 'e3', kind: 'items', items: [{ n: 1, q: 'other step', answers: ['z'] }] },
  ] }] };
  it('come from the exercises of the step, mixed, and are checked', () => {
    const items = itemsOf(STEPS[0], practice);
    expect(items.map((x) => x.id)).toEqual(['e1:1', 'e1:2', 'e2:1']);
    const two = sample(items, 2, { rand: () => 0.3 });
    expect(new Set(two.map((x) => x.ex.id)).size).toBe(2);
    expect(sample(items, 1, { skip: new Set(['e1:1', 'e1:2']) })[0].id).toBe('e2:1');
    expect(isRight(items[0], 0)).toBe(true);
    expect(isRight(items[2], ['Goes'])).toBe(true);
    expect(isRight(items[2], ['go'])).toBe(false);
  });
});
