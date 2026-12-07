import { cx } from './cx.js';

/** The Wordroom monogram (same geometry as public/favicon.svg). Decorative unless `title` is set. */
export function Logo({ size = 32, title, class: className }) {
  return (
    <svg
      class={cx('logo', className)}
      viewBox="0 0 64 64"
      width={size}
      height={size}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : 'true'}
    >
      <rect width="64" height="64" rx="14" fill="var(--accent)" />
      <path d="M15.4 19.2 L23.7 44.8 L32 25.6 L40.3 44.8 L48.6 19.2" fill="none" stroke="var(--accent-ink)" stroke-width="4.8" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  );
}
