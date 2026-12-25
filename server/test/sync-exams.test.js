// Exam results inside kv `theory` when two devices push them (no database needed). Format: web/src/views/exams/progress.js.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { MAX_THEORY_BYTES, mergeExams, mergeLessons, mergeRoute } from '../src/routes/sync.js';

const school = { ct: { sets: { a5: { one: [100, 5, 5, 10], two: [40, 2, 5, 10] } }, wrong: { a5: { q1: 10, q2: 30 } }, tests: { t1: { best: [50, 62, 80, 10], log: [[10, 50, 62, 80, 90]] } } } };
const phone = { ct: { sets: { a5: { one: [60, 3, 5, 20], three: [80, 4, 5, 20] } }, wrong: { a5: { q1: -20, q2: -25 } }, tests: { t1: { best: [30, 62, 48, 20], log: [[20, 30, 62, 48, 100]] } } }, sat: { sets: { s7: { ex: [90, 9, 10, 20] } } } };

describe('grammar route of two devices', () => {
  test('the later record of a step stays, assumed steps of an old test do not come back', () => {
    const old = { level: 'A2', steps: { a: [2, '2026-12-30', 9, 10], b: [-1, '2026-12-26', 0, 0], c: [1, '2026-12-27', 5, 6] }, mine: [{ text: 'one' }] };
    const now = { level: 'B1', steps: { a: [1, '2026-12-27', 6, 8], d: [0, '2026-12-26', 1, 6] }, mine: [{ text: 'two' }, { text: 'one' }] };
    assert.deepEqual(mergeRoute(old, now), { level: 'B1', steps: { a: old.steps.a, c: old.steps.c, d: now.steps.d }, mine: [{ text: 'two' }, { text: 'one' }] });
    assert.deepEqual(mergeLessons({ route: old }, { grammar: {} }).route, old);
    assert.doesNotThrow(() => mergeRoute({ steps: { a: 1 }, mine: 'x' }, { steps: { a: null } }));
  });
});

describe('exam results of two devices', () => {
  test('nothing is lost and the order does not matter', () => {
    const merged = mergeExams(school, phone);
    assert.deepEqual(merged, {
      ct: {
        sets: { a5: { one: [100, 3, 5, 20], two: [40, 2, 5, 10], three: [80, 4, 5, 20] } },
        wrong: { a5: { q1: -20, q2: 30 } },
        tests: { t1: { best: [50, 62, 80, 10], log: [[20, 30, 62, 48, 100], [10, 50, 62, 80, 90]] } },
      },
      sat: phone.sat,
    });
    assert.deepEqual(mergeExams(phone, school), merged);
    assert.deepEqual(mergeExams(merged, phone), merged);
  });

  test('a device without exams (an older version of the site) erases nothing', () => {
    assert.deepEqual(mergeLessons({ exams: school }, { grammar: {} }).exams, school);
    assert.deepEqual(mergeLessons({ grammar: {} }, { exams: phone }).exams, phone);
    assert.ok(!('exams' in mergeLessons({ grammar: {} }, { grammar: {} })));
  });

  test('broken values and special names do no harm', () => {
    const odd = JSON.parse('{"ct":{"sets":{"a5":{"one":"x"},"constructor":{"k":[1,1,1,1]}},"tests":{"t1":{"log":[null]}},"constructor":{"a":1}},"__proto__":{"x":1}}');
    assert.doesNotThrow(() => mergeExams(school, odd));
    assert.doesNotThrow(() => mergeExams(odd, school));
    assert.equal(Object.k, undefined);
    assert.equal({}.x, undefined);
  });

  test('a history that would not fit falls back to the newer results', () => {
    const big = (name) => ({ exams: { ct: { sets: { a: Object.fromEntries(Array.from({ length: 6400 }, (_, i) => [`${name}-${i}`, [100, 12, 12, 1000 + i]])) } } } });
    assert.ok(JSON.stringify(big('x')).length < MAX_THEORY_BYTES);
    assert.deepEqual(mergeLessons(big('x'), big('y')).exams, big('y').exams);
  });
});
