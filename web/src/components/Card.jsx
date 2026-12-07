import { cx } from './cx.js';

/**
 * Bordered flat surface (DESIGN.md §4). With `href` (or as="button") the whole card is one
 * control: hover lifts 2px and the border turns --line-strong.
 *   padding: 's' | 'm' | 'l' | 'none'
 */
export function Card({ as, href, padding = 'm', interactive, class: className, children, ...rest }) {
  const Tag = href ? 'a' : as || 'div';
  const clickable = interactive ?? Boolean(href || Tag === 'button');
  return (
    <Tag
      class={cx('card', `card--pad-${padding}`, clickable && 'card--interactive', className)}
      href={href}
      type={Tag === 'button' ? rest.type || 'button' : undefined}
      {...rest}
    >
      {children}
    </Tag>
  );
}
