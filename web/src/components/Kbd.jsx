import { cx } from './cx.js';

/** Keyboard key hint: <Kbd>Пробел</Kbd>. Hidden on touch-only devices via CSS. */
export function Kbd({ children, class: className }) {
  return <kbd class={cx('kbd', className)}>{children}</kbd>;
}
