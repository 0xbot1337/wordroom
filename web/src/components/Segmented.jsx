import { useRef } from 'preact/hooks';
import { cx } from './cx.js';

/**
 * Segmented control (single choice) — a radiogroup with roving focus and arrow keys.
 *   <Segmented label="Тема" value={theme} onChange={setTheme}
 *     options={[{ value: 'system', label: 'Как в системе' }, { value: 'light', label: 'Светлая', icon: Sun }]} />
 */
export function Segmented({ options = [], value, onChange, label, size = 'm', block = false, class: className, ...rest }) {
  const ref = useRef(null);
  const enabled = options.filter((o) => !o.disabled);
  const move = (delta) => {
    if (!enabled.length) return;
    const i = enabled.findIndex((o) => o.value === value);
    const next = enabled[(i + delta + enabled.length) % enabled.length];
    onChange?.(next.value);
    requestAnimationFrame(() => ref.current?.querySelector(`[data-value="${CSS.escape(String(next.value))}"]`)?.focus());
  };
  const onKeyDown = (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
  };
  const hasChecked = options.some((o) => o.value === value);
  return (
    <div ref={ref} role="radiogroup" aria-label={label} class={cx('segmented', `segmented--${size}`, block && 'segmented--block', className)} onKeyDown={onKeyDown} {...rest}>
      {options.map((o, i) => {
        const checked = o.value === value;
        const Icon = o.icon;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked || (!hasChecked && i === 0) ? 0 : -1}
            disabled={o.disabled}
            data-value={String(o.value)}
            class={cx('segmented__item', checked && 'is-checked')}
            onClick={() => onChange?.(o.value)}
            title={o.hint}
          >
            {Icon && <Icon aria-hidden="true" />}
            <span>{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}
