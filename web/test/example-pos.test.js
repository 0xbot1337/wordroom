import { expect, it } from 'vitest';
import { posIn, sortExamplesByPos } from '../../pipeline/src/lib/example-pos.js';

it('tells a verb from a noun by the words around it', () => {
  const of = (s, w) => posIn(s, new Set([w]));
  expect(of('All of a sudden, he proposed to me.', 'proposed')).toBe('verb');
  expect(of('He screwed up his courage and proposed to her.', 'proposed')).toBe('verb');
  expect(of('The proposed changes are good.', 'proposed')).toBe(null);
  expect(of('The plan was proposed to them.', 'proposed')).toBe(null);
  expect(of('They want to implement the plan.', 'implement')).toBe('verb');
  expect(of('The implement is old.', 'implement')).toBe('noun');
});

it('keeps examples of the taught part of speech and a fitting card sentence', () => {
  const ex = (en, ru) => ({ en, ru });
  const e = { id: 'x', en: 'fuse', pos: 'noun', ru: 'предохранитель', ex: 'They will fuse the wires.', exRu: 'Они спаяют провода.', details: { examples: [ex('They will fuse the wires.', 'Они спаяют провода.'), ex('The fuse is broken.', 'Предохранитель сломан.'), ex('Change the fuse.', 'Замени предохранитель.')] } };
  expect(sortExamplesByPos([e])).toEqual([]);
  expect([e.ex, e.details.examples.length]).toEqual(['The fuse is broken.', 2]);
});
