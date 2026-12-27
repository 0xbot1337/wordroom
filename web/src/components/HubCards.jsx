// The sections of a hub as cards: an icon, a name and one line about it.
import { href } from '../lib/router.js';
import { cx } from './cx.js';
import { preloadRoute } from '../routes.js';
import './hub-cards.css';

/** `compact`: names only, two in a row on a phone (the profile, where the rail already lists the sections). */
export function HubCards({ items, label, compact = false }) {
  return (
    <nav class={cx('hub-cards', compact && 'hub-cards--compact')} aria-label={label}>
      {items.map((item) => (
        <a key={item.name} class="hub-card card card--interactive" href={href(item.path)} data-nav={item.name.replace(/^de-/, '')} onMouseEnter={() => preloadRoute(item.name)}>
          <span class="hub-card__icon" aria-hidden="true"><item.icon /></span>
          <span class="hub-card__text"><strong>{item.label}</strong>{!compact && <span class="muted">{item.text}</span>}</span>
        </a>
      ))}
    </nav>
  );
}
