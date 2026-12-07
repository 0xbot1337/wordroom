import { cx } from './cx.js';

/**
 * Icon-only button. `label` is required: it becomes aria-label and the tooltip.
 *   variant: 'ghost' (default) | 'secondary' | 'primary' | 'soft'
 *   size: 'm' (44px target) | 's' (36px visual, 44px hit area)
 *   pressed: boolean → aria-pressed (toggle buttons, e.g. favourite)
 *   badge: true shows a small dot (e.g. "new")
 */
export function IconButton({ icon: Icon, label, variant = 'ghost', size = 'm', pressed, badge = false, href, class: className, children, ...rest }) {
  if (!label && typeof console !== 'undefined') console.warn('[wordroom] IconButton needs a label');
  const cls = cx('icon-btn', `icon-btn--${variant}`, `icon-btn--${size}`, className);
  const inner = (
    <>
      {Icon && <Icon class="icon-btn__icon" aria-hidden="true" />}
      {children}
      {badge && <span class="icon-btn__badge" aria-hidden="true" />}
    </>
  );
  if (href) {
    return (
      <a class={cls} href={href} aria-label={label} title={label} {...rest}>
        {inner}
      </a>
    );
  }
  return (
    <button type="button" class={cls} aria-label={label} title={label} aria-pressed={pressed === undefined ? undefined : Boolean(pressed)} {...rest}>
      {inner}
    </button>
  );
}
