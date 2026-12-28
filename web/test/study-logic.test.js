// Study engine logic (web/src/study): adapters, distractor rules, cloze, rating mapping,
// requeue, practice persistence policy, summary numbers.
import { describe, it, expect, beforeEach } from 'vitest';
import {
  adaptWord, adaptPhrasal, adaptImage, adaptCustom, normalizeDetails, normalizeForms, normalizeIpa, makeCollection, parseKey,
} from '../src/study/adapters.js';
import { pickDistractors, buildOptions, buildSentenceOptions, confusable } from '../src/study/distractors.js';
import { buildCloze, sentenceForms, regularForms, hasSentence, fallbackCloze, filledSegments, rotationSeed } from '../src/study/cloze.js';
import {
  toSession, createPracticeSession, advance, stepView, practiceWrites, sessionStats, nextDueCounts, queueKeys,
} from '../src/study/engine.js';
import { formatInterval, hintPattern, letterCount, glosses } from '../src/study/text.js';
import { isNearMiss, maskedDiff } from '../src/study/TypeExercise.jsx';
import { mergeLists, parseTags, srsSummary, formatDays } from '../src/study/WordDetails.jsx';
import { ratingOptions } from '../src/study/FlashCard.jsx';
import { buildDailyQueue, seededRng, current, isFinished, NEW_STEPS } from '../src/lib/session.js';
import { rate, Rating } from '../src/lib/srs.js';
import { createStorage } from '../src/lib/storage.js';
import * as store from '../src/lib/store.js';
import { persistEvents, persistTime } from '../src/study/persist.js';
import { dayKey } from '../src/lib/date.js';

const NOW = new Date(2026, 11, 7, 9, 0, 0);
const DAY = 86_400_000;

const row = (id, en, ru, pos, extra = {}) => ({ id, en, ru, pos, ipa: '', lsrc: 'wordroom', ...extra });
const W = (id, en, ru, pos, extra = {}) => adaptWord(row(id, en, ru, pos, { details: null, ...extra }));

const POOL = [
  W('A1:cat', 'cat', 'кошка', 'noun'),
  W('A1:dog', 'dog', 'собака', 'noun'),
  W('A1:house', 'house', 'дом', 'noun'),
  W('A1:home', 'home', 'дом; домой', 'noun'),
  W('A1:car', 'car', 'машина; автомобиль', 'noun'),
  W('A1:auto', 'auto', 'автомобиль', 'noun'),
  W('A1:pet', 'pet', 'питомец', 'noun'),
  W('A1:run', 'run', 'бегать', 'verb'),
  W('A1:go', 'go', 'идти', 'verb'),
  W('A1:big', 'big', 'большой', 'adj'),
  W('A1:May', 'May', 'май', 'noun'),
  W('A1:may', 'may', 'мочь', 'modal'),
  W('B2:feline', 'feline', 'кошачий', 'noun'),
  W('B2:hound', 'hound', 'гончая', 'noun'),
  W('A1:kitty', 'kitty', 'Кошка', 'noun'),
];

describe('adapters', () => {
  it('turns a level row into a StudyItem', () => {
    const it = adaptWord({ id: 'B1:improve', en: 'improve', pos: 'verb', ru: 'улучшать; улучшаться', ipa: 'ɪmˈpruːv', lsrc: 'cefrj', audio: 'abc', ex: 'We need to improve.', exRu: 'Нужно улучшить.', variants: ['improove'] });
    expect(it).toMatchObject({
      key: 'words:B1:improve', collection: 'words', id: 'B1:improve', en: 'improve', level: 'B1', band: 'B1',
      lsrc: 'cefrj', audio: 'abc', ex: 'We need to improve.', variants: ['improove'],
    });
    expect(typeof it.details).toBe('function');
    expect(parseKey('words:A1:you')).toEqual({ c: 'words', id: 'A1:you' });
  });

  it('normalises word details, forms and IPA', async () => {
    const it = adaptWord(row('A1:be', 'be', 'быть', 'verb', { details: {
      ipa: { uk: 'biː', us: 'bi' },
      senses: [{ pos: 'verb', def: 'exist', ru: 'быть', ex: [{ en: 'To be or not to be.' }] }],
      examples: [{ en: 'I want to be here.', src: 'wordroom' }, { en: 'Be quiet.', ru: 'Тише.', src: 'tatoeba', sid: 1, author: 'CK', ruSid: 2, ruAuthor: 'marafon' }],
      synonyms: ['exist'], forms: { past: 'was / were', pp: 'been', ing: 'being', third: 'is' },
    } }));
    const d = await it.details();
    expect(d.ipa).toEqual({ uk: 'biː', us: 'bi' });
    expect(d.examples[1]).toMatchObject({ src: 'tatoeba', sid: 1, author: 'CK', ruSid: 2, ruAuthor: 'marafon' });
    expect(d.forms.map((f) => f.value)).toEqual(['was / were', 'been', 'being', 'is']);
    expect(d.antonyms).toEqual([]);
    expect(normalizeForms([['Базовая', 'go'], ['Past simple', 'went']])).toEqual([
      { label: 'Базовая форма', value: 'go', base: true }, { label: 'Past simple', value: 'went' },
    ]);
    expect(normalizeIpa(['ˈɡɪv ˈʌp'])).toEqual({ uk: 'ˈɡɪv ˈʌp', us: 'ˈɡɪv ˈʌp' });
    expect(normalizeIpa(null, '/kæt/')).toEqual({ uk: 'kæt', us: 'kæt' });
    expect(normalizeDetails(null)).toBeNull();
  });

  it('adapts phrasal entries with lexicon and notes', async () => {
    const data = {
      groups: { particles: { 'p:UP': ['UP', 'Завершение'] }, verbs: {} },
      lexicon: { 'pv-give-up': { ipa: ['ˈɡɪv ˈʌp'], forms: [['Базовая', 'give up'], ['Past simple', 'gave up']], examples: [{ en: 'I gave up.', ru: 'Я сдался.', id: 5, author: 'CK', ruId: 6, authorRu: 'x' }] } },
      notes: { grammar: { 'give up': ['Разделяемый', 'UP — прекращение'] }, usage: { 'give up': ['give up smoking'] }, senses: {} },
    };
    const it = adaptPhrasal({ id: 'pv-give-up', en: 'give up', ru: 'сдаваться', groups: ['p:UP', 'v:GIVE'], example: 'She wants to give up smoking.', exampleRu: 'Она хочет бросить курить.', sentenceHint: 'бросить привычку', sentenceAnswer: 'give up' }, data);
    expect(it).toMatchObject({ key: 'phrasal:pv-give-up', pos: 'phrasal', tag: 'UP', band: 'p:UP', ipa: 'ˈɡɪv ˈʌp', sentenceAnswer: 'give up' });
    const d = await it.details();
    expect(d.phrasal).toMatchObject({ structure: 'Разделяемый', particle: 'UP — прекращение', usage: ['give up smoking'] });
    expect(d.examples[0]).toMatchObject({ src: 'tatoeba', sid: 5, ruSid: 6, ruAuthor: 'x' });
  });

  it('adapts image materials with comparisons', async () => {
    const a = { id: 'image:a', en: 'abandon', ru: 'бросать', pos: 'глагол', lexical: { ipa: ['əˈbændən'], examples: [{ en: 'Why did you abandon me?', ru: 'Почему?' }] }, groups: ['photo:45'], tags: ['Синонимы'], comparisons: [0], example: 'Why did you abandon me?', exampleRu: 'Почему?' };
    const b = { id: 'image:b', en: 'desert', ru: 'покидать', pos: 'речевая связка', lexical: {}, groups: ['photo:45'], tags: ['Синонимы'], comparisons: [0] };
    const data = { entries: [a, b], decks: [{ id: 'photo:45', title: 'Глаголы ухода' }], comparisons: [{ source: '45', kind: 'synonyms', members: ['image:a', 'image:b'] }] };
    const it = adaptImage(a, data);
    expect(it).toMatchObject({ key: 'images:image:a', pos: 'verb', tag: 'Синонимы', band: 'photo:45' });
    expect(adaptImage(b, data)).toMatchObject({ pos: 'phrase', posLabel: 'речевая связка' });
    const d = await it.details();
    expect(d.comparisons).toEqual([{ kind: 'synonyms', title: 'Глаголы ухода', members: [{ key: 'images:image:b', id: 'image:b', en: 'desert', ru: 'покидать' }] }]);
  });

  it('adapts custom words', () => {
    const it = adaptCustom({ c: 'custom', id: 'u1', en: 'gig', ru: 'концерт', pos: 'существительное', example: 'A gig tonight.', kind: 'word' });
    expect(it).toMatchObject({ key: 'custom:u1', collection: 'custom', pos: 'noun', ex: 'A gig tonight.', tag: 'Моё слово' });
  });
});

describe('distractors', () => {
  it('puts sound-alikes among the options, but never a homophone by ear or a shared meaning', () => {
    const ball = { key: 'words:A1:ball', collection: 'words', en: 'ball', ru: 'мяч; бал', pos: 'noun', band: 'A1' };
    const details = { soundalike: [
      { en: 'bowl', ru: 'миска; чаша', note: 'Различаются гласным.', ear: 1 },
      { en: 'bawl', ru: 'орать', note: 'Звучат одинаково.' },
      { en: 'beach ball', ru: 'пляжный мяч', note: '', ear: 1 },
      { en: 'dance', ru: 'танец; бал', note: '', ear: 1, dup: 1 },
    ] };
    expect(confusable(details).map((x) => x.en)).toEqual(['bowl', 'bawl']);
    expect(confusable(details, { audio: true }).map((x) => x.en)).toEqual(['bowl', 'dance']);
    expect(confusable(null)).toEqual([]);
    const opts = buildOptions(ball, POOL, { field: 'en', near: confusable(details), rng: seededRng(3) });
    expect(opts).toHaveLength(4);
    expect(opts.map((o) => o.text)).toEqual(expect.arrayContaining(['ball', 'bowl', 'bawl']));
    expect(opts.filter((o) => o.correct).map((o) => o.text)).toEqual(['ball']);
    const same = buildOptions(ball, POOL, { field: 'ru', near: [{ key: 'near:globe', en: 'globe', ru: 'мяч' }], rng: seededRng(3) });
    expect(same.some((o) => o.key === 'near:globe')).toBe(false);
    // A meaning shown only in the details is a right answer as well.
    for (let seed = 1; seed < 20; seed++) {
      const some = buildOptions(ball, POOL, { field: 'en', meanings: [POOL[0].ru], rng: seededRng(seed) });
      expect(some.some((o) => o.key === POOL[0].key)).toBe(false);
    }
  });

  const cat = POOL[0];
  it('prefers the same level and part of speech', () => {
    for (let seed = 1; seed < 20; seed++) {
      const ds = pickDistractors(cat, POOL, { rng: seededRng(seed), synonyms: [] });
      expect(ds).toHaveLength(3);
      for (const d of ds) {
        expect(d.pos).toBe('noun');
        expect(d.level).toBe('A1');
      }
    }
  });

  it('never offers synonyms or overlapping meanings', () => {
    for (let seed = 1; seed < 30; seed++) {
      const ds = pickDistractors(cat, POOL, { rng: seededRng(seed), synonyms: ['pet', 'kitty'] });
      const ens = ds.map((d) => d.en);
      expect(ens).not.toContain('pet');
      expect(ens).not.toContain('kitty'); // synonym, and «Кошка» is the same as «кошка» after normalize
      // house/home share «дом»: never both
      expect(ens.includes('house') && ens.includes('home')).toBe(false);
      expect(ens.includes('car') && ens.includes('auto')).toBe(false);
    }
  });

  it('never repeats an option text after normalize, nor the same headword', () => {
    const may = POOL.find((x) => x.id === 'A1:may');
    for (let seed = 1; seed < 30; seed++) {
      const opts = buildOptions(may, POOL, { field: 'en', rng: seededRng(seed) });
      const texts = opts.map((o) => o.text.toLowerCase());
      expect(new Set(texts).size).toBe(texts.length);
      expect(texts.filter((t) => t === 'may')).toHaveLength(1);
      expect(opts.filter((o) => o.correct)).toHaveLength(1);
    }
  });

  it('falls back to other levels / parts of speech when needed and stops when the pool is small', () => {
    const small = [POOL[0], POOL[7], POOL[12]];
    const ds = pickDistractors(POOL[0], small, { rng: seededRng(3) });
    expect(ds.map((d) => d.en).sort()).toEqual(['feline', 'run']);
    expect(buildOptions(POOL[0], [POOL[0]], { rng: seededRng(1) })).toHaveLength(1);
  });

  it('builds sentence translation options', () => {
    const items = [
      W('A1:a', 'a', 'а', 'det', { ex: 'A.', exRu: 'Перевод 1' }),
      W('A1:b', 'b', 'б', 'det', { ex: 'B.', exRu: 'Перевод 2' }),
      W('A1:c', 'c', 'в', 'det', { ex: 'C.', exRu: 'Перевод 2' }),
      W('A1:d', 'd', 'г', 'det', { ex: 'D.', exRu: 'Перевод 3' }),
    ];
    const opts = buildSentenceOptions(items[0], items, { rng: seededRng(2) });
    expect(opts.map((o) => o.text).sort()).toEqual(['Перевод 1', 'Перевод 2', 'Перевод 3']);
    expect(opts.find((o) => o.correct).text).toBe('Перевод 1');
  });
});

describe('cloze (port of the old sentence logic)', () => {
  it('blanks an inflected form found via the forms list', () => {
    const it = W('A1:decide', 'decide', 'решать', 'verb', { ex: 'She decided to stay.' });
    const d = { forms: [{ label: 'past', value: 'decided' }, { label: 'ing', value: 'deciding' }], examples: [] };
    const c = buildCloze(it, { details: d });
    expect(c).toMatchObject({ parts: ['She ', ' to stay.'], answer: 'decided', split: false });
    expect(sentenceForms(it, d)).toEqual(['decide', 'decided', 'deciding']);
  });

  it('guesses regular forms when the dictionary has none', () => {
    expect(regularForms('stop')).toEqual(expect.arrayContaining(['stops', 'stopped', 'stopping']));
    expect(regularForms('study')).toEqual(expect.arrayContaining(['studies', 'studied', 'studying']));
    const it = W('A1:decide', 'decide', 'решать', 'verb', { ex: 'She decided to stay.' });
    expect(buildCloze(it)).toMatchObject({ answer: 'decided' });
  });

  it('matches whole words only and treats ’ as \'', () => {
    const it = W('A1:cat', 'cat', 'кошка', 'noun', { ex: 'A category is not a cat’s toy, a cat is.' });
    const c = buildCloze(it);
    expect(c.answer).toBe('cat');
    expect(c.parts[0]).toBe('A category is not a cat’s toy, a ');
    const dont = W('A1:dont', "don't", 'не', 'verb', { ex: 'I don’t know.' });
    expect(buildCloze(dont).answer).toBe('don’t');
  });

  it('never makes a task of the learner\'s own note: it may have mistakes', () => {
    const it = W('A1:cat', 'cat', 'кошка', 'noun', { ex: 'The cat sleeps.' });
    const c = buildCloze(it, { notes: { personalExample: 'My cat is grey.' } });
    expect(c.sample.en).toBe('The cat sleeps.');
  });

  it('uses phrasal sentenceParts on the original example', () => {
    const it = adaptPhrasal({ id: 'pv-walk-through', en: 'walk through', ru: 'объяснить', groups: [], example: "I'll walk you through the setup process.", exampleRu: 'x', sentenceAnswer: 'walk through', sentenceParts: ["I'll ", ' you ', ' the setup process.'] }, {});
    const c = buildCloze(it);
    expect(c).toMatchObject({ answer: 'walk through', split: true });
    expect(c.parts).toHaveLength(3);
    expect(filledSegments(c).map((s) => s.text).join('')).toBe("I'll walk you through the setup process.");
  });

  it('keeps authored image clozes even when the text duplicates the original example (old bug 2)', () => {
    const entry = { id: 'image:k', en: 'kick out', ru: 'выгнать', pos: 'фразовый глагол', groups: [], tags: [], comparisons: [],
      example: 'They threatened to kick him out of the club.', exampleRu: 'Ему пригрозили.',
      lexical: { examples: [{ en: 'They threatened to kick him out of the club.', ru: 'Ему пригрозили.', cloze: { parts: ['They threatened to ', ' him ', ' of the club.'], answer: 'kick out', split: true } }] } };
    const it = adaptImage(entry, { entries: [entry] });
    const c = buildCloze(it);
    expect(c).toMatchObject({ answer: 'kick out', split: true });
    expect(hasSentence(it)).toBe(true);
  });

  it('uses image practiceForms', () => {
    const entry = { id: 'image:o', en: 'burn the midnight oil', ru: 'работать допоздна', pos: 'идиома', groups: [], tags: [], comparisons: [], lexical: {},
      practiceForms: ['burning the midnight oil'], example: "I've been burning the midnight oil to finish my essay." };
    const c = buildCloze(adaptImage(entry, {}));
    expect(c.answer).toBe('burning the midnight oil');
  });

  it('rotates review samples by day and returns null / a fallback when nothing matches', () => {
    const it = W('A1:cat', 'cat', 'кошка', 'noun', { ex: 'The cat sleeps.' });
    const d = { forms: [], examples: [{ en: 'A cat runs.' }, { en: 'Cats and a cat.' }] };
    const seen = new Set();
    for (const day of ['2026-12-07', '2026-12-08', '2026-12-09']) seen.add(buildCloze(it, { details: d, rotate: day }).sample.en);
    expect(seen.size).toBeGreaterThan(1);
    expect(rotationSeed('A1:cat', '2026-12-08') - rotationSeed('A1:cat', '2026-12-07')).toBe(1);
    const none = W('A1:zz', 'zz', 'зз', 'noun', { ex: 'Nothing here.' });
    expect(buildCloze(none)).toBeNull();
    expect(fallbackCloze(none)).toMatchObject({ answer: 'zz', fallback: true });
  });
});

describe('text helpers', () => {
  it('formats intervals and hints', () => {
    expect(formatInterval(0)).toBe('сегодня');
    expect(formatInterval(1)).toBe('1 день');
    expect(formatInterval(3)).toBe('3 дня');
    expect(formatInterval(14)).toBe('14 дней');
    expect(formatInterval(45)).toBe('1,5 месяца');
    expect(formatInterval(400)).toBe('год');
    expect(hintPattern('give up', 1)).toBe('g___ __');
    expect(hintPattern('give up', 5)).toBe('give u_');
    expect(letterCount("don't")).toBe(4);
    expect(glosses('дом; домой')).toEqual(['дом', 'домой']);
  });

  it('detects near misses and masks the missing letters', () => {
    expect(isNearMiss('improove', 'improve')).toBe(true);
    expect(isNearMiss('imprve', 'improve')).toBe(true);
    expect(isNearMiss('table', 'improve')).toBe(false);
    expect(maskedDiff('imprve', 'improve').map((p) => p.text).join('')).toBe('impr_ve');
  });

  it('merges lists, parses tags, formats FSRS info', () => {
    expect(mergeLists(['Quick', 'fast'], ['fast', 'rapid'])).toEqual([
      { text: 'Quick', mine: true }, { text: 'fast', mine: true }, { text: 'rapid', mine: false },
    ]);
    expect(parseTags('работа, Работа; сериал,  ,поездка')).toEqual(['работа', 'сериал', 'поездка']);
    expect(formatDays(2.34)).toBe('2,3 дня');
    expect(formatDays(1)).toBe('1 день');
    const { card } = rate(null, Rating.Good, NOW, { fuzz: false });
    const lines = srsSummary({ status: 'review', card }, NOW);
    expect(lines[0]).toMatch(/^Следующее повторение: через 3 дня/);
    expect(lines.join(' ')).toMatch(/Стабильность памяти: 2,3 дня/);
    expect(srsSummary({ status: 'known' })[0]).toMatch(/известное/);
  });

  it('previews rating intervals', () => {
    const opts = ratingOptions(null, { now: NOW });
    expect(opts.map((o) => o.label)).toEqual(['Снова', 'Трудно', 'Хорошо', 'Легко']);
    expect(opts.map((o) => o.interval)).toEqual(['1 день', '2 дня', '3 дня', '8 дней']);
  });
});

describe('engine', () => {
  it('maps steps to exercises', () => {
    expect(stepView({ step: 'intro' })).toMatchObject({ kind: 'intro', log: 'card' });
    expect(stepView({ step: 'recognition' }, { direction: 'ru-en' })).toMatchObject({ kind: 'choice', direction: 'ru-en', log: 'choice' });
    expect(stepView({ step: 'listening' })).toMatchObject({ kind: 'listen', listen: 'choose', log: 'listen' });
    expect(stepView({ step: 'listening' }, { hasAudio: false })).toMatchObject({ kind: 'choice', direction: 'ru-en' });
    expect(stepView({ step: 'recall' })).toMatchObject({ kind: 'type', prompt: 'ru', log: 'type' });
    expect(stepView({ step: 'sentence' })).toMatchObject({ kind: 'sentence', log: 'sentence' });
    expect(stepView({ step: 'dictation' })).toMatchObject({ kind: 'listen', listen: 'dictation' });
    expect(stepView({ step: 'card' }, { direction: 'en-ru' })).toMatchObject({ kind: 'card', direction: 'en-ru' });
    const dirs = new Set(Array.from({ length: 20 }, (_, i) => stepView({ step: 'recognition' }, { direction: 'mixed', rng: seededRng(i + 1) }).direction));
    expect(dirs).toEqual(new Set(['en-ru', 'ru-en']));
  });

  it('runs a new word through all steps with requeue on failure', () => {
    const rng = seededRng(7);
    let s = toSession({ reviews: [], fresh: [{ c: 'words', id: 'A1:cat' }] }, { rng });
    expect(queueKeys(s)).toEqual(['words:A1:cat']);
    const steps = [];
    const results = { intro: { correct: true }, recognition: { correct: false }, listening: { correct: true }, recall: { correct: true, ms: 1000 } };
    let failedOnce = false;
    let guard = 0;
    while (!isFinished(s) && guard++ < 20) {
      const e = current(s);
      steps.push(e.step);
      let r = results[e.step];
      if (e.step === 'recognition') { r = failedOnce ? { correct: true } : { correct: false }; failedOnce = true; }
      s = advance(s, r, { rng }).session;
    }
    expect(steps).toEqual(['intro', 'recognition', 'recognition', 'listening', 'recall']);
    const st = sessionStats(s);
    expect(st).toMatchObject({ answers: 4, correct: 3, pct: 75, learned: 1, reviewed: 0, mistakes: 1, mistakeKeys: ['words:A1:cat'] });
  });

  it('keeps self assessments separate from checked answers in a mixed session', () => {
    const cards = Array.from({length:26},(_,i)=>({key:'word'+(i%20),step:'card',correct:i>=6}));
    expect(sessionStats({log:cards})).toMatchObject({answers:0,pct:null,mistakes:0,selfRatings:26,selfRatedWords:20});
    const mixed = sessionStats({log:[...cards,{key:'a',step:'recognition',correct:true},{key:'b',step:'recall',correct:false}]});
    expect(mixed).toMatchObject({answers:2,correct:1,pct:50,mistakeKeys:['b']});
    expect(mixed.againKeys).toHaveLength(6);
    expect(mixed.retryKeys).toHaveLength(7);
  });

  it('maps exercise results to FSRS ratings for reviews', () => {
    const { card } = rate(null, Rating.Good, new Date(NOW.getTime() - 40 * DAY), { fuzz: false });
    const mature = { ...card, stability: 30 };
    const cases = [
      [{ correct: false }, 1],
      [{ correct: true, hinted: true }, 2],
      [{ correct: true, retried: true }, 2],
      [{ correct: true, ms: 9000 }, 3],
      [{ correct: true, ms: 1500 }, 4],
      [{ rating: 2 }, 2],
    ];
    for (const [result, rating] of cases) {
      const s = toSession({ reviews: [{ c: 'words', id: 'A1:cat', item: { card: mature } }], fresh: [] }, { rng: seededRng(1) });
      const { events } = advance(s, result, { rng: seededRng(1) });
      expect(events.find((e) => e.type === 'review').rating).toBe(rating);
    }
  });

  it('keeps the practice exercise on re-queued cards and drops unresolved keys', () => {
    const s0 = createPracticeSession(['words:A1:cat', 'words:A1:dog'], { exercise: 'spelling', rng: seededRng(2) });
    expect(s0.queue.map((e) => e.step)).toEqual(['recall', 'recall']);
    const e0 = current(s0);
    const { session: s1, events } = advance(s0, { correct: false }, { rng: seededRng(2) });
    expect(events.find((e) => e.type === 'review').rating).toBe(1);
    const requeued = s1.queue.find((e) => e.key === e0.key);
    expect(requeued).toMatchObject({ relearn: true, step: 'recall' });
    const kept = toSession(['words:A1:cat', 'words:A1:gone'], { exercise: 'quiz', keep: (k) => k !== 'words:A1:gone' });
    expect(kept.queue.map((e) => e.key)).toEqual(['words:A1:cat']);
    expect(kept.queue[0].step).toBe('recognition');
  });

  it('decides practice writes without inflating schedules', () => {
    const due = { status: 'review', card: { ...rate(null, 3, new Date(NOW.getTime() - 10 * DAY), { fuzz: false }).card, due: new Date(NOW.getTime() - DAY).toISOString() } };
    const later = { status: 'review', card: { ...due.card, due: new Date(NOW.getTime() + 5 * DAY).toISOString() } };
    const items = { due, later, known: { status: 'known', card: null }, fresh: null };
    const get = (c, id) => items[id] ?? null;
    const ev = (id, rating) => ({ type: 'review', c: 'words', id, rating, mode: 'choice', ms: 1 });
    items.started = { status: 'learning', card: null };
    const out = practiceWrites([ev('due', 3), ev('later', 3), ev('later', 1), ev('known', 1), ev('fresh', 3), ev('fresh', 1), ev('started', 3), { type: 'step', c: 'words', id: 'due' }], get, NOW);
    expect(out.map((w) => [w.id, w.rating, w.write, w.daily])).toEqual([
      ['due', 3, 'review', 'reviewsDone'], ['later', 3, 'log', null], ['later', 1, 'review', null],
      ['known', 1, 'log', null], ['fresh', 3, 'log', null], ['fresh', 1, 'log', null], ['started', 3, 'review', null],
    ]);
  });

  it('counts what comes due tomorrow and this week', () => {
    const at = (d) => ({ status: 'review', card: { due: new Date(NOW.getTime() + d * DAY).toISOString(), stability: 3, state: 2 } });
    const items = [at(0), at(1), at(3), at(10), { status: 'known', card: at(1).card }, { status: 'new', card: null }];
    expect(nextDueCounts(items, NOW)).toEqual({ tomorrow: 2, week: 3 });
  });
});

describe('buildDailyQueue: introduced but unfinished words come back', () => {
  it('treats learning items without a card as new', () => {
    const items = new Map([
      ['words:A1:a', { c: 'words', id: 'A1:a', status: 'learning', card: null }],
      ['words:A1:b', { c: 'words', id: 'A1:b', status: 'learning', card: rate(null, 1, NOW).card }],
    ]);
    const q = buildDailyQueue({ items, levelWords: [{ id: 'A1:a' }, { id: 'A1:b' }, { id: 'A1:c' }], settings: { dailyNew: 5 }, now: NOW });
    expect(q.fresh.map((f) => f.id)).toEqual(['A1:a', 'A1:c']);
  });
});

describe('persistence', () => {
  beforeEach(async () => {
    store.__resetStore({ storage: createStorage({ memory: true }) });
    await store.load();
  });

  it('writes daily-session events: introduced, learned, review, daily counters', () => {
    persistEvents([{ type: 'introduced', c: 'words', id: 'A1:cat' }], { mode: 'learn', now: NOW });
    expect(store.getItem('words', 'A1:cat')).toMatchObject({ status: 'learning', firstSeen: dayKey(NOW), card: null });
    persistEvents([{ type: 'learned', c: 'words', id: 'A1:cat', rating: 3, mode: 'type', ms: 2000 }], { mode: 'learn', now: NOW });
    const it = store.getItem('words', 'A1:cat');
    expect(it.status).toBe('review');
    expect(it.card.reps).toBe(1);
    expect(store.reviews.value.at(-1)).toMatchObject({ k: 'words:A1:cat', r: 3, mode: 'type', ms: 2000 });
    expect(store.daily.value.newDone).toBe(1);
    persistEvents([{ type: 'known', c: 'words', id: 'A1:dog' }], { mode: 'daily', now: NOW });
    expect(store.getStatus('words', 'A1:dog')).toBe('known');
  });

  it('practice mode follows the practice policy', () => {
    persistEvents([{ type: 'review', c: 'words', id: 'A1:new', rating: 1, mode: 'choice', ms: 10 }], { mode: 'practice', now: NOW });
    // A never-studied word is not enrolled: only the mistake is logged.
    expect(store.getItem('words', 'A1:new')).toBeNull();
    expect(store.reviews.value.at(-1)).toMatchObject({ k: 'words:A1:new', r: 1 });
    expect(store.daily.value.reviewsDone).toBe(0);
    store.updateItem('words', 'A1:known', { status: 'known' });
    persistEvents([{ type: 'review', c: 'words', id: 'A1:known', rating: 1, mode: 'choice', ms: 10 }], { mode: 'practice', now: NOW });
    expect(store.getItem('words', 'A1:known').status).toBe('known');
    expect(store.reviews.value).toHaveLength(2);
    expect(store.reviews.value.at(-1)).toMatchObject({ k: 'words:A1:known', r: 1 });
    expect(store.daily.value.reviewsDone).toBe(0);
    // A wrong answer on a card scheduled later is a forgotten word: rated «Again», but only once a day.
    const card = { ...rate(null, 3, new Date(NOW.getTime() - 2 * DAY), { fuzz: false }).card, due: new Date(NOW.getTime() + 5 * DAY).toISOString() };
    store.updateItem('words', 'A1:later', { status: 'review', card });
    persistEvents([{ type: 'review', c: 'words', id: 'A1:later', rating: 1, mode: 'choice', ms: 10 }], { mode: 'practice', now: NOW });
    const later = store.getItem('words', 'A1:later');
    expect(later.card.due < card.due).toBe(true);
    expect(later.card.stability).toBeLessThan(card.stability);
    expect(later.card.last_review).toBe(NOW.toISOString());
    persistEvents([{ type: 'review', c: 'words', id: 'A1:later', rating: 1, mode: 'choice', ms: 10 }, { type: 'review', c: 'words', id: 'A1:later', rating: 3, mode: 'choice', ms: 10 }], { mode: 'practice', now: new Date(NOW.getTime() + 60_000) });
    expect(store.getItem('words', 'A1:later').card).toEqual(later.card);
    expect(store.reviews.value).toHaveLength(5);
  });

  it('records minutes and the daily goal', () => {
    persistTime(90_000, { goal: false });
    expect(store.daily.value.minutes).toBe(1.5);
    expect(store.daily.value.goalMet).toBe(false);
    persistTime(30_000, { goal: true });
    expect(store.daily.value).toMatchObject({ minutes: 2, goalMet: true, lessonDone: false, streak: 1 });
    persistTime(60_000, { goal: true, lesson: true });
    expect(store.daily.value).toMatchObject({ minutes: 3, lessonDone: true, streak: 1 });
  });
});

describe('collections', () => {
  it('indexes items by key', () => {
    const c = makeCollection([POOL[0], POOL[1], POOL[0]], { id: 'words' });
    expect(c.items).toHaveLength(2);
    expect(c.get('words:A1:dog').en).toBe('dog');
    expect(c.get('words:nope')).toBeNull();
  });
});
