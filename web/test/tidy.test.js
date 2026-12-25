// Repairs that the data build makes on finished entries (pipeline/src/lib/tidy.js, ipa.js).
import { describe, it, expect } from 'vitest';
import { correct, tidyEntries, wholeColloc } from '../../pipeline/src/lib/tidy.js';
import { broadIpa } from '../../pipeline/src/lib/ipa.js';

describe('repairs of finished entries', () => {
  it('keeps one plain transcription', () => {
    expect(broadIpa('pleɪ̯ pɫ̥eɪ̯ ~ pʰɫeɪ̯', 'play')).toBe('pleɪ');
    expect(broadIpa('ˈsɪti ˈsɪɾi', 'city')).toBe('ˈsɪti');
    expect(broadIpa('ˈlæɾɚ', 'ladder')).toBe('ˈlædɚ');
    expect(broadIpa('bɐt', 'but')).toBe('bʌt');
    expect(broadIpa('əˈweɪ', 'away')).toBe('əˈweɪ');
    expect(broadIpa('ɹɒŋ ˈnɐmbə', 'wrong number')).toBe('ɹɒŋ ˈnʌmbə');
  });

  it('completes collocations cut out of a sentence', () => {
    expect(wholeColloc('lost weight', 'похудеть')).toBe('lose weight');
    expect(wholeColloc('into account', 'принимать во внимание')).toBe('take into account');
    expect(wholeColloc('left hand', 'левая рука')).toBe('left hand');
  });

  it('drops examples of another word or part of speech and repeats, and mends the Russian', () => {
    const adj = { id: 'C2:constrained', en: 'constrained', pos: 'adj', ex: 'The budget constrained the team.', exRu: 'Бюджет ограничивал команду.', details: { examples: [
      { en: 'The budget constrained the team.', ru: 'Бюджет ограничивал команду.' }, { en: 'He felt constrained by the rules.', ru: 'Том - шпион.' }, { en: 'a constrained smile', ru: 'драка с школьным другом' }] } };
    const sup = { id: 'B2:sup', en: 'sup', pos: 'verb', details: { examples: [{ en: 'The soup was delicious.', ru: 'Суп был вкусный.' }, { en: 'They supped late.', ru: 'Они поздно поужинали.' }] } };
    tidyEntries([adj, sup]);
    expect(adj.details.examples.map((x) => x.ru)).toEqual(['Том — шпион.', 'драка со школьным другом']);
    expect(adj.ex).toBe('He felt constrained by the rules.');
    expect(sup.details.examples).toHaveLength(1);
  });

  it('applies the corrections by hand', () => {
    const e = { id: 'A1:x', en: 'x', ex: 'Old.', exRu: 'Старый.', details: { tip: 'a b', examples: [{ en: 'Old.', ru: 'Старый.' }, { en: 'Bad.', ru: 'Плохой.' }], coll: [{ en: 'one', ru: '1' }, { en: 'two', ru: '2' }], synonyms: ['y'] } };
    correct(e, { ipa: { x: 'eks' }, ru: { 'Плохой.': null }, entries: { 'A1:x': { ex: { 'Old.': { en: 'New.', ru: 'Новый.' } }, coll: { one: 'один', two: null }, without: ['y'], text: [['b', 'c']] } } });
    expect(e).toMatchObject({ ex: 'New.', exRu: 'Новый.', ipa: 'eks', details: { tip: 'a c', examples: [{ en: 'New.', ru: 'Новый.' }], coll: [{ en: 'one', ru: 'один' }] } });
    expect(e.details.synonyms).toBeUndefined();
  });
});
