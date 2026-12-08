// Links to the standalone legal pages (public/privacy.html, public/terms.html). Same tab: they link back home.
import { cx } from './cx.js';

const base = import.meta.env?.BASE_URL ?? '/';
export const PRIVACY_URL = `${base}privacy.html`;
export const TERMS_URL = `${base}terms.html`;

/** "Продолжая, ты соглашаешься с …" (consent) or a plain pair of links. */
export function LegalLinks({ consent = false, class: className }) {
  return (
    <p class={cx('legal-links', className)}>
      {consent ? 'Продолжая, ты соглашаешься с ' : null}
      <a href={TERMS_URL}>{consent ? 'условиями использования' : 'Условия использования'}</a>
      {consent ? ' и ' : ' · '}
      <a href={PRIVACY_URL}>{consent ? 'политикой конфиденциальности' : 'Политика конфиденциальности'}</a>
      {consent ? '.' : null}
    </p>
  );
}
