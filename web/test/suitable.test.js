// Example sentences of the open sources that the data build keeps away from students.
import { describe, it, expect } from 'vitest';
import { sweepExamples, unsuitable } from '../../pipeline/src/lib/suitable.js';

describe('unsuitable examples in the data build', () => {
  it('knows obscene and political sentences, and leaves ordinary ones', () => {
    for (const bad of ['Tom is a pathological asshole.', 'Do you masturbate often?', 'President Trump is very unpopular.', 'Why do people like to smell their own farts?']) expect(unsuitable(bad)).toBe(true);
    for (const ok of ['The class will assess the results.', 'Diamonds are the trump suit.', 'The star is too small to see with the naked eye.', 'He grew grapes and oilseed.']) expect(unsuitable(ok)).toBe(false);
  });

  it('cleans an entry and gives the card another example', () => {
    const e = { en: 'oversize', ru: 'слишком большой', ex: 'It looks like an oversized clit.', exRu: '…', details: {
      examples: [{ en: 'It looks like an oversized clit.', ru: '…', src: 'tatoeba' }, { en: 'She wore an oversize sweater.', ru: 'На ней был свитер оверсайз.', src: 'llm' }],
      senses: [{ def: 'too big', ex: [{ en: 'What an oversize ass!', ru: '…' }] }, { def: 'x', ex: [{ en: 'an oversize parcel', ru: 'негабаритная посылка' }] }] } };
    const condom = { en: 'condom', details: { examples: [{ en: 'Do not do it without a condom.', src: 'tatoeba' }, { en: 'A condom protects from infections.', ru: 'Презерватив защищает от инфекций.', src: 'llm' }] } };
    sweepExamples([e, condom]);
    expect(e).toMatchObject({ ex: 'She wore an oversize sweater.', exRu: 'На ней был свитер оверсайз.' });
    expect(e.details.examples).toHaveLength(1);
    expect(e.details.senses[0].ex).toBeUndefined();
    expect(e.details.senses[1].ex).toHaveLength(1);
    expect(condom.details.examples.map((x) => x.src)).toEqual(['llm']);
  });
});
