// Collocations as a study collection: adapter, gap sentences, distractors; and the «Микс» practice rotation.
import { describe, it, expect } from 'vitest';
import { adaptColloc, collocCloze, collocRows, makeCollection } from '../src/study/adapters.js';
import { hasSentence, buildCloze } from '../src/study/cloze.js';
import { buildOptions } from '../src/study/distractors.js';
import { assignMixSteps, createPracticeSession, MIX_ROTATION, toSession } from '../src/study/engine.js';
import { seededRng } from '../src/lib/session.js';

const ROW = {
  id: 'c:make-a-decision', en: 'make a decision', ru: 'принять решение', head: 'A2:decision', level: 'B1', fine: 'B1+',
  pattern: 'verb+noun', ex: 'She made a decision quickly.', exRu: 'Она быстро приняла решение.', n: 42,
};
const PATTERNS = { 'verb+noun': 'глагол + существительное' };

describe('collocCloze', () => {
  it('blanks the whole collocation, in any inflected form', () => {
    expect(collocCloze('make a decision', 'She made a decision quickly.')).toEqual({ parts: ['She ', ' quickly.'], answer: 'made a decision', split: false });
    expect(collocCloze('heavy rain', 'We had heavy rain all day.')).toMatchObject({ parts: ['We had ', ' all day.'], answer: 'heavy rain' });
    expect(collocCloze('take a break', 'Let us take a break.')).toMatchObject({ answer: 'take a break' });
    expect(collocCloze('keep a secret', 'He keeps a secret.')).toMatchObject({ answer: 'keeps a secret' });
  });

  it('allows one extra word inside («make a difficult decision») and wildcards', () => {
    expect(collocCloze('make a decision', 'I made a difficult decision.')).toMatchObject({ answer: 'made a difficult decision' });
    expect(collocCloze('look after sb', 'She looks after children.')).toMatchObject({ answer: 'looks after children' });
  });

  it('does not match inside other words and returns null without a match', () => {
    expect(collocCloze('make a decision', 'It is a decision to make.')).toBeNull();
    expect(collocCloze('heavy rain', 'Heavy rainfall is expected.')).toBeNull();
    expect(collocCloze('heavy rain', '')).toBeNull();
  });
});

describe('collocRows / adaptColloc', () => {
  it('reads the rows by the file fields and tolerates a missing file', () => {
    const fields = ['id', 'en', 'ru', 'head', 'level', 'fine', 'pattern', 'ex', 'exRu', 'n'];
    const { rows, patterns } = collocRows({ fields, rows: [Object.values(ROW), ['', '', '']], patterns: PATTERNS });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: 'c:make-a-decision', head: 'A2:decision', n: 42 });
    expect(patterns).toEqual(PATTERNS);
    expect(collocRows(null)).toEqual({ rows: [], patterns: {} });
  });

  it('is a StudyItem of the colloc collection with a gap sentence and a link to the head word', async () => {
    const it = adaptColloc(ROW, { patterns: PATTERNS });
    expect(it).toMatchObject({
      key: 'colloc:c:make-a-decision', collection: 'colloc', en: 'make a decision', ru: 'принять решение',
      level: 'B1', fine: 'B1+', band: 'verb+noun', headId: 'A2:decision', tag: 'глагол + существительное',
    });
    expect(hasSentence(it)).toBe(true);
    const cloze = buildCloze(it);
    expect(cloze.answer).toBe('made a decision');
    // the details keep the authored gap, so the sentence step works from them as well
    const d = await it.details();
    expect(d.headId).toBe('A2:decision');
    expect(buildCloze(it, { details: d }).answer).toBe('made a decision');
  });

  it('without an example there is no sentence step', () => {
    expect(hasSentence(adaptColloc({ ...ROW, ex: '', exRu: '' }))).toBe(false);
  });

  it('choice distractors come from collocations of the same pattern first', () => {
    const mk = (id, en, ru, pattern) => adaptColloc({ ...ROW, id: `c:${id}`, en, ru, pattern, ex: '' });
    const answer = mk('a', 'make a decision', 'принять решение', 'verb+noun');
    const pool = [
      answer,
      mk('b', 'take a risk', 'рисковать', 'verb+noun'),
      mk('c', 'pay attention', 'обращать внимание', 'verb+noun'),
      mk('d', 'heavy rain', 'сильный дождь', 'adj+noun'),
      mk('e', 'strong tea', 'крепкий чай', 'adj+noun'),
    ];
    const opts = buildOptions(answer, pool, { rng: seededRng(3) });
    expect(opts).toHaveLength(4);
    const wrong = opts.filter((o) => !o.correct).map((o) => o.item.pattern);
    expect(wrong.slice().sort()).toEqual(['adj+noun', 'verb+noun', 'verb+noun']);
    // two of three distractors share the pattern: «verb+noun» ones are taken before the others
    expect(buildOptions(answer, pool.slice(0, 3), { rng: seededRng(1) })).toHaveLength(3);
    expect(makeCollection(pool).get('colloc:c:b').en).toBe('take a risk');
  });
});

describe('«Микс»', () => {
  const entries = Array.from({ length: 7 }, (_, i) => ({ c: 'words', id: `w${i}`, key: `words:w${i}`, kind: 'review', step: 'recognition' }));

  it('rotates card → choice → typing → sentence → listening', () => {
    const out = assignMixSteps(entries.slice(0, 5), () => ({ hasSentence: true, hasAudio: true }));
    expect(out.map((e) => e.step)).toEqual(MIX_ROTATION);
    expect(assignMixSteps(entries, () => ({ hasSentence: true, hasAudio: true })).map((e) => e.step)[5]).toBe('card');
  });

  it('skips steps an item cannot do: no sentence without a gap sentence, no listening without audio', () => {
    const out = assignMixSteps(entries, () => ({ hasSentence: false, hasAudio: false }));
    expect(out.every((e) => e.step !== 'sentence' && e.step !== 'listening')).toBe(true);
    expect(new Set(out.map((e) => e.step))).toEqual(new Set(['card', 'recognition', 'recall']));
    const noAudio = assignMixSteps(entries, () => ({ hasSentence: true, hasAudio: false }));
    expect(noAudio.some((e) => e.step === 'sentence')).toBe(true);
    expect(noAudio.some((e) => e.step === 'listening')).toBe(false);
  });

  it('a practice run in mix mode gives each item its own exercise', () => {
    const keys = ['words:a', 'words:b', 'words:c'];
    const s = createPracticeSession(keys, { exercise: 'mix', rng: seededRng(2), info: () => ({ hasSentence: true, hasAudio: true }) });
    expect(s.queue.map((e) => e.step)).toEqual(['card', 'recognition', 'recall']);
    const t = toSession(keys, { exercise: 'mix', rng: seededRng(2), info: () => ({ hasSentence: false, hasAudio: true }) });
    expect(t.queue.map((e) => e.step)).toEqual(['card', 'recognition', 'recall']);
  });
});
