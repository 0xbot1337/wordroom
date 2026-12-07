import { LoaderCircle } from 'lucide-preact';
import { cx } from './cx.js';

/** Loading indicator. With `label` it is announced (role=status); without, it is decorative. */
export function Spinner({ size = 20, label, class: className }) {
  return (
    <span class={cx('spinner', className)} role={label ? 'status' : undefined} style={{ '--spinner-size': `${size}px` }}>
      <LoaderCircle aria-hidden="true" />
      {label && <span class="visually-hidden">{label}</span>}
    </span>
  );
}
