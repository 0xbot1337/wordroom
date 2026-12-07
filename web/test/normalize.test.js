import { describe, it, expect } from 'vitest';
import { normalize, matchAnswer, alternatives, audioKey, firstAlternative, diffChars } from '../src/lib/normalize.js';

describe('normalize', () => {
  it('lowercases, trims and collapses spaces', () => {
    expect(normalize('  Good   Night ')).toBe('good night');
  });

  it('maps ё to е and NFC-normalises', () => {
    expect(normalize('Ёлка')).toBe('елка');
    expect(normalize('é')).toBe(normalize('é'));
  });

  it('straightens curly quotes and dashes, unifies the ellipsis', () => {
    expect(normalize('o’clock')).toBe("o'clock");
    expect(normalize('«привет»')).toBe('"привет"');
    expect(normalize('T–shirt')).toBe('t-shirt');
    expect(normalize('I prefer … to …')).toBe(normalize('I prefer ... to ...'));
  });

  it('strips trailing punctuation', () => {
    expect(normalize('Hello!')).toBe('hello');
    expect(normalize('Mr.')).toBe('mr');
    expect(normalize('what?!  ')).toBe('what');
    expect(normalize('a.m.')).toBe('a.m');
  });

  it('handles empty values', () => {
    expect(normalize(null)).toBe('');
    expect(normalize(undefined)).toBe('');
    expect(normalize('   ')).toBe('');
  });
});

describe('alternatives', () => {
  it('splits on ; and , and adds the bare form without parentheses', () => {
    expect(alternatives('ты; вы')).toEqual(['ты', 'вы']);
    expect(alternatives('мир (вселенная), покой')).toEqual(['мир (вселенная)', 'мир', 'покой']);
  });

  it('accepts arrays', () => {
    expect(alternatives(['Colour', 'color'])).toEqual(['colour', 'color']);
  });
});

describe('matchAnswer', () => {
  it('accepts any alternative of the expected list', () => {
    expect(matchAnswer('вы', 'ты; вы')).toBe(true);
    expect(matchAnswer('ТЫ ', 'ты; вы')).toBe(true);
    expect(matchAnswer('он', 'ты; вы')).toBe(false);
  });

  it('accepts the whole list with any separator, and several typed alternatives', () => {
    expect(matchAnswer('ты, вы', 'ты; вы')).toBe(true);
    expect(matchAnswer('вы; ты', 'ты; вы')).toBe(true);
    expect(matchAnswer('ты, он', 'ты; вы')).toBe(false);
  });

  it('ignores ё/е, case, quotes and final punctuation', () => {
    expect(matchAnswer('елка', 'ёлка')).toBe(true);
    expect(matchAnswer("O'clock", 'o’clock')).toBe(true);
    expect(matchAnswer('Mr', 'Mr.')).toBe(true);
    expect(matchAnswer('Good night!', 'good night')).toBe(true);
  });

  it('accepts the parenthesis-free form', () => {
    expect(matchAnswer('мир', 'мир (вселенная)')).toBe(true);
  });

  it('accepts spelling variants', () => {
    expect(matchAnswer('color', 'colour', ['color'])).toBe(true);
    expect(matchAnswer('colr', 'colour', ['color'])).toBe(false);
  });

  it('rejects empty input', () => {
    expect(matchAnswer('', 'ты')).toBe(false);
    expect(matchAnswer('  ', 'ты')).toBe(false);
  });

  it('has no typo tolerance', () => {
    expect(matchAnswer('improv', 'improve')).toBe(false);
  });
});

describe('audioKey / firstAlternative', () => {
  it('builds the legacy byText key', () => {
    expect(audioKey('  O’Clock ')).toBe("o'clock");
    expect(audioKey('look   up')).toBe('look up');
  });

  it('returns the main alternative as written', () => {
    expect(firstAlternative('Привет; здравствуй')).toBe('Привет');
  });
});

describe('diffChars', () => {
  const join = (parts, type) => parts.filter((p) => p.type === type).map((p) => p.text).join('');

  it('marks missing and extra characters', () => {
    const d = diffChars('improv', 'improve');
    expect(join(d, 'same')).toBe('improv');
    expect(join(d, 'missing')).toBe('e');
    expect(join(d, 'extra')).toBe('');
  });

  it('marks a wrong letter as extra + missing', () => {
    const d = diffChars('recieve', 'receive');
    expect(d.map((p) => p.text).join('').length).toBeGreaterThanOrEqual(7);
    expect(d.some((p) => p.type === 'extra')).toBe(true);
    expect(d.some((p) => p.type === 'missing')).toBe(true);
  });

  it('is case-insensitive but does not treat different punctuation as equal', () => {
    expect(diffChars('Hello', 'hello').every((p) => p.type === 'same')).toBe(true);
    const d = diffChars('ice.cream', 'ice cream');
    expect(d.some((p) => p.type !== 'same')).toBe(true);
  });
});
