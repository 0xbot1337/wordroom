// Unit tests for the collection logic shared by «Фразовые глаголы» and «С картинок».
import { describe, it, expect } from 'vitest';
import {
  displayStatus, isLearned, progressStats, filterItems, studyLinks, resolveGroupId, phrasalGroups, phrasalGroup,
  verbSenses, phrasalNotes, classifyStructure, grammarQuestions, templateParts, isTemplate, GRAMMAR_CHOICES,
} from './model.js';
import {
  deckSlug, deckPath, resolveDeckId, deckItems, categoriesOf, correctionsFor, deckComparisons, photoUrl, imageSearchText,
} from '../images/model.js';

const future = new Date(Date.now() + 86400000 * 5).toISOString();
const past = new Date(Date.now() - 86400000).toISOString();
const card = (due) => ({ due, stability: 3, difficulty: 5, reps: 1, lapses: 0, state: 2 });

const items = [
  { key: 'phrasal:pv-give-up', id: 'pv-give-up', en: 'give up', ru: 'сдаваться', groups: ['p:UP', 'v:GIVE'] },
  { key: 'phrasal:pv-pick-up', id: 'pv-pick-up', en: 'pick up', ru: 'подбирать', groups: ['p:UP', 'v:OTHER'] },
  { key: 'phrasal:pv-give-in', id: 'pv-give-in', en: 'give in', ru: 'уступать', groups: ['p:IN', 'v:GIVE'] },
  { key: 'phrasal:pv-look-after', id: 'pv-look-after', en: 'look after', ru: 'заботиться', groups: ['p:OTHER'] },
];
const data = {
  groups: {
    particles: { 'p:UP': ['UP', 'Завершение, улучшение'], 'p:IN': ['IN', 'Внутрь'], 'p:OTHER': ['Другие частицы', ''], 'p:EMPTY': ['EMPTY', ''] },
    verbs: { 'v:GIVE': ['GIVE', ''], 'v:OTHER': ['Другие глаголы', ''] },
  },
  notes: {
    grammar: {
      'give up': ['Разделяемый. Дополнение можно поставить до или после частицы.', 'UP: завершение.'],
      'give in': ['Без прямого дополнения в этом значении.', 'IN: уступить.'],
      'look after': ['Неразделяемый. Дополнение после частицы.', ''],
    },
    senses: { give: [['давать', 'Give me the book.', 'Дай мне книгу.']], 'give up': [['сдаваться', 'Never give up.', 'Никогда не сдавайся.']] },
    usage: { 'give up': ['give up smoking', 'give up hope'] },
  },
};

describe('progress numbers', () => {
  it('maps statuses', () => {
    expect(displayStatus(null)).toBe('new');
    expect(displayStatus({ status: 'learning' })).toBe('learning');
    expect(displayStatus({ status: 'review' })).toBe('learning'); // no card yet
    expect(displayStatus({ status: 'review', card: card(future) })).toBe('review');
    expect(displayStatus({ status: 'known' })).toBe('known');
    expect(displayStatus({ status: 'paused' })).toBe('paused');
    expect(isLearned({ status: 'known' })).toBe(true);
    expect(isLearned({ status: 'learning', card: card(future) })).toBe(false);
  });

  it('counts learned / learning / new / due', () => {
    const map = new Map([
      ['phrasal:pv-give-up', { status: 'known' }],
      ['phrasal:pv-pick-up', { status: 'review', card: card(past) }],
      ['phrasal:pv-give-in', { status: 'learning' }],
    ]);
    const s = progressStats(items, (it) => map.get(it.key));
    expect(s).toEqual({ total: 4, learned: 2, learning: 1, fresh: 1, due: 1, paused: 0 });
  });

  it('filters by status and search text', () => {
    const map = new Map([['phrasal:pv-give-up', { status: 'known' }]]);
    const get = (it) => map.get(it.key);
    expect(filterItems(items, get, { status: 'learned' }).map((i) => i.id)).toEqual(['pv-give-up']);
    expect(filterItems(items, get, { status: 'new' })).toHaveLength(3);
    expect(filterItems(items, get, { q: 'ЗАБОТ' }).map((i) => i.id)).toEqual(['pv-look-after']);
    expect(filterItems(items, get, { q: 'smoking', textOf: (it) => (data.notes.usage[it.en] || []).join(' ') }).map((i) => i.id)).toEqual(['pv-give-up']);
  });
});

describe('study links', () => {
  it('builds learn / review / practice hrefs with the scope', () => {
    const l = studyLinks('phrasal', 'p:UP');
    expect(l.learn).toBe('#/learn?collection=phrasal&scope=p%3AUP');
    expect(l.review).toBe('#/review?collection=phrasal&scope=p%3AUP');
    expect(l.cards).toBe('#/practice/cards?c=phrasal&scope=p%3AUP&list=all&n=20');
    expect(l.quiz).toMatch(/^#\/practice\/quiz\?c=phrasal/);
    expect(l.sentences).toMatch(/^#\/practice\/sentences\?/);
    expect(studyLinks('images', '').learn).toBe('#/learn?collection=images&scope=all');
  });
});

describe('phrasal groups', () => {
  it('resolves URL group ids', () => {
    expect(resolveGroupId('p:UP', data.groups)).toBe('p:UP');
    expect(resolveGroupId('up', data.groups)).toBe('p:UP');
    expect(resolveGroupId('p-up', data.groups)).toBe('p:UP');
    expect(resolveGroupId('give', data.groups)).toBe('v:GIVE');
    expect(resolveGroupId('all', data.groups)).toBe('all');
    expect(resolveGroupId('nope', data.groups)).toBe(null);
  });

  it('lists non-empty groups by particle and verb with descriptions', () => {
    const g = phrasalGroups(data, items);
    expect(g.map((x) => x.id)).toEqual(['p:UP', 'p:IN', 'p:OTHER', 'v:GIVE', 'v:OTHER']);
    expect(g[0]).toMatchObject({ kind: 'particle', label: 'UP', description: 'Завершение, улучшение' });
    expect(g[0].items).toHaveLength(2);
    expect(phrasalGroup(data, items, 'v:GIVE').items.map((i) => i.id)).toEqual(['pv-give-up', 'pv-give-in']);
    expect(phrasalGroup(data, items, 'all').items).toHaveLength(4);
    expect(phrasalGroup(data, items, 'p:NOPE')).toBe(null);
  });

  it('gives bare-verb senses for verb groups and notes per verb', () => {
    expect(verbSenses(data, phrasalGroup(data, items, 'v:GIVE'))).toHaveLength(1);
    expect(verbSenses(data, phrasalGroup(data, items, 'p:UP'))).toEqual([]);
    const n = phrasalNotes(data, 'give up');
    expect(n.structure).toMatch(/^Разделяемый/);
    expect(n.particle).toBe('UP: завершение.');
    expect(n.usage).toEqual(['give up smoking', 'give up hope']);
    expect(n.senses).toHaveLength(1);
    expect(phrasalNotes(data, 'give up', { structure: 'Мой вариант' }).structure).toBe('Мой вариант');
  });
});

describe('separability drill', () => {
  it('classifies structure notes into the four choices', () => {
    expect(GRAMMAR_CHOICES.map((c) => c.label)).toEqual(['Разделяемый', 'Неразделяемый', 'Без прямого дополнения', 'Зависит от значения']);
    expect(classifyStructure('Разделяемый. Дополнение…')).toBe('separable');
    expect(classifyStructure('Неразделяемый. …')).toBe('inseparable');
    expect(classifyStructure('Без прямого дополнения в этом значении.')).toBe('intransitive');
    expect(classifyStructure('Зависит от значения')).toBe('depends');
    expect(classifyStructure('Поиск разделяемый: look up the word… «Улучшаться» без прямого дополнения')).toBe('depends');
    expect(classifyStructure('')).toBe(null);
  });

  it('builds questions only for verbs with notes', () => {
    const qs = grammarQuestions(items, (it) => phrasalNotes(data, it.en), { rng: () => 0 });
    expect(qs.map((q) => q.item.id).sort()).toEqual(['pv-give-in', 'pv-give-up', 'pv-look-after']);
    const byId = Object.fromEntries(qs.map((q) => [q.item.id, q.answer]));
    expect(byId).toEqual({ 'pv-give-up': 'separable', 'pv-give-in': 'intransitive', 'pv-look-after': 'inseparable' });
    expect(grammarQuestions(items, (it) => phrasalNotes(data, it.en), { limit: 2 })).toHaveLength(2);
  });
});

describe('templates', () => {
  it('splits "..." into gaps', () => {
    expect(isTemplate('I prefer ... to ...')).toBe(true);
    expect(isTemplate('abandon')).toBe(false);
    expect(templateParts('I prefer ... to ...')).toEqual([{ text: 'I prefer ' }, { gap: true }, { text: ' to ' }, { gap: true }]);
    expect(templateParts('… is key')).toEqual([{ gap: true }, { text: ' is key' }]);
  });
});

describe('image decks', () => {
  const decks = [
    { id: 'photo:45', title: '210 пар', category: 'Синонимы и оттенки', image: 'photo_45.jpg', groups: [0] },
    { id: 'photo:05-23', title: 'Графики', category: 'Графики', image: 'p 23.jpg', groups: [] },
    { id: 'photo:49', title: 'Ещё пары', category: 'Синонимы и оттенки', image: 'p49.jpg' },
  ];
  const imgItems = [
    { key: 'images:a', id: 'a', en: 'big', ru: 'большой', groups: ['photo:45'] },
    { key: 'images:b', id: 'b', en: 'large', ru: 'крупный', groups: ['photo:45', 'photo:49'] },
    { key: 'images:c', id: 'c', en: 'rise', ru: 'расти', groups: ['photo:05-23'] },
  ];
  const imgData = {
    decks,
    comparisons: [
      { source: '45', kind: 'synonyms', members: ['a', 'b'] },
      { source: '05-23', kind: 'differences', members: ['c', 'a'] },
      { source: '05-23', kind: 'antonyms', members: ['c', 'missing'] },
    ],
    corrections: { '45': ['Заметка 1', ''], '05-23': 'not a list' },
  };
  const byId = (id) => imgItems.find((i) => i.id === id);

  it('maps deck ids and paths', () => {
    expect(deckSlug('photo:05-23')).toBe('05-23');
    expect(deckPath('photo:45')).toBe('/images/45');
    expect(resolveDeckId('45', decks)).toBe('photo:45');
    expect(resolveDeckId('photo:45', decks)).toBe('photo:45');
    expect(resolveDeckId('photo-05-23', decks)).toBe('photo:05-23');
    expect(resolveDeckId('99', decks)).toBe(null);
    expect(photoUrl('p 23.jpg')).toBe('photos/p%2023.jpg');
    expect(photoUrl('')).toBe(null);
  });

  it('groups decks and items', () => {
    expect(deckItems(imgItems, 'photo:45').map((i) => i.id)).toEqual(['a', 'b']);
    expect(categoriesOf(decks).map((c) => [c.title, c.decks.length])).toEqual([['Синонимы и оттенки', 2], ['Графики', 1]]);
    expect(correctionsFor(imgData, decks[0])).toEqual(['Заметка 1']);
    expect(correctionsFor(imgData, decks[1])).toEqual([]);
  });

  it('collects comparisons of a deck by kind, dropping incomplete pairs', () => {
    expect(deckComparisons(imgData, decks[0], byId)).toEqual([{ kind: 'synonyms', label: 'Синонимы', list: [{ index: 0, members: [imgItems[0], imgItems[1]] }] }]);
    const g = deckComparisons(imgData, decks[1], byId); // empty deck.groups → by source
    expect(g.map((x) => x.kind)).toEqual(['differences']);
    expect(deckComparisons(imgData, decks[2], byId)).toEqual([]);
  });

  it('search text covers notes and symbol', () => {
    expect(imageSearchText({ studyNote: 'заметка', symbol: '+', lexical: { collocations: ['big deal'] } })).toBe('заметка + big deal');
    expect(imageSearchText(null)).toBe('');
  });
});
