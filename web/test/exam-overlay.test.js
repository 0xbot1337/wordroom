// Corrections of the check laid over the author's files (pipeline/src/exam-overlay.js).
import { describe, expect, it } from 'vitest';
import { applyEntry, fingerprint, overlay } from '../../pipeline/src/exam-overlay.js';

const item = { id: '1', type: 'choice', q: 'I ___ tea.', options: ['a', 'b', 'c'], answer: 0, why: 'Старое.' };
const entry = (set, x = {}) => ({ v: fingerprint(item), st: 'model', set, ...x });

describe('corrections of a checked task', () => {
  it('are applied to the text they were made for', () => {
    const r = applyEntry(item, entry({ options: [['a', 'b', 'c'], ['b', 'a', 'd']], answer: [0, 1], why: ['Старое.', 'Новое.'] }));
    expect(r).toMatchObject({ st: 2, stale: [], item: { options: ['b', 'a', 'd'], answer: 1, why: 'Новое.' } });
  });
  it('never put a key on options the author has changed since', () => {
    const now = { ...item, options: ['a', 'b', 'e'] };
    expect(applyEntry(now, entry({ options: [['a', 'b', 'c'], ['b', 'a', 'd']], answer: [0, 1] }))).toEqual({ item: now, st: 1, stale: ['options', 'answer'] });
    expect(applyEntry(now, entry({ answer: [0, 1], why: ['Старое.', 'Новое.'] }))).toEqual({ item: { ...now, why: 'Новое.' }, st: 1, stale: ['answer'] });
  });
  it('have nothing to say when the author has made the same ones', () => {
    const now = { ...item, answer: 1 };
    expect(applyEntry(now, entry({ answer: [0, 1] }))).toEqual({ item: now, st: 1, stale: [] });
  });
  it('left out are named in the log of the build', () => {
    const lines = [], review = new Map([['a5', new Map([['1', entry({ answer: [0, 1] })]])]]);
    const { json } = overlay({ id: 'a5', sets: [{ id: 's', items: [{ ...item, options: ['b', 'a', 'c'] }] }] }, review, () => ['g.x'], (s) => lines.push(s));
    expect(json.sets[0].items[0]).toMatchObject({ answer: 0, st: 1 });
    expect(lines.join()).toMatch(/a5\/1: the correction of answer/);
  });
});
