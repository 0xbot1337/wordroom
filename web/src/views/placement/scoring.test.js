import { describe, it, expect } from 'vitest';
import {
  LEVELS, createTest, currentItem, answerItem, stageProgress, buildVerification, scoreTest,
  correctedScore, roundVocab, firstMeaning, knownBelow, toSettingsPlacement, falseAlarmRate,
} from './scoring.js';

function rngFrom(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

function fakeData({ perLevel = 40, pseudo = 60 } = {}) {
  const items = [];
  for (const level of LEVELS) {
    for (let i = 0; i < perLevel; i++) {
      items.push({ id: `${level}:w${i}`, en: `${level.toLowerCase()}word${i}`, level, rank: i, ru: `перевод ${level} ${i}; второе`, distractors: [`ложь ${level} ${i}a`, `ложь ${level} ${i}b`, `ложь ${level} ${i}c`] });
    }
  }
  return { items, pseudo: Array.from({ length: pseudo }, (_, i) => `blick${i}`) };
}

const counts = { A1: 1000, A2: 1200, B1: 2400, B2: 3500, C1: 3400, C2: 9000 };

/** Runs stage 1 answering with `knows(item)`. */
function run(state, knows) {
  let s = state;
  let guard = 0;
  while (currentItem(s) && guard++ < 500) s = answerItem(s, knows(currentItem(s)));
  return s;
}

describe('placement scoring helpers', () => {
  it('corrects for false alarms', () => {
    expect(correctedScore(0.8, 0)).toBeCloseTo(0.8);
    expect(correctedScore(0.8, 0.5)).toBeCloseTo(0.6);
    expect(correctedScore(0.3, 0.5)).toBe(0);
    expect(correctedScore(1, 1)).toBe(0);
  });
  it('rounds the vocabulary estimate', () => {
    expect(roundVocab(3437)).toBe(3400);
    expect(roundVocab(3451)).toBe(3500);
    expect(roundVocab(437)).toBe(440);
    expect(roundVocab(-5)).toBe(0);
  });
  it('takes the first meaning', () => {
    expect(firstMeaning('улучшать; улучшаться')).toBe('улучшать');
    expect(firstMeaning(undefined)).toBe('');
  });
});

describe('stage 1', () => {
  it('builds 10 words per level plus 12 pseudo-words, blocks in level order', () => {
    const s = createTest(fakeData(), { rng: rngFrom(3) });
    expect(s.blocks.map((b) => b.level)).toEqual(LEVELS);
    const all = s.blocks.flatMap((b) => b.items);
    expect(all.filter((i) => i.kind === 'word')).toHaveLength(60);
    expect(all.filter((i) => i.kind === 'pseudo')).toHaveLength(12);
    for (const b of s.blocks) {
      expect(b.items.filter((i) => i.kind === 'word').every((i) => i.level === b.level)).toBe(true);
      expect(b.items.filter((i) => i.kind === 'pseudo')).toHaveLength(2);
    }
    expect(new Set(all.map((i) => i.en)).size).toBe(72);
    expect(stageProgress(s)).toEqual({ done: 0, total: 72 });
  });

  it('drops pseudo-words that are real headwords and words without a translation', () => {
    const data = fakeData({ perLevel: 12, pseudo: 3 });
    data.pseudo.push('a1word0');
    data.items.push({ id: 'A1:empty', en: 'empty', level: 'A1', ru: '', distractors: ['a', 'b', 'c'] });
    const s = createTest(data, { rng: rngFrom(5), pseudo: 10 });
    const all = s.blocks.flatMap((b) => b.items);
    expect(all.filter((i) => i.kind === 'pseudo').map((i) => i.en)).not.toContain('a1word0');
    expect(all.some((i) => i.id === 'A1:empty')).toBe(false);
  });

  it('runs every level for a strong learner', () => {
    const s = run(createTest(fakeData(), { rng: rngFrom(7) }), (it) => it.kind === 'word');
    expect(s.done).toBe(true);
    expect(s.stoppedAfter).toBeNull();
    expect(s.answers).toHaveLength(72);
  });

  it('stops after two consecutive levels below 30 %', () => {
    const knows = (it) => it.kind === 'word' && (it.level === 'A1' || it.level === 'A2');
    const s = run(createTest(fakeData(), { rng: rngFrom(11) }), knows);
    expect(s.done).toBe(true);
    expect(s.stoppedAfter).toBe('B2');
    const levelsSeen = new Set(s.answers.filter((a) => a.kind === 'word').map((a) => a.level));
    expect([...levelsSeen]).toEqual(['A1', 'A2', 'B1', 'B2']);
    expect(stageProgress(s)).toEqual({ done: s.answers.length, total: s.answers.length });
  });

  it('does not stop on a single weak level', () => {
    const knows = (it) => it.kind === 'word' && it.level !== 'B1';
    const s = run(createTest(fakeData(), { rng: rngFrom(13) }), knows);
    expect(s.stoppedAfter).toBeNull();
    expect(s.answers).toHaveLength(72);
  });
});

describe('stage 2 and result', () => {
  it('verifies up to 3 «знаю» words per level with 4 options', () => {
    const data = fakeData();
    const s = run(createTest(data, { rng: rngFrom(17) }), (it) => it.kind === 'word');
    const v = buildVerification(s, data, { rng: rngFrom(19) });
    expect(v).toHaveLength(18);
    for (const q of v) {
      expect(q.options).toHaveLength(4);
      expect(q.options[q.answer]).toMatch(/^перевод /);
      expect(q.options[q.answer]).not.toContain(';');
      expect(s.answers.find((a) => a.id === q.id).yes).toBe(true);
    }
  });

  it('places a B1 learner and estimates the vocabulary', () => {
    const data = fakeData();
    const knows = (it) => it.kind === 'word' && ['A1', 'A2', 'B1'].includes(it.level);
    const s = run(createTest(data, { rng: rngFrom(23) }), knows);
    const v = buildVerification(s, data, { rng: rngFrom(29) });
    const checks = v.map((q) => ({ id: q.id, level: q.level, correct: true }));
    const r = scoreTest(s, checks, counts);
    expect(r.level).toBe('B1');
    expect(r.placed).toBe(true);
    expect(r.fa).toBe(0);
    expect(r.warn).toBe(false);
    expect(r.vocab).toBe(1000 + 1200 + 2400);
    expect(r.vocabRounded).toBe(4600);
    expect(r.levels.find((l) => l.level === 'C2').skipped).toBe(true);
    expect(r.knownIds).toHaveLength(9);
    expect(knownBelow(r, 'B1').map((k) => k.level)).toEqual(expect.not.arrayContaining(['B1']));
    expect(knownBelow(r, 'B1')).toHaveLength(6);
    const saved = toSettingsPlacement(r, '2026-12-08');
    expect(saved).toEqual({ level: 'B1', vocab: 4600, date: '2026-12-08', scores: { A1: 1, A2: 1, B1: 1, B2: 0, C1: 0, C2: 0 } });
  });

  it('multiplies by the verification accuracy', () => {
    const data = fakeData();
    const s = run(createTest(data, { rng: rngFrom(31) }), (it) => it.kind === 'word');
    const v = buildVerification(s, data, { rng: rngFrom(37) });
    // B2 and above: only 1 of 3 checks right → 1/3 ≈ 0.33 → below the pass mark.
    const checks = v.map((q) => {
      const i = v.filter((x) => x.level === q.level).indexOf(q);
      return { id: q.id, level: q.level, correct: ['A1', 'A2', 'B1'].includes(q.level) || i === 0 };
    });
    const r = scoreTest(s, checks, counts);
    expect(r.levels.find((l) => l.level === 'B2').score).toBeCloseTo(1 / 3);
    expect(r.level).toBe('B1');
    expect(r.knownIds.filter((k) => k.level === 'C2')).toHaveLength(1);
  });

  it('applies the false-alarm correction and warns above 25 %', () => {
    const data = fakeData();
    let n = 0;
    // Says «знаю» to every real word up to B2 and to half of the pseudo-words.
    const knows = (it) => (it.kind === 'pseudo' ? n++ % 2 === 0 : ['A1', 'A2', 'B1', 'B2'].includes(it.level));
    const s = run(createTest(data, { rng: rngFrom(41) }), knows);
    const r = scoreTest(s, [], counts);
    expect(r.fa).toBeCloseTo(falseAlarmRate(s.answers));
    expect(r.fa).toBeGreaterThan(0.25);
    expect(r.warn).toBe(true);
    const a1 = r.levels.find((l) => l.level === 'A1');
    expect(a1.hit).toBe(1);
    expect(a1.score).toBe(1);
    expect(r.levels.find((l) => l.level === 'C1').score).toBe(0);
  });

  it('requires lower levels to be at least 50 %', () => {
    // A1 weak (40 %), A2–B1 strong: B1 must not be the result because A1 < 0.5.
    const state = { answers: [], opts: {} };
    const push = (level, yes, total) => {
      for (let i = 0; i < total; i++) state.answers.push({ kind: 'word', id: `${level}:${i}`, level, yes: i < yes });
    };
    push('A1', 4, 10);
    push('A2', 9, 10);
    push('B1', 9, 10);
    const r = scoreTest(state, [], counts);
    expect(r.placed).toBe(false);
    expect(r.level).toBe('A1');
    state.answers = state.answers.map((a) => (a.level === 'A1' && a.id === 'A1:4' ? { ...a, yes: true } : a));
    const r2 = scoreTest(state, [], counts);
    expect(r2.level).toBe('B1');
  });

  it('handles an empty test', () => {
    const s = createTest({ items: [], pseudo: [] });
    expect(s.done).toBe(true);
    expect(currentItem(s)).toBeNull();
    const r = scoreTest(s, [], counts);
    expect(r).toMatchObject({ level: 'A1', placed: false, vocab: 0, warn: false });
  });
});
