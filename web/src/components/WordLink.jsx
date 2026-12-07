import { useEffect, useState } from 'preact/hooks';
import { cx } from './cx.js';
import { href } from '../lib/router.js';
import { findLemma } from '../lib/data.js';
import { openWordSheet } from '../lib/ui.js';

export const wordHref = (id) => href(`/word/${encodeURIComponent(id)}`);

/**
 * Link to a word.
 *   <WordLink id="A1:you">you</WordLink>          → #/word/A1%3Ayou
 *   <WordLink lemma="happy" />                     → resolved via search.json; plain text if unknown
 *   <WordLink id={id} sheet>…</WordLink>           → opens the word sheet over the current page
 */
export function WordLink({ id: idProp, lemma, sheet = false, children, class: className, ...rest }) {
  const [resolved, setResolved] = useState(idProp ?? null);
  useEffect(() => {
    if (idProp) { setResolved(idProp); return undefined; }
    if (!lemma) return undefined;
    let alive = true;
    findLemma(lemma).then((row) => { if (alive) setResolved(row?.id ?? null); }, () => {});
    return () => { alive = false; };
  }, [idProp, lemma]);
  const text = children ?? lemma;
  if (!resolved) return <span class={cx('word-link', 'word-link--plain', className)}>{text}</span>;
  const onClick = sheet
    ? (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
        e.preventDefault();
        openWordSheet(resolved);
      }
    : undefined;
  return (
    <a class={cx('word-link', className)} href={wordHref(resolved)} onClick={onClick} {...rest}>
      {text}
    </a>
  );
}
