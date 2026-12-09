// Russian translation hidden behind «Показать перевод» (spec/v3-plan.md F2): learners see English first.
// Shown right away when settings.showTranslations is on, or when `open` is passed.
//   <Translation text="забронировать столик" />            — inline spoiler
//   <Translation block text="Я посетил Лондон." />         — block (own line)
//   <Translation>{node}</Translation>                       — any content
import { useState } from 'preact/hooks';
import { settings } from '../lib/store.js';
import { cx } from './cx.js';

export function Translation({ text, children, block = false, open = false, label = 'Показать перевод', class: className }) {
  const [shown, setShown] = useState(false);
  const content = children ?? text;
  if (content == null || content === '') return null;
  const Tag = block ? 'div' : 'span';
  if (open || shown || settings.value.showTranslations) {
    return <Tag class={cx('tr', block && 'tr--block', 'is-open', className)} lang="ru">{content}</Tag>;
  }
  return (
    <Tag class={cx('tr', block && 'tr--block', className)}>
      <button type="button" class="tr__reveal" onClick={(e) => { e.stopPropagation(); setShown(true); }} aria-label={label}>
        {label}
      </button>
    </Tag>
  );
}
