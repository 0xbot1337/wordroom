import { describe, expect, it } from 'vitest';
import { seeded } from '../src/views/exams/model.js';
import { pickCheck, pickDue, pickSkills } from '../src/views/exams/prep/pick.js';

const q = (topic, id, twin = null, word = id) => ({ id, topic, twin, key: `${topic}|${id}`, item: { id, type: 'write', q: `Sentence ${id}`, answers: [word], sk: ['g.modal'], level: 'medium' } });
const pool = [q('a7-a8', 'x1', 'T'), q('b9-b18', 'y1', 'T'), q('a7-a8', 'x2'), q('b9-b18', 'y2'), q('b9-b18', 'y3'), q('a7-a8', 'x3')];
const rng = () => seeded('twins');

describe('twins: one sentence in two kinds of tasks', () => {
  it('never meet in one round', () => {
    for (let i = 0; i < 20; i++) { const r = seeded(`r${i}`); expect(pickSkills(pool, ['g.modal'], { n: 6, rng: r }).filter((x) => x.twin)).toHaveLength(1); }
  });
  it('an answered twin is not a new task', () => {
    const answers = [{ topic: 'a7-a8', id: 'x1', at: 5 }];
    expect(pickCheck(pool, { skill: 'g.modal' }, { n: 4, answers, rng: rng() }).some((x) => x.twin)).toBe(false);
  });
  it('a twin of the failed task does not stand for a new context', () => {
    const rule = { skill: 'g.modal', step: 3, tasks: new Set(['a7-a8|x1']), topics: new Set(['a7-a8']) };
    const got = pickDue(pool, [rule], { n: 4, rng: rng() });
    expect(got.length).toBeGreaterThan(0);
    expect(got.some((x) => x.key === 'b9-b18|y1')).toBe(false);
  });
});
