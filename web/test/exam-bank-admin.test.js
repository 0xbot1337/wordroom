import { describe, expect, it } from 'vitest';
import { applyEdits, mergeEdit } from '../src/lib/exam-edits.js';
import { FILTERS, formOf, inForce, joinBank, patchOf, seenOf, suspicion } from '../src/views/admin/exam-bank.js';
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
    expect(r.item.st).toBe(2); // not «approved by an editor» while a part of the edit is left out
  });
  it('a key goes only onto the version it was made for', () => {
    const release = { ...item, options: ['like', 'likes', 'liking'], v: 'v2' };
    expect(mergeEdit(release, edit({ answer: 0 }))).toEqual({ item: release, conflict: ['answer'] });
    expect(mergeEdit({ ...item, q: 'He ___ tea.', v: 'v2' }, edit({ answer: 0, why: 'Мой текст.' }))).toMatchObject({ conflict: ['answer'], item: { answer: 1, why: 'Мой текст.' } });
    expect(mergeEdit({ ...item, answer: 0, v: 'v2' }, edit({ answer: 0 })).conflict).toEqual([]); // the release has the same correction
    expect(mergeEdit({ ...release, v: undefined }, edit({ answer: 0 })).item.answer).toBe(0); // files without versions: by fields, as before
  });
  it('an approval keeps the text of the edit and speaks only about the version it was given to', () => {
    const file = (it) => ({ id: 'a5', sets: [{ id: 's', items: [it] }] }), one = (it, e) => applyEdits(file(it), [e]).sets[0].items[0];
    const ok = { ...edit({ answer: 0 }), a: 'approve', pv: 'v1', id: '7' };
    expect(one(item, ok)).toMatchObject({ answer: 0, st: 4 });
    expect(one({ ...item, v: 'v2' }, ok)).toMatchObject({ answer: 1, st: 2, v: 'v2' });
    expect(one({ ...item, v: 'v2' }, { ...ok, v: 'v2' })).toMatchObject({ answer: 1, st: 4, v: 'v2' });
  });
  it('a changed question has a version of its own, a changed explanation has not', () => {
    const v = (p, id) => mergeEdit(item, { ...edit(p), id }).item.v, key = v({ answer: 0 }, '5');
    expect(key).toMatch(/^v1\.[0-9a-z]+$/);
    expect(v({ answer: 0, why: 'Мой текст.' }, '7')).toBe(key); // the same question after one more edit
    expect(v({ answer: 2 }, '7')).not.toBe(key); expect(v({ answer: 0, q: 'We ___ tea.' }, '7')).not.toBe(key);
    expect(mergeEdit(item, { ...edit({ why: 'Мой текст.', level: 'hard' }), id: '7' }).item.v).toBe('v1');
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
  const fix = (id) => row({ id, action: 'edit', patch: { answer: 0 }, base: { answer: 1 } });
  it('keeps an edit under a later approval or return', () => {
    const one = (edits, now = item) => joinBank([{ ...rows[0], item: now }], { queue: [], reports: [], edits })[0];
    expect(one([row({ id: 3, action: 'approve' }), row({ id: 2, action: 'recheck' }), fix(1)])).toMatchObject({ st: 4, item: { answer: 0 } });
    expect(one([row({ id: 3, action: 'restore' }), row({ id: 2, action: 'exclude' }), fix(1)])).toMatchObject({ st: 4, item: { answer: 0 } });
    expect(one([row({ id: 2, action: 'exclude' }), fix(1)])).toMatchObject({ st: 5, item: { answer: 0 } });
    expect(one([row({ id: 2, action: 'restore' }), row({ id: 1, action: 'exclude' })])).toMatchObject({ st: 2, item: { answer: 1 } });
    expect(inForce([row({ id: 2, action: 'restore', version: 'v2' }), fix(1)])).toEqual({ a: 'edit', v: 'v1', p: { answer: 0 }, b: { answer: 1 }, pv: 'v1', id: '1' });
  });
  it('returns an edit to the queue after a release, and an approval of that release settles it', () => {
    const release = { ...item, options: ['like', 'likes', 'liking'], answer: 0, v: 'v2' }, one = (edits) => joinBank([{ ...rows[0], item: release }], { queue: [], reports: [], edits })[0];
    const e = row({ id: 1, action: 'edit', patch: { answer: 2 }, base: { answer: 0 } });
    expect(one([e])).toMatchObject({ st: 3, conflict: ['answer'], item: { answer: 0 } });
    expect(one([row({ id: 2, action: 'approve' }), e]).st).toBe(3);
    expect(one([row({ id: 2, action: 'approve', version: 'v2' }), e])).toMatchObject({ st: 4, conflict: [], item: { answer: 0 } });
  });
  it('does not mix answers to the old key with answers to the new one', () => {
    const stat = (version, n, right_n) => ({ grp: 'a5', item: 'x1', version, n, right_n, chosen: { 0: 55, 1: 5 } });
    const one = (edits, stats) => joinBank(rows, { queue: [], reports: [], edits }, stats)[0], own = mergeEdit(item, edit({ answer: 0 })).item.v;
    expect(one([], [stat('v1', 60, 5)]).odd).toMatchObject({ hard: true, rival: 0 });
    expect(one([fix(7)], [stat('v1', 60, 5), stat('', 90, 5)])).toMatchObject({ stat: null, odd: null, item: { v: own } });
    expect(one([fix(7)], [stat('v1', 60, 5), stat(own, 20, 18)]).stat).toMatchObject({ n: 20 });
    // A later edit of the explanation leaves the answers where they were.
    const why = row({ id: 9, action: 'edit', patch: { answer: 0, why: 'Мой текст.' }, base: { answer: 1, why: item.why } });
    expect(one([why, fix(7)], [stat('v1', 60, 5), stat(own, 20, 18)]).stat).toMatchObject({ n: 20 });
  });
  it('an excluded task sent to a second check is still hidden, and the panel knows it', () => {
    const one = (edits) => joinBank(rows, { queue: [], reports: [], edits })[0], out = FILTERS.out[1];
    const both = one([row({ id: 2, action: 'recheck' }), row({ id: 1, action: 'exclude' })]);
    expect(both).toMatchObject({ st: 3, off: true }); expect(out(both)).toBe(true); expect(FILTERS.todo[1](both)).toBe(true);
    for (const edits of [[], [row({ action: 'recheck' })], [row({ id: 3, action: 'restore' }), row({ id: 2, action: 'recheck' }), row({ id: 1, action: 'exclude' })], [row({ id: 2, action: 'recheck' }), row({ id: 1, action: 'exclude', undone_at: 'x' })]]) {
      const x = one(edits); expect(x.off).toBe(false); expect(out(x)).toBe(false);
    }
  });
  it('an undo changes what the editor has seen', () => {
    expect(seenOf([])).toBeNull();
    expect(seenOf([fix(7), fix(5)])).toBe('7');
    expect(seenOf([{ ...fix(7), undone_at: 'x' }, fix(5)])).toBe('7:1');
    expect(seenOf([fix(7), { ...fix(5), undone_at: 'x' }])).toBe('7:1');
  });
  it('finds the task of an old remark that names its variant', () => {
    const x = joinBank([{ ...rows[0], group: 'test-3', id: 'A1', test: true }], { queue: [], edits: [], reports: [{ id: 1, grp: 'a5', item: 'test:test-3:A1', message: 'm' }] })[0];
    expect(x.reports).toHaveLength(1);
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
