import { cx } from './cx.js';

const ratio = (value, max) => (max > 0 ? Math.min(1, Math.max(0, value / max)) : 0);

/**
 * Linear progress. `label` is required for screen readers (e.g. «Прогресс занятия»).
 *   tone: 'accent' | 'good' | 'warn'; size: 's' (session bar, 4px) | 'm' (8px)
 *   valueText: spoken value, e.g. «7 из 20»
 */
export function ProgressBar({ value = 0, max = 100, label, valueText, tone = 'accent', size = 'm', class: className }) {
  const r = ratio(value, max);
  return (
    <div
      class={cx('progress', `progress--${tone}`, `progress--${size}`, className)}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.round(Math.min(max, Math.max(0, value)))}
      aria-valuetext={valueText}
    >
      <span class="progress__fill" style={{ transform: `scaleX(${r})` }} />
    </div>
  );
}

/**
 * Circular progress with optional centre content.
 *   <ProgressRing value={6} max={10} label="Цель дня">6/10</ProgressRing>
 */
export function ProgressRing({ value = 0, max = 100, size = 64, stroke = 6, label, valueText, tone = 'accent', children, class: className }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = ratio(value, max);
  return (
    <div
      class={cx('ring', `ring--${tone}`, className)}
      style={{ width: `${size}px`, height: `${size}px` }}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.round(Math.min(max, Math.max(0, value)))}
      aria-valuetext={valueText}
    >
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} aria-hidden="true">
        <circle class="ring__track" cx={size / 2} cy={size / 2} r={r} stroke-width={stroke} fill="none" />
        <circle
          class="ring__fill"
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke-width={stroke}
          fill="none"
          stroke-dasharray={c}
          stroke-dashoffset={c * (1 - p)}
          stroke-linecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      {children != null && <span class="ring__label">{children}</span>}
    </div>
  );
}
