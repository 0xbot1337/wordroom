import { describe, expect, it } from 'vitest';
import { fromRussianKeys, typoHint, withoutFront } from '../src/lib/keyboard.js';
import { matchAnswer } from '../src/lib/normalize.js';
import { evaluate } from '../src/views/german/questions.js';

describe('typing help', () => {
  it('reads an answer typed with the Russian layout', () => {
    expect(fromRussianKeys('руддщ')).toBe('hello');
    expect(fromRussianKeys('Вщт\'е')).toBe("don't".replace("'", "'"));
    expect(fromRussianKeys('сat')).toBe('cat');
    expect(fromRussianKeys('cat')).toBe(null);
    expect(matchAnswer('руддщ', ['hello'])).toBe(true);
    expect(matchAnswer('руддщ', ['help'])).toBe(false);
    expect(matchAnswer('руддщ', ['привет', 'hello'])).toBe(false); // a Russian answer is expected: no guessing
    const q = { choices: [], answers: ['zeit'] };
    expect(evaluate(q, 'яуше').ok).toBe(true);
    expect(evaluate(q, 'нуше').ok).toBe(true);
  });
  it('names the slip without telling the answer', () => {
    const kind = (v, e, f) => typoHint(v, e, f)?.kind;
    expect(kind('freind', 'friend')).toBe('swap');
    expect(kind('acommodate', 'accommodate')).toBe('double');
    expect(kind('beginning', 'begining')).toBe('double');
    expect(kind('hpuse', 'house')).toBe('key');
    expect(kind('definately', 'definitely')).toBe('letter');
    expect(kind('goverment', 'government')).toBe('missing');
    expect(kind('ice cream', 'ice-cream')).toBe('space');
    expect(kind('go', 'went', ['go', 'goes'])).toBe('form');
    expect(kind('table', 'chair')).toBe(undefined);
    expect(withoutFront('to go', 'go')).toBe('go');
    expect(withoutFront('to go', 'to go')).toBe(null);
  });
});
