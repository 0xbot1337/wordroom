// «Слова с предлогами»: choice of questions, the list page and the trainer.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import * as store from '../src/lib/store.js';
import { createStorage } from '../src/lib/storage.js';
import { configureData, clearDataCache } from '../src/lib/data.js';
import Prepositions from '../src/views/prepositions/Prepositions.jsx';
import { answered, filterWords, knownCount, pickQuestions, questionPool, splitExample, usesOf } from '../src/views/prepositions/model.js';

const WORDS = [
  { en: 'married', pos: 'adjective', level: 'A2', ru: 'женатый, замужняя',
    uses: [
      { prep: 'to', form: 'be married to sb', ru: 'быть замужем за кем-то', ex: 'She is married to a doctor.', exRu: 'Она замужем за врачом.', not: ['with', 'on'] },
      { prep: 'with', form: 'married with children', ru: 'в браке и с детьми', ex: 'He is married with two children.', exRu: 'Он женат, и у него двое детей.', not: ['to', 'for'] },
    ],
    mistakes: [{ wrong: 'She is married with a doctor.', right: 'She is married to a doctor.', why: 'О супруге говорят только с to.' }] },
  { en: 'look', pos: 'verb', level: 'C1', ru: 'смотреть',
    uses: [{ prep: 'for', form: 'look for sth', ru: 'искать', ex: 'I am looking for my keys.', exRu: 'Я ищу ключи.', not: ['at', 'after'] },
      { prep: 'after', form: 'look after sb', ru: 'заботиться', ex: 'She looks after her brother.', exRu: 'Она присматривает за братом.' }],
    mistakes: [] },
];

describe('model', () => {
  it('splits the example at the preposition after the head word', () => {
    expect(splitExample(WORDS[0].uses[0], 'married')).toEqual(['She is married ', 'to', ' a doctor.']);
    expect(splitExample({ prep: 'to', ex: 'I want to talk to you.' }, 'talk')).toEqual(['I want to talk ', 'to', ' you.']);
    expect(splitExample({ prep: '-', ex: 'He married her.' }, 'marry')).toBeNull();
  });
  it('finds words by English, by form and by Russian', () => {
    expect(filterWords(WORDS, { q: 'заботиться' }).map((w) => w.en)).toEqual(['look']);
    expect(filterWords(WORDS, { q: 'married to' })).toHaveLength(1);
    expect(filterWords(WORDS, { level: 'A2', pos: 'verb' })).toEqual([]);
    expect(usesOf(WORDS, 'Married')).toHaveLength(1);
  });
  it('asks only uses with checked wrong options, missed ones first', () => {
    expect(questionPool(WORDS)).toHaveLength(3);
    const missed = answered({}, 'look|verb|look for sth', false, '2026-12-01');
    const [first] = pickQuestions(WORDS, { log: missed, level: 'A2', size: 1, today: '2026-12-02', rand: () => 0.5 });
    expect(first.word.en).toBe('look');
    expect([...first.options].sort()).toEqual(['after', 'at', 'for']);
    const [fresh] = pickQuestions(WORDS, { log: {}, level: 'A2', size: 1, rand: () => 0.5 });
    expect(fresh.word.en).toBe('married');
  });
  it('counts a use as known after two right answers in a row', () => {
    const id = 'look|verb|look for sth';
    const twice = answered(answered({}, id, true, 'd1'), id, true, 'd2');
    expect(knownCount(WORDS, twice)).toBe(1);
    expect(knownCount(WORDS, answered(twice, id, false, 'd3'))).toBe(0);
  });
});

describe('page', () => {
  let root;
  beforeEach(async () => {
    window.scrollTo = () => {};
    clearDataCache();
    const files = { 'manifest.json': { version: 't', files: { prepositions: 'prepositions.x.json' } }, 'prepositions.x.json': { words: WORDS } };
    configureData({ base: 'http://test.local/data/', fetch: async (url) => {
      const body = files[String(url).replace('http://test.local/data/', '').split('?')[0]];
      return { ok: !!body, status: body ? 200 : 404, json: async () => body, text: async () => JSON.stringify(body) };
    } });
    await store.initStore?.({ storage: createStorage({ idb: null, local: null }) });
    root = document.createElement('div');
    document.body.append(root);
  });
  afterEach(() => { render(null, root); root.remove(); });
  const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });

  it('shows the uses side by side and trains them', async () => {
    act(() => render(<Prepositions />, root));
    await settle();
    expect(root.textContent).toContain('be married to sb');
    expect(root.textContent).toContain('О супруге говорят только с to.');
    const btn = [...root.querySelectorAll('button')].find((b) => b.textContent.includes('Тренироваться'));
    await act(async () => btn.click());
    expect(root.querySelector('.prep-quiz__en').textContent).toContain('____');
    await act(async () => root.querySelector('.option').click());
    expect(root.querySelector('.prep-quiz__en').textContent).not.toContain('____');
    expect(Object.keys(store.theory.value.preps)).toHaveLength(1);
  });
});
