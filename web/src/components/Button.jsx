import { cx } from './cx.js';
import { Label } from './Label.jsx';
import { Spinner } from './Spinner.jsx';

/**
 * Button (DESIGN.md §6).
 *   variant: 'primary' | 'secondary' | 'ghost' | 'danger' | 'soft'
 *   size: 'm' | 'l'
 *   loading: shows a spinner, keeps the width, ignores clicks
 *   icon / iconRight: lucide components
 *   href: renders a link styled as a button
 */
export function Button({
  variant = 'primary',
  size = 'm',
  loading = false,
  icon: Icon,
  iconRight: IconRight,
  block = false,
  href,
  type = 'button',
  disabled = false,
  onClick,
  class: className,
  children,
  ...rest
}) {
  const cls = cx('btn', `btn--${variant}`, `btn--${size}`, block && 'btn--block', loading && 'is-loading', className);
  const handle = (e) => {
    if (loading || disabled) {
      e.preventDefault();
      return;
    }
    onClick?.(e);
  };
  const content = (
    <>
      {Icon && <Icon class="btn__icon" aria-hidden="true" />}
      {children != null && children !== false && <span class="btn__label">{typeof children === 'string' ? <Label>{children}</Label> : children}</span>}
      {IconRight && <IconRight class="btn__icon" aria-hidden="true" />}
      {loading && <Spinner class="btn__spinner" size={18} />}
    </>
  );
  if (href) {
    return (
      <a class={cls} href={disabled ? undefined : href} aria-disabled={disabled || undefined} aria-busy={loading || undefined} onClick={handle} {...rest}>
        {content}
      </a>
    );
  }
  return (
    <button type={type} class={cls} disabled={disabled} aria-busy={loading || undefined} onClick={handle} {...rest}>
      {content}
    </button>
  );
}
