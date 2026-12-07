import { cx } from './cx.js';

/**
 * Placeholder shapes for waits. They stay invisible for the first 300 ms (DESIGN.md §6:
 * only for waits > 300 ms), so fast loads never flash.
 *   <Skeleton lines={3} />            text lines
 *   <Skeleton height={160} />         block
 *   <Skeleton variant="card" />       card-sized block
 * Wrap the loading region with aria-busy="true"; skeletons are aria-hidden.
 */
export function Skeleton({ lines = 0, width, height, variant = 'block', radius, delay = 300, label = 'Загружаем…', class: className }) {
  const style = { '--sk-delay': `${delay}ms` };
  if (width != null) style.width = typeof width === 'number' ? `${width}px` : width;
  if (height != null) style.height = typeof height === 'number' ? `${height}px` : height;
  if (radius != null) style.borderRadius = typeof radius === 'number' ? `${radius}px` : radius;
  return (
    <div class={cx('skeleton-wrap', className)} style={{ '--sk-delay': `${delay}ms` }}>
      <span class="visually-hidden" role="status">{label}</span>
      {lines > 0 ? (
        <div class="skeleton-lines" aria-hidden="true">
          {Array.from({ length: lines }, (_, i) => (
            <span key={i} class="skeleton skeleton--line" style={{ ...style, width: i === lines - 1 && lines > 1 ? '62%' : style.width }} />
          ))}
        </div>
      ) : (
        <span class={cx('skeleton', `skeleton--${variant}`)} style={style} aria-hidden="true" />
      )}
    </div>
  );
}
