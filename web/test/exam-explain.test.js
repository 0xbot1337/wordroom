import { describe, expect, it } from 'vitest';
import { plainOf, proofOf, sentenceOf, wordParts } from '../src/views/exams/prep/explain.js';

describe('explanation of a task', () => {
  it('cuts a word the way it was made', () => {
    expect(wordParts('CONNECT', 'connections')).toMatchObject({ stem: 'connect', suffix: 'ions', part: 'noun', changes: [] });
    expect(wordParts('HAPPY', 'unhappily')).toMatchObject({ prefix: 'un', suffix: 'ly', part: 'adv', negative: true });
    expect(wordParts('HAPPY', 'unhappily').changes[0]).toContain('стала');
    expect(wordParts('CREATE', 'creative').changes[0]).toContain('выпала');
    expect(wordParts('USE', 'useless')).toMatchObject({ stem: 'use', negative: true });
    expect(wordParts('GO', 'went')).toBeNull();
  });
  it('builds the whole sentence and marks the change', () => {
    expect(plainOf(sentenceOf({ type: 'choice', q: 'I ___ tea.', options: ['likes', 'like'], answer: 1 }))).toBe('I like tea.');
    expect(plainOf(sentenceOf({ type: 'choice', q: 'I go to ___ bed.', options: ['a', '–'], answer: 1 }))).toBe('I go to bed.');
    expect(plainOf(sentenceOf({ type: 'error', parts: ['He', 'go', 'home.'], answer: 1, fix: 'goes' }))).toBe('He goes home.');
    expect(plainOf(sentenceOf({ type: 'write', q: 'He was been late.', answers: ['been'] }, null, 'b9-b18'))).toBe('He was late.');
    expect(plainOf(sentenceOf({ type: 'write', q: 'Пропуск (2): образуй слово от ACT.', answers: ['action'] }, { text: 'We saw it. It was an (2) ___ (ACT) film. Good.' }))).toBe('It was an action film.');
  });
  it('finds the proof in the text and never invents one', () => {
    const passage = { text: 'Tom left.\n\nThe old mill stands behind the field. It is red.' };
    expect(proofOf({ why: 'В тексте: **stands behind the field**.' }, passage)).toMatchObject({ paragraph: 2, quote: 'stands behind the field' });
    expect(proofOf({ why: 'В тексте: **in front of the house**.' }, passage)).toBeNull();
  });
});
