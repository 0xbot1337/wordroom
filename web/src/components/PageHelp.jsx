import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { CircleHelp } from 'lucide-preact';
import { href } from '../lib/router.js';
import { cx } from './cx.js';

/**
 * Small «?» for page heads: a popover with a short tip and a link to the guide.
 *   <PageHelp title="Занятие дня">Сначала повторения, потом новое.</PageHelp>
 */
export function PageHelp({ title = 'Что это за страница?', children, guide = true, class: className }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const uid = useId();
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (!rootRef.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => {
      if (e.key === 'Escape') { setOpen(false); rootRef.current?.querySelector('button')?.focus(); e.stopPropagation(); }
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open]);
  return (
    <span ref={rootRef} class={cx('page-help', className)}>
      <button
        type="button"
        class="icon-btn icon-btn--ghost icon-btn--s"
        aria-expanded={open}
        aria-controls={open ? `ph-${uid}` : undefined}
        aria-label={`Подсказка: ${title}`}
        title="Подсказка"
        onClick={() => setOpen((v) => !v)}
      >
        <CircleHelp class="icon-btn__icon" aria-hidden="true" />
      </button>
      {open && (
        <div id={`ph-${uid}`} class="page-help__panel" role="region" aria-label={title}>
          <p><strong>{title}</strong></p>
          <p class="muted">{children}</p>
          {guide && <a class="page-help__more" href={href('/guide')} onClick={() => setOpen(false)}>Подробнее в гайде</a>}
        </div>
      )}
    </span>
  );
}
