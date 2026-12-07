import { X, CircleCheck, CircleAlert, Info } from 'lucide-preact';
import { toasts, dismiss, pause, resume } from '../lib/toast.js';
import { cx } from './cx.js';

const ICONS = { success: CircleCheck, error: CircleAlert, info: Info };

/** Renders lib/toast.js toasts in a polite live region. Mounted once by app.jsx. */
export function ToastHost() {
  const list = toasts.value;
  return (
    <div class="toasts" role="region" aria-label="Уведомления">
      <div class="toasts__live" aria-live="polite" aria-relevant="additions text">
        {list.map((t) => {
          const Icon = ICONS[t.tone] ?? Info;
          return (
            <div
              key={t.id}
              class={cx('toast', `toast--${t.tone}`)}
              onMouseEnter={() => pause(t.id)}
              onMouseLeave={() => resume(t.id)}
              onFocusIn={() => pause(t.id)}
              onFocusOut={() => resume(t.id)}
            >
              <Icon class="toast__icon" aria-hidden="true" />
              <p class="toast__text">{t.message}</p>
              {t.action && (
                <button
                  type="button"
                  class="toast__action"
                  onClick={() => {
                    dismiss(t.id);
                    t.action.onClick?.();
                  }}
                >
                  {t.action.label}
                </button>
              )}
              <button type="button" class="toast__close" aria-label="Закрыть уведомление" title="Закрыть" onClick={() => dismiss(t.id)}>
                <X aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
