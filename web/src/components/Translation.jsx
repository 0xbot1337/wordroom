// Russian translation hidden behind a spoiler pill (spec/v3-plan.md F2): learners see English first.
// Shown right away when settings.showTranslations is on, when `open` is passed, or while the page-wide
// «Показать все переводы» switch (revealAllTranslations) is on.
//   <Translation text="забронировать столик" />            — inline spoiler
//   <Translation block text="Я посетил Лондон." />         — block (own line)
//   <Translation>{node}</Translation>                       — any content
// The translation text is not in the DOM until it is revealed (no peeking through the inspector or
// a screen reader). After a click the focus moves onto the revealed text, so keyboard users do not lose place.
import { useEffect, useRef, useState } from 'preact/hooks';
import { signal } from '@preact/signals';
import { Eye } from 'lucide-preact';
import { settings } from '../lib/store.js';
import { cx } from './cx.js';
import './gloss.css';

/** Page-wide switch: the word page sets it from «Показать все переводы» and clears it on leaving. */
export const revealAllTranslations = signal(false);

export function Translation({ text, children, block = false, open = false, label = 'Показать перевод', class: className }) {
  const [shown, setShown] = useState(false);
  const textRef = useRef(null);
  const wasClicked = useRef(false);
  const content = children ?? text;
  const visible = shown || open || revealAllTranslations.value || settings.value.showTranslations;
  useEffect(() => {
    if (shown && wasClicked.current) { wasClicked.current = false; textRef.current?.focus({ preventScroll: true }); }
  }, [shown]);
  if (content == null || content === '') return null;
  const Tag = block ? 'div' : 'span';
  if (visible) {
    return <Tag ref={textRef} tabIndex={shown ? -1 : undefined} class={cx('tr', block && 'tr--block', 'is-open', className)} lang="ru">{content}</Tag>;
  }
  return (
    <Tag class={cx('tr', block && 'tr--block', className)}>
      <button
        type="button"
        class="tr__reveal"
        onClick={(e) => { e.stopPropagation(); wasClicked.current = true; setShown(true); }}
        aria-label={label}
      >
        <Eye aria-hidden="true" />
        <span>{label}</span>
      </button>
    </Tag>
  );
}
