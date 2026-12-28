import { afterEach, describe, expect, it } from 'vitest';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import { writingHints } from '../src/lib/writing-hints.js';
import { knownShare, wordsOf, fitOf } from '../src/views/reading/known.js';
import { ankiPackage, ankiRows, ankiText } from '../src/views/library/anki.js';
import { varint, record } from '../src/lib/sqlite-write.js';
import { CULTURE, cultureOf } from '../src/study/culture.js';
import { ChoiceExercise } from '../src/study/ChoiceExercise.jsx';
import { SentenceExercise } from '../src/study/SentenceExercise.jsx';
import { TextSize, sizeStyle } from '../src/components/TextSize.jsx';
import { settings, updateSettings } from '../src/lib/store.js';

const root = document.createElement('div');
document.body.append(root);
const show = (node) => act(() => { render(null, root); render(node, root); });
const click = (text) => act(() => [...root.querySelectorAll('button')].find((b) => b.textContent.includes(text)).click());
afterEach(() => act(() => { updateSettings({ recallFirst: false, hideSentence: false, reader: null }); render(null, root); }));

describe('hints for free writing', () => {
  it('finds typical slips and says what is better', () => {
    const better = (s) => writingHints(s)[0]?.better;
    expect(better('I go to school by foot.')).toBe('on foot');
    expect(better('I listen music every day.')).toBe('listen to music');
    expect(better('It depends from the weather.')).toBe('depends on');
    expect(better('We met in Monday.')).toBe('on Monday');
    expect(better("I'm student.")).toBe("I'm a student");
    expect(better('She is a honest girl and has a apple.')).toBe('an honest');
    expect(writingHints('He like music.')).toHaveLength(1);
  });
  it('is silent about right sentences', () => {
    for (const s of ['Does he like music?', 'I go to school by bus.', 'People lose the will to take part.', 'She is a university student.', 'I saw him go home.', 'I made him do it and she let me go.', 'I suggest that he go home.']) expect(writingHints(s), s).toEqual([]);
  });
});

it('counts the words of a text the learner knows', () => {
  const fields = ['id', 'en', 'ru', 'level', 'pos', 'ix', 'lsrc'];
  const data = [['A1:cat', 'cat', 'кот', 'A1', 'noun', 0, ''], ['B2:fate', 'fate', 'судьба', 'B2', 'noun', 0, '']];
  const search = { fields, col: Object.fromEntries(fields.map((f, i) => [f, i])), byLemma: new Map(data.map((r) => [r[1], r])), byId: new Map(data.map((r) => [r[0], r])) };
  const rows = wordsOf(['The cats and fate.', 'Cat, Cat!'], { search });
  expect(rows).toEqual([['A1:cat', 'A1', 3], ['B2:fate', 'B2', 1]]);
  expect(knownShare(rows, new Map(), 'A2')).toBe(75);
  expect(knownShare(rows, new Map([['words:B2:fate', { status: 'learning' }]]), 'A1')).toBe(25);
  expect(knownShare([], new Map(), 'A1')).toBe(null);
  expect(fitOf(88)).toBe('в самый раз');
});

describe('Anki', () => {
  const items = [{ c: 'words', id: 'A1:cat', status: 'learning' }, { c: 'words', id: 'A1:dog', status: 'new' }, { c: 'custom', id: 'x', en: 'a\tb', ru: 'c' }];
  const rows = ankiRows(items, (k) => ({ en: k.split(':')[2], ru: 'кот', ipa: '/x/', ex: 'A <b> cat.', exRu: 'Кот.' }));
  it('takes started and own words', () => {
    expect(rows.map((r) => r[0])).toEqual(['a\tb', 'cat']);
    expect(ankiText(rows).split('\n').at(-1)).toBe('cat\tкот · /x/ · A <b> cat. · Кот.');
  });
  it('makes a package that SQLite can open', async () => {
    const files = unzipSync(await ankiPackage(rows));
    expect(strFromU8(files.media)).toBe('{}');
    const db = files['collection.anki2'];
    expect(strFromU8(db.subarray(0, 15))).toBe('SQLite format 3');
    const sqlite = await import('node:sqlite').catch(() => null);
    if (!sqlite?.DatabaseSync) return;
    const path = join(mkdtempSync(join(tmpdir(), 'anki-')), 'c.db');
    writeFileSync(path, db);
    expect(existsSync(path)).toBe(true);
    const c = new sqlite.DatabaseSync(path);
    expect(c.prepare('pragma integrity_check').get()).toEqual({ integrity_check: 'ok' });
    expect(c.prepare('select count(*) n from cards').get().n).toBe(4);
    expect(c.prepare('select flds from notes order by id desc limit 1').get().flds).toContain('A &lt;b&gt; cat.');
    c.close();
  });
  it('writes numbers as SQLite does', () => {
    expect(varint(300)).toEqual([130, 44]);
    expect([...record([null, 1, -1, 'я'])]).toEqual([5, 0, 9, 1, 17, 255, 209, 143]);
  });
});

describe('recall first', () => {
  const item = { key: 'words:A1:cat', id: 'A1:cat', collection: 'words', en: 'cat', ru: 'кот', pos: 'noun', level: 'A1', ex: 'The cat sleeps here.', exRu: 'Кот спит здесь.' };
  const options = ['кот', 'дом', 'лес', 'мяч'].map((text, i) => ({ key: text, text, correct: !i }));
  it('options wait for the learner', () => {
    updateSettings({ recallFirst: true });
    show(<ChoiceExercise item={item} options={options} autoplay={false} />);
    expect(root.textContent).not.toContain('лес');
    click('Показать варианты');
    expect(root.textContent).toContain('лес');
  });
  it('the sentence and the meaning wait too', () => {
    updateSettings({ recallFirst: true, hideSentence: true });
    show(<SentenceExercise item={item} autoplay={false} />);
    expect(root.textContent).not.toContain('sleeps');
    expect(root.textContent).toContain('Кот спит здесь.');
    click('Показать предложение');
    expect(root.textContent).toContain('sleeps');
    click('Показать значение');
    expect(root.querySelector('.ex-card__clue').textContent).toContain('кот');
  });
});

it('text size is kept and can be reset', () => {
  show(<TextSize />);
  const [size] = root.querySelectorAll('input');
  act(() => { size.value = '24'; size.dispatchEvent(new Event('input', { bubbles: true })); });
  expect(sizeStyle(settings.value.reader)).toEqual({ '--read-size': '1.5rem', '--read-line': 1.65 });
  click('Как было');
  expect(sizeStyle(settings.value.reader)).toBe(undefined);
});

it('culture notes are in Russian and found in any case', () => {
  for (const [k, v] of Object.entries(CULTURE)) { expect(k).toBe(k.toLowerCase()); expect(v).toMatch(/[а-яё]/i); }
  expect(cultureOf('Sorry')).toContain('Британцы');
  expect(cultureOf('toString')).toBe(null);
});
