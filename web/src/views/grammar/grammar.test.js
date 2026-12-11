import { describe, it, expect } from 'vitest';
import {
  parseMarkup, stripMarkup, levelSpan, levelMatches, normalizeAnswer, checkGaps, optionLetter, isCorrectOption,
  itemLayout, parseTextGaps, setScore, setRead, setSpeakingDone, lessonProgress, groupLessons, teachingOrder, nextToRead,
  neighbours, formatClock, isSelfCheck,
} from './model.js';
import { tally, gradeExercise, keyText } from './GrammarPractice.jsx';

describe('markup', () => {
  it('splits bold, italic and code without producing HTML', () => {
    expect(parseMarkup('a **b** *c* `d` <i>e</i>')).toEqual([
      { k: 't', s: 'a ' }, { k: 'b', s: 'b' }, { k: 't', s: ' ' }, { k: 'i', s: 'c' }, { k: 't', s: ' ' },
      { k: 'c', s: 'd' }, { k: 't', s: ' <i>e</i>' },
    ]);
    expect(stripMarkup('**x** y')).toBe('x y');
  });
  it('keeps a lone asterisk as text', () => {
    expect(stripMarkup('2 * 3')).toBe('2 * 3');
  });
});

describe('levels', () => {
  it('parses ranges and matches a level', () => {
    expect(levelSpan('A2–C1')).toEqual([1, 4]);
    expect(levelMatches('A2–C1', 'B1')).toBe(true);
    expect(levelMatches('A1–A2', 'B2')).toBe(false);
  });
});

describe('answer checking', () => {
  it('ignores case, spaces, final punctuation and apostrophe style', () => {
    expect(normalizeAnswer('  Don’t  Go. ')).toBe("don't go");
    expect(checkGaps(['DOES not.'], ['does not'])).toBe(true);
  });
  it('does not expand contractions unless listed', () => {
    expect(checkGaps(['will not'], ["won't"])).toBe(false);
    expect(checkGaps(['will not'], ["won't", 'will not'])).toBe(true);
  });
  it('accepts any listed alternative', () => {
    expect(checkGaps(["'ll call"], ["'ll call", 'will call'])).toBe(true);
    expect(checkGaps(['will call'], ["'ll call", 'will call'])).toBe(true);
    expect(checkGaps(['called'], ["'ll call", 'will call'])).toBe(false);
  });
  it('checks multi-gap keys part by part', () => {
    expect(checkGaps(['Did', 'see'], ['Did … see'])).toBe(true);
    expect(checkGaps(['Do', 'see'], ['Did … see'])).toBe(false);
    expect(checkGaps(['Did … see'], ['Did … see'])).toBe(true);
  });
  it('empty input is wrong', () => {
    expect(checkGaps([''], ['x'])).toBe(false);
  });
  it('choice letters', () => {
    const item = { options: ['a) drink', 'b) drinks'], answers: ['b'] };
    expect(optionLetter(item.options[1], 1)).toBe('b');
    expect(isCorrectOption(item, 1)).toBe(true);
    expect(isCorrectOption(item, 0)).toBe(false);
    expect(keyText(item)).toBe('b) drinks');
  });
});

describe('exercise structure', () => {
  it('lays out inline gaps', () => {
    expect(itemLayout({ q: 'watch → ___', answers: ['watches'] })).toMatchObject({ inline: true, gaps: 1 });
    expect(itemLayout({ q: 'Why?', answers: ['x'] })).toMatchObject({ inline: false });
  });
  it('maps numbered gaps of a text exercise', () => {
    const items = [{ n: 1, answers: ['a'] }, { n: 2, answers: ['b'] }];
    const t = parseTextGaps('Mia: (1) ___ and (2) ___.', items);
    expect(t.filter((x) => x.gap)).toEqual([{ gap: 1 }, { gap: 2 }]);
    expect(parseTextGaps('only ___', items)).toBeNull();
  });
  it('grades and tallies', () => {
    const ex = { kind: 'items', items: [{ n: 1, q: '___', answers: ['x'] }, { n: 2, q: '___', answers: ['y'] }] };
    const st = { vals: { 0: ['X'], 1: ['no'] }, picks: {}, manual: {}, self: {} };
    const marks = gradeExercise(ex, st);
    expect(marks).toEqual({ 0: true, 1: false });
    expect(tally(ex, { ...st, marks, manual: { 1: true } })).toEqual({ ok: 2, total: 2 });
    expect(isSelfCheck({ items: [{ answers: [] }] })).toBe(true);
  });
});

describe('progress in kv theory', () => {
  it('records scores, read and speaking done', () => {
    let th = { grammar: {}, speaking: {} };
    th = { ...th, ...setScore(th, 'l1', 'e1', 2, 3, 100) };
    expect(lessonProgress(th, 'l1').practice.e1).toEqual({ ok: 2, total: 3, at: 100 });
    th = { ...th, ...setRead(th, 'l1', true, 200) };
    expect(lessonProgress(th, 'l1')).toMatchObject({ read: 200 });
    expect(lessonProgress(th, 'l1').practice.e1.ok).toBe(2);
    th = { ...th, ...setSpeakingDone(th, 's1', true, 300) };
    expect(th.speaking.s1.done).toBe(300);
  });
});

describe('lists and order', () => {
  const lessons = [
    { id: 'b', n: 2, group: 'G2' }, { id: 'a', n: 1, group: 'G1' }, { id: 'c', n: 3, group: 'G1' },
  ];
  it('groups by number, neighbours, clock', () => {
    expect(groupLessons(lessons).map((g) => [g.title, g.items.map((l) => l.id)])).toEqual([['G1', ['a', 'c']], ['G2', ['b']]]);
    expect(neighbours(lessons, 'b')).toMatchObject({ prev: { id: 'a' }, next: { id: 'c' } });
    expect(formatClock(75)).toBe('1:15');
  });
  it('teaching order falls back to numeric order and finds next unread', () => {
    const stages = teachingOrder(null, lessons);
    expect(stages).toHaveLength(1);
    expect(nextToRead(stages, { grammar: { a: { read: 1 } } }).id).toBe('b');
  });
  it('teaching order from the document', () => {
    const doc = { sections: [{ title: 's', blocks: [
      { t: 'note', title: 'Этап 1. Основы', text: 'Цель' },
      { t: 'table', head: ['№ урока', 'Тема'], rows: [['2', 'x'], ['9', 'missing']] },
    ] }] };
    const stages = teachingOrder(doc, lessons);
    expect(stages[0].items.map((i) => i.lesson.id)).toEqual(['b']);
  });
});
