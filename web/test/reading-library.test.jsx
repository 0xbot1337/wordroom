// The reading library: results of two devices, the shelf, the sentence of a word, the checker of the texts.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { mergeReading, resultOf, withResult } from '../src/views/reading/results.js';
import { minutesOf, sentenceWith } from '../src/views/reading/library.js';
import { Shelf } from '../src/views/reading/Shelf.jsx';
import { applyRemote, defaultTheory, theory } from '../src/lib/store.js';
import { above, checkText } from '../../pipeline/src/reading.js';

const root = document.createElement('div');
afterEach(() => { render(null, root); theory.value = defaultTheory(); });

describe('results', () => {
  it('the later attempt stays, broken values are dropped', () => {
    expect(mergeReading({ a: [3, 5, 10], b: [1, 5, 7] }, { a: [5, 5, 20], b: [4, 5, 2], c: 'x', d: [6, 5, 1] })).toEqual({ a: [5, 5, 20], b: [1, 5, 7] });
    expect(mergeReading(undefined, null)).toEqual({});
    expect(withResult({ reading: { a: [1, 5, 1] } }, 'b', 4, 5, 9)).toEqual({ reading: { a: [1, 5, 1], b: [4, 5, 9] } });
    expect(resultOf({ reading: { a: [1] } }, 'a')).toBe(null);
  });
  it('a device that comes back does not erase what was read on another', () => {
    theory.value = { ...defaultTheory(), reading: { a: [3, 5, 10] }, updatedAt: 100 };
    applyRemote({ key: 'theory', value: { grammar: {}, reading: { b: [5, 5, 50] } }, updatedAt: 200 });
    expect(theory.value.reading).toEqual({ a: [3, 5, 10], b: [5, 5, 50] });
    applyRemote({ key: 'theory', value: { grammar: {}, reading: { c: [2, 5, 5] } }, updatedAt: 1 });
    expect(Object.keys(theory.value.reading).sort()).toEqual(['a', 'b', 'c']);
  });
});

describe('shelf', () => {
  const text = (id, level, more = {}) => ({ id, level, title: `Title ${id}`, words: 120, questions: 5, topic: 'food', kind: 'story', about: 'Коротко о тексте.', ...more });
  const shelf = { data: { texts: [text('a1-x', 'A1'), text('a1-y', 'A1'), text('b1-z', 'B1')] } };
  it('shows a level, puts unread texts first and opens a text', async () => {
    theory.value = { ...defaultTheory(), reading: { 'a1-x': [4, 5, 1] } };
    const open = vi.fn();
    await act(() => render(<Shelf shelf={shelf} level="A1" onLevel={() => {}} onOpen={open} />, root));
    const cards = [...root.querySelectorAll('.shelf__card')];
    expect(cards.map((c) => c.querySelector('strong').textContent)).toEqual(['Title a1-y', 'Title a1-x']);
    expect(cards[1].textContent).toContain('верно 4 из 5');
    expect(root.textContent).toContain('2 текста, прочитано 1');
    cards[0].click();
    expect(open).toHaveBeenCalledWith('a1-y');
  });
  it('says so when a level has no texts, and counts the time of a text by its level', async () => {
    await act(() => render(<Shelf shelf={shelf} level="C2" onLevel={() => {}} onOpen={() => {}} />, root));
    expect(root.textContent).toContain('Текстов этого уровня пока нет');
    expect(minutesOf(text('a', 'A1'))).toBe(2);
  });
});

it('finds the sentence of a word, also in another form', () => {
  const p = ['We forgot the bag. Then Tom carried it home!', 'No one was angry.'];
  expect(sentenceWith(p, 'carry')).toBe('Then Tom carried it home!');
  expect(sentenceWith(p, 'angry')).toBe('No one was angry.');
  expect(sentenceWith(p, 'car')).toBe('Then Tom carried it home!');
  expect(sentenceWith(p, 'train')).toBe('');
});

it('the checker sees words above the level and evidence that is not in the text', () => {
  const t = {
    id: 'a1-lunch', level: 'A1', topic: 'food', kind: 'story', title: 'Lunch', about: 'Обед в парке.',
    paragraphs: ['Nina and Ben eat lunch in the park. It is meticulous.', 'They don’t like Tom’s cheese, but they are happy.'],
    questions: [{ id: '1', q: 'Where are they?', choices: ['At home', 'In the park', 'At school'], correct: 1, explain: 'Они в парке.', evidence: 'lunch in a park' }],
    words: [],
  };
  expect(above(t).words).toEqual(['meticulous']);
  const errors = checkText(t).join('\n');
  expect(errors).toContain('evidence is not in one paragraph');
  expect(errors).toContain('1 questions, expected 5');
  expect(errors).toContain('meticulous');
});
