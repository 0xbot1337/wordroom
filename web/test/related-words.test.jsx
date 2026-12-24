import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { findExtra, findPhrase, termKey } from '../src/lib/glossary.js';
import { isReportable, reportWords, MAX_PER_DAY } from '../src/lib/word-reports.js';
import { api, serverAvailable } from '../src/lib/api.js';
import { settings } from '../src/lib/store.js';
import * as data from '../src/lib/data.js';
import { LemmaLink } from '../src/study/WordDetails.jsx';
import { glossOpen } from '../src/components/gloss-state.js';

beforeEach(() => { localStorage.clear(); settings.value = { ...settings.value, shareWords: true }; serverAvailable.value = true; });
afterEach(() => { render(null, document.body); vi.restoreAllMocks(); glossOpen.value = null; });

it('finds related words that have no entry, also by their form', () => {
  const extra = { gadabout: ['непоседа', 'B1:about', 'ˈɡædəbaʊt'], 'in support of': ['в поддержку', 'A1:for'] };
  expect(findExtra('gadabouts', extra)).toEqual({ term: 'gadabout', ru: 'непоседа', from: 'B1:about', ipa: 'ˈɡædəbaʊt' });
  expect(findExtra(termKey('In  support of'), extra).ru).toBe('в поддержку');
  expect(findExtra('constructor', extra)).toBeNull();
  expect(findPhrase('a lot of', { entries: [] }, { fields: ['id', 'en', 'ru', 'level', 'fine'], rows: [['c:lot-of', 'a lot of', 'много', 'A1', 'A1']] }))
    .toMatchObject({ collection: 'colloc', id: 'c:lot-of' });
});

it('makes a related word without an entry open the glossary with its translation', () => {
  vi.spyOn(data, 'peekLemma').mockReturnValue(null);
  act(() => render(<LemmaLink lemma="in support of" ru="в поддержку" />, document.body));
  const chip = document.querySelector('button.wd-chip--extra');
  expect(chip.textContent).toBe('in support of');
  act(() => chip.click());
  expect(glossOpen.value).toMatchObject({ token: 'in support of', term: true, ru: 'в поддержку', anchor: chip });
});

it('sends a missing word once per device, without a session', async () => {
  const post = vi.spyOn(api, 'post').mockResolvedValue({ accepted: 1 });
  expect(await reportWords(['sundialkit', 'sundialkit', 'Minsk', 'ab', 'x@y.z'])).toBe(1);
  expect(post.mock.calls[0]).toEqual(['/api/word-suggestions/anonymous', { words: ['sundialkit'] }, { anonymous: true }]);
  expect(await reportWords(['sundialkit'])).toBe(0);
  expect(post).toHaveBeenCalledTimes(1);
});

it('sends nothing when the learner switched it off, and retries words that failed', async () => {
  const post = vi.spyOn(api, 'post').mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ accepted: 1 });
  expect(await reportWords(['gadabouting'])).toBe(0);
  expect(await reportWords(['gadabouting'])).toBe(1);
  settings.value = { ...settings.value, shareWords: false };
  expect(await reportWords(['othermissing'])).toBe(0);
  expect(post).toHaveBeenCalledTimes(2);
});

it('splits long lists into requests of 30 and stops at the daily limit', async () => {
  const post = vi.spyOn(api, 'post').mockResolvedValue({ accepted: 30 });
  const letters = 'abcdefghijklmnopqrstuvwxyz';
  const many = Array.from({ length: MAX_PER_DAY + 50 }, (_, i) => `word${letters[i % 26]}${letters[Math.floor(i / 26) % 26]}`);
  expect(await reportWords(many)).toBe(MAX_PER_DAY);
  expect(Math.max(...post.mock.calls.map((c) => c[1].words.length))).toBe(30);
  expect(isReportable("rock 'n' roll")).toBe(false);
});
