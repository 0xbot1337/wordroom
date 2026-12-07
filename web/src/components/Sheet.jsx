import { createPortal } from 'preact';
import { useId } from 'preact/hooks';
import { X } from 'lucide-preact';
import { cx } from './cx.js';
import { useModal } from './modal.js';

/**
 * Sheet: bottom sheet on phones; on wider screens `side="auto"` (default) becomes a right-side
 * panel, `side="bottom"` stays a centred bottom sheet. Same a11y as Dialog.
 *   <Sheet open={open} onClose={close} title="Ещё">…</Sheet>
 */
export function Sheet({ open, onClose, title, children, footer, side = 'auto', initialFocus, closeLabel = 'Закрыть', hideTitle = false, class: className }) {
  const { mounted, closing, panelRef, onKeyDown } = useModal({ open, onClose, initialFocus });
  const uid = useId();
  if (!mounted || typeof document === 'undefined') return null;
  const titleId = `sheet-${uid}-t`;
  return createPortal(
    <div class={cx('overlay', 'overlay--sheet', `overlay--${side}`, closing && 'is-closing')}>
      <div class="overlay__scrim" aria-hidden="true" onClick={onClose} />
      <div ref={panelRef} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} class={cx('sheet', `sheet--${side}`, className)} onKeyDown={onKeyDown}>
        <div class="sheet__handle" aria-hidden="true" />
        <header class="sheet__head">
          <h2 id={titleId} class={cx('sheet__title', hideTitle && 'visually-hidden')}>{title}</h2>
          <button type="button" class="icon-btn icon-btn--ghost icon-btn--m" aria-label={closeLabel} title={closeLabel} data-modal-close onClick={onClose}>
            <X class="icon-btn__icon" aria-hidden="true" />
          </button>
        </header>
        <div class="sheet__body">{children}</div>
        {footer && <footer class="sheet__foot">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}
