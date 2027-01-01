import { describe, expect, it } from 'vitest';
import { applyEdits, mergeEdit } from '../src/lib/exam-edits.js';
import { formOf, joinBank, patchOf, suspicion } from '../src/views/admin/exam-bank.js';
import { findDupes, rowsOf } from '../src/views/admin/exam-dupes.js';

const item = { id: 'x1', type: 'choice', q: 'I ___ tea.', options: ['likes', 'like', 'liking'], answer: 1, why: 'Форма без -s.', level: 'easy', v: 'v1', st: 2 };
const edit = (p, b = Object.fromEntries(Object.keys(p).map((k) => [k, item[k] ?? null]))) => ({ g: 'a5', i: 'x1', a: 'edit', v: 'v1', p, b });

describe("editor's decisions over a release", () => {
  it('applies, excludes and leaves other files alone', () => {
    const file = { id: 'a5', sets: [{ id: 's', items: [item, { ...item, id: 'x2' }] }] };
    expect(applyEdits(file, [edit({ q: 'We ___ tea.' })]).sets[0].items[0]).toMatchObject({ q: 'We ___ tea.', st: 4, answer: 1 });
    expect(applyEdits(file, [{ g: 'a5', i: 'x1', a: 'exclude' }]).sets[0].items.map((x) => x.id)).toEqual(['x2']);
    expect(applyEdits(file, [{ g: 'a6', i: 'x1', a: 'exclude' }])).toBe(file);
  });
  it('joins changes of different fields and never mixes two versions of a question', () => {
    const release = { ...item, why: 'Новое объяснение.' };
    expect(mergeEdit(release, edit({ q: 'We ___ tea.' }))).toMatchObject({ conflict: [], item: { q: 'We ___ tea.', why: 'Новое объяснение.' } });
    const changed = { ...item, options: ['like', 'likes', 'liked'], answer: 0 };
    const r = mergeEdit(changed, edit({ options: ['like', 'likes'], answer: 0, why: 'Мой текст.' }));
    expect(r.conflict).toEqual(['options']);
    expect(r.item.options).toEqual(changed.options); // the key of the edit does not land on foreign options
    expect(r.item.why).toBe('Мой текст.');
  });
});

describe('queue of moderation', () => {
  const rows = [{ group: 'a5', id: 'x1', item, test: false, topic: 'a5' }];
  const row = (x) => ({ id: 1, grp: 'a5', item: 'x1', created_at: '2027-01-01', undone_at: null, reason: '', version: 'v1', ...x });
  it('shows the decision in force, undone ones stay only in the history', () => {
    const one = (edits) => joinBank(rows, { queue: [], reports: [], edits })[0];
    expect(one([row({ action: 'exclude' })]).st).toBe(5);
    expect(one([row({ action: 'exclude', undone_at: 'x' })])).toMatchObject({ st: 2, history: [{ action: 'exclude' }] });
    expect(one([row({ action: 'approve', version: 'old' })])).toMatchObject({ st: 3, conflict: ['text'] });
    expect(one([row({ action: 'recheck' })]).st).toBe(3);
  });
  it('counts only real changes of the form', () => {
    expect(patchOf(item, formOf(item))).toEqual({});
    expect(patchOf(item, { ...formOf(item), answer: '1' })).toEqual({ answer: 0 });
  });
  it('calls an answer suspicious only with enough evidence', () => {
    expect(suspicion(item, { n: 8, right_n: 2, chosen: { 1: 2, 0: 4, 2: 2 } })).toBeNull();
    expect(suspicion(item, { n: 60, right_n: 12, chosen: { 1: 12, 0: 48 } })).toMatchObject({ hard: true, dead: [2], rival: 0 });
    const s = joinBank([{ ...rows[0], group: 'test-3', id: 'A1', test: true }], { queue: [], reports: [], edits: [] }, [{ grp: 'a5', item: 'test:test-3:A1', version: 'v1', n: 60, right_n: 59, chosen: {} }])[0];
    expect(s.odd.easy).toBe(true);
  });
  it('finds repeats, and a repeat between a variant and the training', () => {
    const w = (id, q, a) => ({ id, type: 'write', q, answers: [a] });
    const r = findDupes(rowsOf([{ id: 'b1', sets: [{ id: 's', items: [w('1', 'She is good ___ playing chess.', 'at'), w('2', 'She is good ___ playing chess!', 'at'), w('3', 'The river flows ___ two countries.', 'through')] }] }, { id: 'test-1', sections: [{ topic: 'b1', items: [w('B1', 'She is very good ___ playing chess.', 'at')] }] }]));
    expect(r.exact).toHaveLength(1); expect(r.near.length).toBeGreaterThan(0); expect(r.leak.length).toBeGreaterThan(0);
  });
  it('finds the same line with other answers, and one trap used in many variants', () => {
    const say = (id, a) => ({ id, type: 'choice', q: '— Shall I carry that box for you?\n— ___', options: [a, 'No, it is not a box.'], answer: 0 });
    const extra = (q) => ({ id: 'b9', type: 'write', q, answers: ['about'] });
    const test = (n, q) => ({ id: `test-${n}`, sections: [{ topic: 'b9-b18', items: [extra(q)] }] });
    const r = findDupes(rowsOf([{ id: 'a13-a14', sets: [{ id: 's', items: [say('1', 'Thank you, how kind.')] }] }, { id: 'test-9', sections: [{ topic: 'a13-a14', items: [say('a13', 'I can manage, thanks.')] }] },
      test(1, 'We discussed about the plan for an hour.'), test(2, 'Our form will discuss about the route tomorrow.'), test(3, 'They never discuss about money at dinner.'), test(4, 'Nobody mentioned about the lift.')]));
    expect(r.stems).toHaveLength(1);
    expect(r.leak).toHaveLength(1);
    expect(r.traps.map((t) => t.rows.length)).toEqual([3]);
  });
});
