// Marks of the data build that tell exercises which sound-alikes may stand among the options.
import { describe, it, expect } from 'vitest';
import { differByEar, markSoundalikes } from '../../pipeline/src/lib/sound-alikes.js';

const word = (en, ru, ipa, soundalike = [], senses = []) => ({ en, ru, details: { ipa, soundalike, senses } });

describe('sound-alikes in the data build', () => {
  it('compares transcriptions without stress, length and other habits of notation', () => {
    expect(differByEar(word('meet', '', { uk: 'miːt', us: 'mit' }), word('meat', '', { us: 'mit' }))).toBe(false);
    expect(differByEar(word('ship', '', { us: 'ʃɪp' }), word('sheep', '', { us: 'ʃip' }))).toBe(true);
    expect(differByEar(word('gig', '', {}), word('jig', '', { us: 'dʒɪɡ' }))).toBe(false); // nothing to compare
    // The same sound in one accent is enough to leave the pair out.
    expect(differByEar(word('caught', '', { uk: 'kɔːt', us: 'kɑt' }), word('cot', '', { uk: 'kɒt', us: 'kɑt' }))).toBe(false);
  });

  it('marks what differs by ear and what shares a meaning', () => {
    const two = word('two', 'два', { us: 'tu' }, [{ en: 'too', ru: 'тоже' }, { en: 'toe', ru: 'палец ноги' }, { en: 'tu', ru: 'ту' }]);
    const been = word('been', 'был', { us: 'bɪn' }, [{ en: 'bean', ru: 'боб', note: 'Звучат одинаково, пишутся по-разному.' }, { en: 'bin', ru: 'ведро', note: 'Звучат почти одинаково.' }]);
    const extra = word('supplement', 'дополнение', { us: 'ˈsʌpləmənt' }, [{ en: 'complement', ru: 'сочетание' }]);
    markSoundalikes([two, been, extra, word('too', 'тоже', { us: 'tu' }), word('toe', 'палец ноги', { us: 'toʊ' }), word('bean', 'боб', { us: 'bin' }),
      word('bin', 'ведро', { us: 'bɪn' }), word('complement', 'сочетание', { us: 'ˈkɑmpləmənt' }, [], [{ ru: 'дополнение (к чему-то)' }])]);
    expect(two.details.soundalike.map((x) => [x.en, x.ear])).toEqual([['too', undefined], ['toe', 1], ['tu', undefined]]);
    expect(been.details.soundalike.map((x) => x.ear)).toEqual([undefined, undefined]);
    expect(extra.details.soundalike[0]).toMatchObject({ ear: 1, dup: 1 });
  });
});
