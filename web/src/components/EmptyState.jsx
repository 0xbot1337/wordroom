import { CircleAlert, WifiOff } from 'lucide-preact';
import { cx } from './cx.js';
import { Button } from './Button.jsx';

/**
 * Empty state that says what to do next (DESIGN.md §8).
 *   <EmptyState icon={Star} title="Избранного пока нет"
 *     text="Нажми звёздочку на карточке слова, чтобы сохранить его сюда."
 *     action={<Button href="#/library">Открыть словарь</Button>} />
 */
export function EmptyState({ icon: Icon, title, text, action, children, tone = 'neutral', size = 'm', class: className }) {
  return (
    <div class={cx('empty', `empty--${tone}`, `empty--${size}`, className)}>
      {Icon && (
        <span class="empty__icon" aria-hidden="true">
          <Icon />
        </span>
      )}
      {title && <h2 class="empty__title">{title}</h2>}
      {text && <p class="empty__text">{text}</p>}
      {children}
      {action && <div class="empty__action">{action}</div>}
    </div>
  );
}

/**
 * Error state for failed loads (DataError / ApiError carry Russian messages).
 *   <ErrorState error={err} onRetry={reload} />
 */
export function ErrorState({ error, title, onRetry, retryLabel = 'Попробовать ещё раз', class: className }) {
  const offline = error?.code === 'network' || (typeof navigator !== 'undefined' && navigator.onLine === false);
  const heading = title ?? (offline ? 'Нет соединения' : error?.code === 'missing' ? 'Данные словаря не найдены' : 'Не получилось загрузить');
  const text = error?.message || 'Проверь соединение и попробуй ещё раз.';
  return (
    <EmptyState
      class={className}
      tone="bad"
      icon={offline ? WifiOff : CircleAlert}
      title={heading}
      text={text}
      action={onRetry && <Button variant="secondary" onClick={onRetry}>{retryLabel}</Button>}
    />
  );
}
