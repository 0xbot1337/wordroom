import { describe, it, expect } from 'vitest';
import {
  BANDS, buildBank, normalizeItems, bandCounts, estimate, information, pKnow, createYN, ynCurrent, ynAnswer, ynProgress,
  createMC, mcCurrent, mcAnswer, priorFrom, buildListening, buildResult, recommendDaily, toSettingsPlacement,
  correctedScore, roundVocab, firstMeaning, falseAlarm, GUESS, VARIANTS,
} from './scoring.js';

function rngFrom(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}
const LV = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const COUNTS = { A1: 1000, A2: 1200, B1: 2400, B2: 3500, C1: 3400, C2: 9200 };

/** Synthetic data: 12 bands × 40 words with d spread inside the band, 120 pseudowords. */
export function makeData({ perBand = 40, withD = true } = {}) {
  const items = [];
  for (let b = 0; b < BANDS; b++) {
    for (let i = 0; i < perBand; i++) {
      const it = {
        id: `${LV[b >> 1]}:w${b}x${i}`, en: `wd${b}x${i}`, level: LV[b >> 1], rank: (b % 2) * perBand + i + 1,
        ru: `перевод ${b}-${i}; ещё`, distractors: [`л1-${b}-${i}`, `л2-${b}-${i}`, `л3-${b}-${i}`],
      };
      if (withD) it.d = b + (i + 0.5) / perBand;
      items.push(it);
    }
  }
  return { items, pseudo: Array.from({ length: 120 }, (_, i) => `blorp${i}`) };
}

/** A simulated learner of known ability. */
function learner(theta, rng, { fa = 0.08 } = {}) {
  return {
    yes: (item) => (item.kind === 'pseudo' ? rng() < fa : rng() < fa + (1 - fa) * pKnow(theta, item.d)),
    mc: (q) => rng() < GUESS + (1 - GUESS) * pKnow(theta, q.d),
  };
}

function runTest(data, theta, variant, seed) {
  const rng = rngFrom(seed);
  const bank = buildBank(data);
  const who = learner(theta, rng);
  let yn = createYN(bank, { variant, rng });
  while (!yn.done) yn = ynAnswer(yn, bank, who.yes(ynCurrent(yn)), rng);
  const cfg = VARIANTS[variant].mc;
  let mc = createMC(bank.mcPool, { prior: priorFrom(yn), ...cfg, exclude: yn.usedIds, rng });
  while (!mc.done) mc = mcAnswer(mc, who.mc(mcCurrent(mc)), rng);
  return { yn, mc, bank, result: buildResult({ yn, mc, counts: bandCounts({ counts: COUNTS }), variant }) };
}

describe('Rasch helpers', () => {
  it('information peaks near the item difficulty', () => {
    expect(information(5, 5)).toBeGreaterThan(information(5, 8));
    expect(information(5, 5)).toBeGreaterThan(information(5, 2));
  });
  it('estimate moves with the evidence and shrinks the SE', () => {
    const none = estimate([]);
    const ok = estimate(Array.from({ length: 12 }, (_, i) => ({ d: 6 + (i % 3), ok: true, c: GUESS })));
    const bad = estimate(Array.from({ length: 12 }, (_, i) => ({ d: 6 + (i % 3), ok: false, c: GUESS })));
    expect(ok.theta).toBeGreaterThan(none.theta);
    expect(bad.theta).toBeLessThan(none.theta);
    expect(ok.se).toBeLessThan(none.se);
  });
});

describe('item normalisation', () => {
  it('uses d, then fine, then rank inside the level, then the level middle', () => {
    const rows = normalizeItems([
      { en: 'a', level: 'B1', d: 4.2 },
      { en: 'b', level: 'B1', fine: 'B2+' },
      { en: 'c', level: 'B1', rank: 5 },
      { en: 'd', level: 'B1', rank: 50 },
      { en: 'e', level: 'C1' },
    ]);
    expect(rows.map((r) => r.band)).toEqual([4, 7, 4, 5, 9]);
    expect(rows[0].fine).toBe('B1');
    expect(rows[1].d).toBe(7.5);
  });
  it("works with today's level-only placement items (two bands per level)", () => {
    const bank = buildBank(makeData({ withD: false }));
    expect(bank.byBand.every((b) => b.length === 40)).toBe(true);
    expect(bank.mcPool).toHaveLength(480);
  });
  it('drops pseudowords equal to real words and keeps extra items with distractors only', () => {
    const bank = buildBank({
      items: [{ id: 'A1:a', en: 'cat', level: 'A1', ru: 'кот', distractors: ['а', 'б', 'в'] }],
      pseudo: ['cat', 'blorp'],
      colloc: [{ id: 'c:x', en: 'make a decision', ru: 'принять решение', level: 'B1', distractors: ['а', 'б', 'в'] }, { id: 'c:y', en: 'bad', level: 'B1' }],
    });
    expect(bank.pseudo).toEqual(['blorp']);
    expect(bank.extra.map((e) => e.id)).toEqual(['c:x']);
    expect(bank.extra[0].kind).toBe('colloc');
  });
  it('band counts come from counts.fine or half a level', () => {
    expect(bandCounts({ counts: { A1: 1000 } })[0]).toBe(500);
    expect(bandCounts({ counts: { fine: { A1: 300, 'A1+': 700 } } }).slice(0, 2)).toEqual([300, 700]);
  });
  it('samples each word once and requires three distinct distractors', () => {
    const item = makeData().items[0];
    const other = { ...item, id: 'B1:other', en: 'other', distractors: ['дом', 'ДОМ', 'лес'] };
    const bank = buildBank({
      items: [item, { ...item }, { ...item, id: 'duplicate', en: item.en.toUpperCase() }, other],
      pseudo: ['blorp', ' BLORP ', item.en, ' '],
    });
    expect(bank.items.map((it) => it.id)).toEqual([item.id, other.id]);
    expect(bank.mcPool.map((it) => it.id)).toEqual([item.id]);
    expect(bank.pseudo).toEqual(['blorp']);
  });
});

describe('yes/no stage', () => {
  it('has about 25 % pseudowords and moves to the band of the estimate', () => {
    const bank = buildBank(makeData());
    const rng = rngFrom(4);
    let s = createYN(bank, { variant: 'full', rng });
    expect(s.queue.filter((x) => x.kind === 'pseudo')).toHaveLength(2);
    expect(s.queue.filter((x) => x.kind === 'word').every((x) => x.band === 4)).toBe(true);
    while (!s.done) s = ynAnswer(s, bank, ynCurrent(s).kind === 'word', rng); // knows everything, no false alarms
    expect(s.bands[s.bands.length - 1]).toBeGreaterThan(8);
    expect(new Set(s.answers.map((a) => a.en)).size).toBe(s.answers.length);
    expect(ynProgress(s).total).toBe(s.answers.length);
    const pseudoShare = s.answers.filter((a) => a.kind === 'pseudo').length / s.answers.length;
    expect(pseudoShare).toBeGreaterThan(0.2);
    expect(pseudoShare).toBeLessThan(0.3);
  });
  it('quick variant is about 30 items', () => {
    const bank = buildBank(makeData());
    const rng = rngFrom(2);
    let s = createYN(bank, { variant: 'quick', rng });
    while (!s.done) s = ynAnswer(s, bank, true, rng);
    expect(s.answers.length).toBe(28);
  });
  it('false alarms are smoothed and corrected scores clamp', () => {
    expect(falseAlarm([])).toBeLessThan(0.15);
    expect(correctedScore(0.9, 0.5)).toBeCloseTo(0.8);
    expect(correctedScore(0.3, 0.5)).toBe(0);
    expect(correctedScore(1, 1)).toBe(0);
  });
  it('a learner who says «знаю» to everything gets a warning and low confidence', () => {
    const bank = buildBank(makeData());
    const rng = rngFrom(8);
    let yn = createYN(bank, { variant: 'full', rng });
    while (!yn.done) yn = ynAnswer(yn, bank, true, rng);
    const r = buildResult({ yn, counts: bandCounts({}), variant: 'full' });
    expect(r.warn).toBe(true);
    expect(r.confidence).toBe('low');
  });
});

describe.each(['quick', 'full'])('%s evidence checks', (variant) => {
  const bank = buildBank(makeData());
  const counts = bandCounts({ counts: COUNTS });
  function run(yes, correct) {
    const rng = rngFrom(41);
    let yn = createYN(bank, { variant, rng });
    while (!yn.done) yn = ynAnswer(yn, bank, yes(ynCurrent(yn)), rng);
    let mc = createMC(bank.mcPool, { prior: priorFrom(yn), ...VARIANTS[variant].mc, exclude: yn.usedIds, rng });
    while (!mc.done) mc = mcAnswer(mc, correct(mcCurrent(mc), mc.answers.length), rng);
    return { yn, mc, counts };
  }
  function rejected(input, reason) {
    const result = buildResult(input);
    expect(result).toMatchObject({
      sufficient: false, reason, confidence: 'low', warn: true, size: null, level: null,
      fine: null, band: null, range: null, bands: [], d: null,
    });
    const previous = { level: 'A2', history: [{ at: 123 }] };
    expect(toSettingsPlacement(result, 456, previous)).toBe(previous);
    expect(toSettingsPlacement(result)).toBeNull();
  }
  const real = (q) => q.kind === 'word';
  const consistent = () => run((q) => real(q) && q.d < 6, (q) => q.d < 6);
  it('withholds a number for all no, all yes with guesses and opposing stages', () => {
    rejected(run(() => false, () => false), 'unconfirmed');
    rejected(run(() => true, (_, i) => i % 4 === 0), 'falseAlarms');
    rejected(run(() => false, () => true), 'conflict');
    rejected(run(real, () => false), 'conflict');
  });
  it('rejects repeated, incomplete or missing evidence even with a narrow model spread', () => {
    const input = consistent();
    const { yn, mc } = input;
    expect(buildResult(input).sufficient).toBe(true);
    rejected({ ...input, yn: { ...yn, answers: yn.answers.slice(0, 3) } }, 'sample');
    rejected({ ...input, mc: { ...mc, answers: mc.answers.slice(0, 1) } }, 'sample');
    rejected({ ...input, mc: { ...mc, answers: mc.answers.map((a) => ({ ...a, id: 'same' })) } }, 'sample');
    rejected({ ...input, mc: { ...mc, done: false } }, 'sample');
    rejected({ ...input, counts: [] }, 'sample');
    rejected({ ...input, mc: { ...mc, se: 0.8 } }, 'spread');
  });
  it('rejects a reversed difficulty pattern within one stage', () => {
    const input = consistent();
    const answers = input.yn.answers.map((a) => real(a) ? { ...a, d: a.yes ? 9 : 2 } : a);
    rejected({ ...input, yn: { ...input.yn, answers } }, 'conflict');
  });
  it('rejects one in four false recognitions even with strong meaning checks', () => {
    const input = consistent();
    const words = input.yn.answers.filter(real);
    const pseudo = Array.from({ length: variant === 'quick' ? 8 : 12 }, (_, i) => ({
      kind: 'pseudo', en: 'p' + i, yes: i % 4 === 0,
    }));
    rejected({ ...input, yn: { ...input.yn, answers: [...words, ...pseudo] } }, 'falseAlarms');
  });
});

describe('simulated learners are recovered', () => {
  const abilities = [1.5, 3.5, 5.5, 7.5, 9.5, 11];
  for (const variant of ['full', 'quick']) {
    it(`${variant}: mean error and per-learner error stay small`, () => {
      const data = makeData();
      const tolMean = variant === 'full' ? 0.6 : 1.0;
      const tolMax = variant === 'full' ? 1.4 : 2.2;
      let total = 0;
      let n = 0;
      for (const theta of abilities) {
        for (let seed = 1; seed <= 8; seed++) {
          const { result } = runTest(data, theta, variant, seed * 31 + Math.round(theta * 7));
          const err = Math.abs(result.theta - theta);
          expect(err).toBeLessThan(tolMax);
          total += err;
          n++;
        }
      }
      expect(total / n).toBeLessThan(tolMean);
    });
  }
  it('full test ends within the item limit with a useful precision', () => {
    const { mc, result } = runTest(makeData(), 6.5, 'full', 77);
    expect(mc.answers.length).toBeLessThanOrEqual(VARIANTS.full.mc.max);
    expect(result.se).toBeLessThan(0.7);
    expect(result.fine).toBe('B2');
  });
  it('vocabulary size grows with ability and the range contains the point estimate', () => {
    const data = makeData();
    const sizes = [2, 5, 8, 10.5].map((t) => runTest(data, t, 'full', 5).result);
    for (let i = 1; i < sizes.length; i++) expect(sizes[i].size).toBeGreaterThan(sizes[i - 1].size);
    for (const r of sizes) {
      expect(r.range[0]).toBeLessThanOrEqual(r.size);
      expect(r.range[1]).toBeGreaterThanOrEqual(r.size);
      expect(r.bands).toHaveLength(12);
    }
  });
  it('meaning checks choose informative items (close to the estimate)', () => {
    const bank = buildBank(makeData());
    const mc = createMC(bank.mcPool, { prior: { mean: 8, sd: 1 }, min: 5, max: 8, seStop: 0.1, rng: rngFrom(3) });
    expect(Math.abs(mcCurrent(mc).d - 8)).toBeLessThan(1.5);
  });
});

describe('listening and results', () => {
  it('builds 4-option listening questions near the ability', () => {
    const bank = buildBank(makeData());
    // synthetic words contain digits: use a bank of plain words
    bank.items = bank.items.map((it, i) => ({ ...it, en: `word${'abcdefghij'[i % 10]}${'klmnopqrst'[(i >> 3) % 10]}${'uvwxyzabcd'[(i >> 6) % 10]}` }));
    const qs = buildListening(bank, 6, 6, { rng: rngFrom(3) });
    expect(qs).toHaveLength(6);
    for (const q of qs) {
      expect(q.options).toHaveLength(4);
      expect(q.options[q.answer]).toBe(q.en);
      expect(Math.abs(q.d - 6)).toBeLessThanOrEqual(1.6);
    }
  });
  it('recommendations and stored placement', () => {
    expect(recommendDaily(0).content).toEqual(['words']);
    expect(recommendDaily(6).content).toContain('colloc');
    const { result } = runTest(makeData(), 6.5, 'full', 9);
    let prev = toSettingsPlacement(result, 1000, null);
    for (let i = 0; i < 12; i++) prev = toSettingsPlacement(result, 2000 + i, prev);
    expect(prev.history).toHaveLength(10);
    expect(prev.history[0].at).toBe(2011);
    expect(prev).toMatchObject({ variant: 'full', fine: result.fine, level: result.level, vocab: result.size });
    expect(prev.bands).toHaveLength(12);
  });
  it('small helpers', () => {
    expect(roundVocab(4567)).toBe(4600);
    expect(roundVocab(437)).toBe(440);
    expect(firstMeaning('улучшать; улучшаться')).toBe('улучшать');
  });
});
