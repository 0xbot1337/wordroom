import { expect, it, vi } from 'vitest';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { seededRng } from '../../lib/session.js';
import { conversation } from './dialogues.js';
import { story, levels } from './reading.js';
import { Activities } from './Practice.jsx';

it.each(levels)('shuffles each key independently when replaying the same %s material', level => {
  const rand = vi.spyOn(Math, 'random').mockImplementation(seededRng(71));
  try {
    for (const make of [
      () => story({ items: new Map(), level, picked: 'The last train' }),
      () => conversation('life', 0, level, 'В ресторане'),
    ]) {
      const pairs = new Set();
      for (let i=0; i<128; i++) {
        const { questions } = make();
        pairs.add(questions.slice(0,2).map(q => q.options.indexOf(q.answer)).join());
      }
      expect(pairs.size).toBe(level === 'A1' ? 4 : 9);
    }
  } finally { rand.mockRestore(); }
});

it('keeps option order on re-render and draws again for each grammar question', () => {
  const root = document.createElement('div');
  const mount = () => act(() => render(<Activities tasks={['fix']} topic="prep"/>, root));
  const options = () => [...root.querySelectorAll('.path-option span')].map(e => e.textContent);
  const rand = vi.spyOn(Math, 'random').mockReturnValue(0.99);
  try {
    mount();
    const before = options();
    rand.mockReturnValue(0);
    mount();
    expect(options()).toEqual(before);
    act(() => render(null, root));
    rand.mockReturnValueOnce(0.99).mockReturnValueOnce(0.99);
    mount();
    expect(options()).toEqual(['on', 'at', 'in']);
    act(() => root.querySelector('.path-option').click());
    expect(options()).toEqual(before);
    act(() => root.querySelector('.btn').click());
    expect(options()).toEqual(['on', 'in', 'at']);
  } finally {
    rand.mockRestore();
    act(() => render(null, root));
  }
});
