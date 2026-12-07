import { createPortal } from 'preact';
import { useId } from 'preact/hooks';
import { X } from 'lucide-preact';
import { cx } from './cx.js';
import { useModal } from './modal.js';

/**
 * Modal dialog (DESIGN.md §6): focus trap, Esc, returns focus, scrim rgba(8,14,28,.55).
 *   <Dialog open={open} onClose={close} title="Добавить слово" description="…"
 *     footer={<><Button variant="secondary" onClick={close}>Отмена</Button><Button>Сохранить</Button></>}>
 *     …form…
 *   </Dialog>
 * role: 'dialog' | 'alertdialog' (confirmations). dismissible=false: no Esc / scrim close.
 * size: 's' | 'm' | 'l'.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'm',
  role = 'dialog',
  dismissible = true,
  initialFocus,
  closeLabel = 'Закрыть',
  hideTitle = false,
  class: className,
}) {
  const { mounted, closing, panelRef, onKeyDown } = useModal({ open, onClose, initialFocus, dismissible });
  const uid = useId();
  if (!mounted || typeof document === 'undefined') return null;
  const titleId = `dlg-${uid}-t`;
  const descId = description ? `dlg-${uid}-d` : undefined;
  return createPortal(
    <div class={cx('overlay', 'overlay--dialog', closing && 'is-closing')}>
      <div class="overlay__scrim" aria-hidden="true" onClick={dismissible ? onClose : undefined} />
      <div
        ref={panelRef}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        tabIndex={-1}
        class={cx('dialog', `dialog--${size}`, className)}
        onKeyDown={onKeyDown}
      >
        <header class="dialog__head">
          <h2 id={titleId} class={cx('dialog__title', hideTitle && 'visually-hidden')}>{title}</h2>
          {dismissible && (
            <button type="button" class="icon-btn icon-btn--ghost icon-btn--m dialog__close" aria-label={closeLabel} title={closeLabel} data-modal-close onClick={onClose}>
              <X class="icon-btn__icon" aria-hidden="true" />
            </button>
          )}
        </header>
        {description && <p id={descId} class="dialog__desc">{description}</p>}
        <div class="dialog__body">{children}</div>
        {footer && <footer class="dialog__foot">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}

/**
 * Confirmation dialog for destructive or progress-losing actions.
 *   <ConfirmDialog open title="Закончить занятие?" text="Ответы сохранены, оставшиеся карточки вернутся завтра."
 *     confirmLabel="Закончить" onConfirm={leave} onClose={stay} tone="danger" />
 */
export function ConfirmDialog({ open, onClose, onConfirm, title, text, confirmLabel = 'Да', cancelLabel = 'Отмена', tone = 'primary' }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      description={text}
      size="s"
      role="alertdialog"
      initialFocus="[data-cancel]"
      footer={
        <>
          <button type="button" class="btn btn--secondary btn--m" data-cancel onClick={onClose}>
            <span class="btn__label">{cancelLabel}</span>
          </button>
          <button type="button" class={cx('btn', tone === 'danger' ? 'btn--danger' : 'btn--primary', 'btn--m')} onClick={onConfirm}>
            <span class="btn__label">{confirmLabel}</span>
          </button>
        </>
      }
    />
  );
}
