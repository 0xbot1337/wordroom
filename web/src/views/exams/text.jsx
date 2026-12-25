// Text of the exam section: light markup, gaps, language of every piece.
import { GlossText } from '../../components/index.js';
import { parseMarkup } from '../grammar/model.js';
import { langOf, segments } from './model.js';

/**
 * Light markup, gaps and the language of every piece. `gloss` makes English words hoverable; inside a
 * running test it is off, and then nothing in the page reacts to a word.
 */
export function Txt({ text, gloss = true, as: Tag = 'span', class: className, ...rest }) {
  if (text == null || text === '') return null;
  const whole = langOf(text);
  const pieces = (s) => segments(s, whole === 'ru').map((p, i) => {
    if (p.gap) return <span key={i} class="exm-gap"><span class="visually-hidden"> пропуск </span></span>;
    return gloss ? <GlossText key={i} text={p.s} lang={p.lang} /> : <span key={i} lang={p.lang}>{p.s}</span>;
  });
  return (
    <Tag class={className} lang={whole} data-phrase-context={gloss ? '' : undefined} {...rest}>
      {parseMarkup(text).map((p, i) => {
        if (p.k === 'b') return <strong key={i}>{pieces(p.s)}</strong>;
        if (p.k === 'i') return <em key={i}>{pieces(p.s)}</em>;
        if (p.k === 'c') return <code key={i} class="lx-code">{p.s}</code>;
        return <span key={i}>{pieces(p.s)}</span>;
      })}
    </Tag>
  );
}
