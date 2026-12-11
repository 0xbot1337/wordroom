// F2: glossary lookup/lemmatiser, word wrapping, popover placement, the delegated host,
// translation spoiler, shuffle, relation grouping and collocation lists.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render } from 'preact';
import {
  lemmaCandidates, cleanToken, resolveToken, formNote, firstDefinition, collectionOfId, lookup, __clearGlossary,
} from '../src/lib/glossary.js';
import { tokenize, wrapWords, placePopover, wordSpans } from '../src/components/gloss-dom.js';
import { attachGloss } from '../src/components/GlossHost.jsx';
import { glossOpen, closeGloss } from '../src/components/gloss-state.js';
import { GlossText } from '../src/components/GlossText.jsx';
import { Translation, revealAllTranslations } from '../src/components/Translation.jsx';
import { hashUnit, runSearch, entriesFromSearch, stateFromQuery, queryFromState } from '../src/views/library/search.js';
import { groupRelations } from '../src/study/SemanticLinks.jsx';
import { collocationList } from '../src/study/WordDetails.jsx';
import { pickExample, pickDefinition } from '../src/views/library/random.js';
import { configureData } from '../src/lib/data.js';
import * as store from '../src/lib/store.js';
import { createStorage } from '../src/lib/storage.js';

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

describe('lemmatiser', () => {
  it('cleans tokens', () => {
    expect(cleanToken("Children's")).toBe('children');
    expect(cleanToken('Don’t')).toBe('do');
    expect(cleanToken('  -well- ')).toBe('well');
  });
  it('suggests lemmas for regular and irregular forms', () => {
    expect(lemmaCandidates('went')).toContain('go');
    expect(lemmaCandidates('studies')).toContain('study');
    expect(lemmaCandidates('boxes')).toContain('box');
    expect(lemmaCandidates('stopped')).toContain('stop');
    expect(lemmaCandidates('liked')).toContain('like');
    expect(lemmaCandidates('tried')).toContain('try');
    expect(lemmaCandidates('running')).toContain('run');
    expect(lemmaCandidates('making')).toContain('make');
    expect(lemmaCandidates('happier')).toContain('happy');
    expect(lemmaCandidates('cats')).toEqual(['cat']);
    expect(lemmaCandidates('children')).toContain('child');
  });
});

describe('resolveToken', () => {
  const rows = [['A1:go', 'go', 'идти', 'A1', 'verb', 0, 'wordroom'], ['A1:child', 'child', 'ребёнок', 'A1', 'noun', 1, 'wordroom'], ['B1:colour', 'colour', 'цвет', 'B1', 'noun', 2, 'cefrj']];
  const fields = ['id', 'en', 'ru', 'level', 'pos', 'ix', 'lsrc'];
  const col = Object.fromEntries(fields.map((f, i) => [f, i]));
  const search = { fields, col, rows, byId: new Map(rows.map((r) => [r[0], r])), byLemma: new Map(rows.map((r) => [r[1], r])) };
  it('prefers an exact headword, then forms.json, then the lemmatiser', () => {
    expect(resolveToken('go', { search }).via).toBe('exact');
    expect(resolveToken('Went', { search, forms: { went: 'A1:go' } })).toMatchObject({ id: 'A1:go', via: 'forms', lemma: 'go' });
    expect(resolveToken('went', { search })).toMatchObject({ id: 'A1:go', via: 'lemmatiser' });
    expect(resolveToken('children', { search })).toMatchObject({ id: 'A1:child' });
    expect(resolveToken('xyzzy', { search })).toBeNull();
  });
  it('builds the form note and picks definitions', () => {
    expect(formNote('went', 'go')).toBe('went → go');
    expect(formNote('go', 'go')).toBe('');
    expect(firstDefinition({ senses: [{ pos: 'verb' }, { def: 'to move' }] })).toBe('to move');
    expect(collectionOfId('pv-take-off')).toBe('phrasal');
    expect(collectionOfId('A1:go')).toBe('words');
  });
});

describe('lookup with data files', () => {
  const FILES = {
    'manifest.json': { version: 't', levels: ['A1'], chunkSize: 200, files: { levels: { A1: 'levels/A1.json' }, details: { A1: ['d0.json'] }, search: 'search.json', forms: 'forms.json', gloss: 'gloss.json' } },
    'search.json': { fields: ['id', 'en', 'ru', 'level', 'pos', 'ix', 'lsrc', 'fine'], rows: [['A1:go', 'go', 'идти', 'A1', 'verb', 0, 'wordroom', 'A1+']] },
    'levels/A1.json': { level: 'A1', words: [{ id: 'A1:go', en: 'go', ru: 'идти', pos: 'verb', ipa: 'ɡoʊ' }] },
    'd0.json': { 'A1:go': { senses: [{ def: 'to move' }] } },
    'forms.json': { went: 'A1:go' },
    'gloss.json': { 'A1:go': 'to move from one place to another' },
  };
  const fakeFetch = (files) => async (url) => {
    const name = String(url).replace('http://t.local/data/', '');
    const body = files[name];
    if (!body) return { ok: false, status: 404, headers: { get: () => 'application/json' }, json: async () => ({}) };
    return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => body };
  };
  beforeEach(() => { __clearGlossary(); });
  it('builds a popover entry for an inflected form', async () => {
    configureData({ base: 'http://t.local/data/', fetch: fakeFetch(FILES) });
    const e = await lookup('Went');
    expect(e).toMatchObject({ known: true, lemma: 'go', note: 'went → go', ipa: 'ɡoʊ', fine: 'A1+', def: 'to move from one place to another' });
  });
  it('works without forms.json and gloss.json', async () => {
    const { forms, gloss, ...files } = FILES.__proto__ ? { forms: 1, gloss: 1, ...FILES } : FILES;
    const m = { ...FILES['manifest.json'], files: { ...FILES['manifest.json'].files } };
    delete m.files.forms; delete m.files.gloss;
    configureData({ base: 'http://t.local/data/', fetch: fakeFetch({ ...files, 'manifest.json': m }) });
    const e = await lookup('went');
    expect(e).toMatchObject({ known: true, lemma: 'go', def: 'to move' });
    expect(await lookup('zzzz')).toMatchObject({ known: false });
  });
});

describe('word wrapping', () => {
  it('tokenizes Latin words only', () => {
    expect(tokenize("I don't know, привет well-known a").map((t) => t.word)).toEqual(['don\'t', 'know', 'well-known']);
  });
  it('wraps words once and keeps the text', () => {
    const el = document.createElement('p');
    el.innerHTML = 'He <b>went</b> home. <a href="#x">link text</a>';
    document.body.appendChild(el);
    const n = wrapWords(el);
    expect(n).toBe(3); // He, went, home; the link text is left alone
    expect(el.textContent).toBe('He went home. link text');
    el.remove();
  });
  it('does not wrap inside links or buttons', () => {
    const a = document.createElement('a');
    a.innerHTML = '<span data-gloss>inside link</span>';
    document.body.appendChild(a);
    expect(wrapWords(a.firstChild)).toBe(0);
    a.remove();
  });
  it('places the popover inside the viewport', () => {
    const vp = { w: 400, h: 600 };
    const below = placePopover({ left: 10, top: 100, right: 50, bottom: 120 }, { w: 340, h: 150 }, vp);
    expect(below.placement).toBe('below');
    expect(below.left).toBeGreaterThanOrEqual(8);
    const above = placePopover({ left: 380, top: 560, right: 395, bottom: 580 }, { w: 340, h: 150 }, vp);
    expect(above.placement).toBe('above');
    expect(above.left + above.width).toBeLessThanOrEqual(392);
    expect(above.top).toBeGreaterThanOrEqual(8);
  });
});

describe('GlossHost delegation', () => {
  let root;
  let detach;
  beforeEach(() => {
    root = document.createElement('div');
    document.body.appendChild(root);
    detach = attachGloss(document);
    closeGloss();
  });
  afterEach(() => {
    detach();
    render(null, root);
    root.remove();
    vi.useRealTimers();
  });
  it('wraps lazily on first pointer-over and opens on click', () => {
    render(<GlossText as="p" text="She went to London." />, root);
    const p = root.querySelector('[data-gloss]');
    expect(p.querySelector('.gw')).toBeNull(); // nothing wrapped until someone hovers
    p.dispatchEvent(new Event('pointerover', { bubbles: true }));
    expect(wordSpans(p).map((s) => s.textContent)).toEqual(['She', 'went', 'to', 'London']);
    wordSpans(p)[1].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(glossOpen.value).toMatchObject({ token: 'went', via: 'tap' });
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(glossOpen.value).toBeNull();
  });
  it('opens after the hover delay for a mouse and closes on Escape', () => {
    vi.useFakeTimers();
    render(<GlossText as="p" text="Good morning" />, root);
    const p = root.querySelector('[data-gloss]');
    p.dispatchEvent(new Event('pointerover', { bubbles: true }));
    const gw = wordSpans(p)[0];
    const ev = new Event('pointerover', { bubbles: true });
    ev.pointerType = 'mouse';
    gw.dispatchEvent(ev);
    vi.advanceTimersByTime(200);
    expect(glossOpen.value).toBeNull();
    vi.advanceTimersByTime(150);
    expect(glossOpen.value).toMatchObject({ token: 'Good', via: 'hover' });
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(glossOpen.value).toBeNull();
  });
  it('supports the keyboard: Enter on a focusable container, arrows, Enter opens', () => {
    render(<GlossText as="p" text="Open the door" focusable />, root);
    const p = root.querySelector('[data-gloss]');
    expect(p.tabIndex).toBe(0);
    p.focus();
    p.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    const spans = wordSpans(p);
    expect(document.activeElement).toBe(spans[0]);
    spans[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(spans[1]);
    spans[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(glossOpen.value).toMatchObject({ token: 'the', via: 'key' });
  });
  it('escapes plain text', () => {
    render(<GlossText as="p" text="a <b>x</b> & y" />, root);
    expect(root.querySelector('p').textContent).toBe('a <b>x</b> & y');
    expect(root.querySelector('b')).toBeNull();
  });
});

describe('Translation spoiler', () => {
  let root;
  beforeEach(async () => {
    store.__resetStore({ storage: createStorage({ memory: true }) });
    await store.load();
    store.updateSettings({ showTranslations: false });
    revealAllTranslations.value = false;
    root = document.createElement('div');
    document.body.appendChild(root);
  });
  afterEach(() => { render(null, root); root.remove(); revealAllTranslations.value = false; });
  it('hides the text until revealed, by click, setting or the page-wide switch', async () => {
    render(<Translation text="привет" />, root);
    expect(root.textContent).not.toContain('привет');
    root.querySelector('button').click();
    await tick(20);
    expect(root.textContent).toBe('привет');
    render(null, root);
    render(<Translation text="пока" />, root);
    expect(root.textContent).not.toContain('пока');
    revealAllTranslations.value = true;
    await tick(20);
    expect(root.textContent).toBe('пока');
    revealAllTranslations.value = false;
    store.updateSettings({ showTranslations: true });
    await tick(20);
    expect(root.textContent).toBe('пока');
  });
});

describe('shuffle', () => {
  const search = {
    fields: ['id', 'en', 'ru', 'level', 'pos', 'ix', 'lsrc', 'fine'],
    rows: Array.from({ length: 40 }, (_, i) => [`A1:w${i}`, `w${i}`, `р${i}`, i < 20 ? 'A1' : 'B1', 'noun', i, 'wordroom', i < 20 ? 'A1+' : 'B1']),
  };
  const entries = entriesFromSearch(search);
  it('is deterministic per seed and differs between seeds', () => {
    const a = runSearch(entries, { sort: 'shuffle', ctx: { seed: 5 } }).results.map((e) => e.id);
    const b = runSearch(entries, { sort: 'shuffle', ctx: { seed: 5 } }).results.map((e) => e.id);
    const c = runSearch(entries, { sort: 'shuffle', ctx: { seed: 6 } }).results.map((e) => e.id);
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
    expect([...a].sort()).toEqual(entries.map((e) => e.id).sort());
    expect(hashUnit(1, 1)).toBeGreaterThanOrEqual(0);
    expect(hashUnit(1, 1)).toBeLessThan(1);
  });
  it('filters by fine level and keeps seed/mode in the URL state', () => {
    const r = runSearch(entries, { sort: 'shuffle', filters: { fine: ['A1+'] }, ctx: { seed: 3 } });
    expect(r.total).toBe(20);
    const s = stateFromQuery({ mode: 'random', seed: '77', fn: 'A1+,B1,zz', sort: 'shuffle' });
    expect(s).toMatchObject({ mode: 'random', seed: 77, fine: ['A1+', 'B1'], sort: 'shuffle' });
    expect(queryFromState(s)).toMatchObject({ mode: 'random', seed: '77', fn: 'A1+,B1' });
    expect(queryFromState(stateFromQuery({}))).toEqual({});
  });
});

describe('word page data helpers', () => {
  it('groups relations in display order, strongest first', () => {
    const rel = {
      types: ['hyper', 'hypo', 'part', 'whole', 'assoc', 'syn', 'ant', 'colloc', 'family'],
      adj: { 'A1:door': [[4, 'A1:handle', 0.4], [0, 'A2:entrance', 0.9], [4, 'A1:lock', 0.8], [7, 'A1:x', 1], [1, 'B1:ghost', 0.5]] },
    };
    const names = { 'A1:handle': 'handle', 'A2:entrance': 'entrance', 'A1:lock': 'lock', 'A1:x': 'x' };
    const g = groupRelations(rel, 'A1:door', (id) => names[id] ?? null);
    expect(g.map((x) => x.label)).toEqual(['Общее понятие', 'Ассоциации']);
    expect(g[1].items.map((i) => i.en)).toEqual(['lock', 'handle']);
    expect(groupRelations(null, 'A1:door', () => 'x')).toEqual([]);
  });
  it('uses coll with translations, falling back to the old strings', () => {
    const withColl = collocationList(['my own'], { coll: [{ en: 'make a decision', ru: 'принять решение' }, { en: 'my own' }] });
    expect(withColl.map((c) => [c.text, c.ru, c.mine])).toEqual([['my own', '', true], ['make a decision', 'принять решение', false]]);
    const old = collocationList([], { collocations: ['take a break'] });
    expect(old).toEqual([{ text: 'take a break', ru: '', mine: false }]);
  });
  it('picks examples and definitions for cards', () => {
    expect(pickExample({ ex: 'Go!', exRu: 'Иди!' }, null)).toEqual({ en: 'Go!', ru: 'Иди!' });
    expect(pickExample({}, { examples: [{ en: 'I go.', ru: 'Я иду.' }] })).toEqual({ en: 'I go.', ru: 'Я иду.' });
    expect(pickExample({}, null)).toBeNull();
    expect(pickDefinition({ 'A1:go': 'to move' }, 'A1:go', null)).toBe('to move');
    expect(pickDefinition(null, 'A1:go', { senses: [{ def: 'x' }] })).toBe('x');
  });
});
