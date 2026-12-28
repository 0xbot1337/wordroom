import { afterEach, expect, it } from 'vitest';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import History from '../src/views/history/History.jsx';
import Adult from '../src/views/adult/Adult.jsx';
import { CHAPTERS } from '../src/views/history/chapters.js';
import { ORIGINS, originOf } from '../src/views/history/origins.js';
import { GROUPS, STRENGTH } from '../src/views/adult/words.js';
import { settings, updateSettings } from '../src/lib/store.js';

const root = document.createElement('div');
document.body.append(root);
const show = (node) => act(() => { render(null, root); render(node, root); });
afterEach(() => act(() => { updateSettings({ adult: null }); render(null, root); }));

it('every paragraph and origin has a translation', () => {
  const ru = /[а-яё]/i;
  for (const c of CHAPTERS) {
    for (const [en, tr] of c.p) { expect(en).not.toMatch(ru); expect(tr).toMatch(ru); }
    for (const q of c.check) expect(new Set(q).size).toBe(4);
  }
  for (const [w, [en, tr]] of Object.entries(ORIGINS)) { expect(w).toBe(w.toLowerCase()); expect(en).toBeTruthy(); expect(tr).toMatch(ru); }
  expect(originOf('Robot')[0]).toContain('Czech');
  expect(originOf('constructor')).toBe(null);
});
it('shows the chapters and a chapter with questions', () => {
  show(<History params={{}} />);
  expect(root.querySelectorAll('.hist-chapters li')).toHaveLength(CHAPTERS.length);
  show(<History params={{ chapter: 'vikings' }} />);
  expect(root.querySelector('h1').textContent).toBe('The Vikings');
  act(() => [...root.querySelectorAll('.hist-options button')].find((b) => b.textContent === 'window').click());
  expect(root.textContent).toContain('Верно.');
});
it('strong language stays closed until the age is confirmed', () => {
  show(<Adult />);
  expect(root.textContent).not.toContain('bullshit');
  act(() => root.querySelector('input[type=checkbox], [role=switch]').click());
  expect(settings.value.adult).toBe(null);
  act(() => [...document.querySelectorAll('button')].find((b) => b.textContent.includes('мне есть 18')).click());
  expect(settings.value.adult).toBeTruthy();
  expect(root.textContent).toContain('bullshit');
  for (const g of GROUPS) for (const w of g.words) { expect(w).toHaveLength(7); expect(STRENGTH[w[1]]).toBeTruthy(); }
});
