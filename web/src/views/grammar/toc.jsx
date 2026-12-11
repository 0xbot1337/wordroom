// Contents list with scroll-spy, shared by grammar lessons and speaking topics.
import { useEffect, useState } from 'preact/hooks';
import { ListTree } from 'lucide-preact';
import { cx } from '../../components/index.js';
import { sectionDomId, stripMarkup } from './model.js';

/** Section list; highlights the one in view. */
export function Toc({ sections, active, onPick, class: className }) {
  return (
    <nav class={cx('gl-toc', className)} aria-label="Содержание">
      <p class="gl-toc__title"><ListTree aria-hidden="true" /> Содержание</p>
      <ol class="gl-toc__list">
        {sections.map((s, i) => (
          <li key={i}>
            <button type="button" class={cx('gl-toc__link', active === i && 'is-active')} aria-current={active === i ? 'location' : undefined} onClick={() => onPick(i)}>
              {stripMarkup(s.title)}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** Scroll-spy over the sections: index of the section nearest the top. */
export function useActiveSection(count, deps = []) {
  const [active, setActive] = useState(0);
  useEffect(() => {
    if (!count || typeof IntersectionObserver === 'undefined') return undefined;
    const seen = new Map();
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) seen.set(e.target.id, e.isIntersecting ? e.boundingClientRect.top : null);
      let best = null;
      for (let i = 0; i < count; i++) {
        const top = seen.get(sectionDomId(i));
        if (top != null && (best == null || top < best.top)) best = { i, top };
      }
      if (best) setActive(best.i);
    }, { rootMargin: '-72px 0px -65% 0px' });
    for (let i = 0; i < count; i++) {
      const el = document.getElementById(sectionDomId(i));
      if (el) io.observe(el);
    }
    return () => io.disconnect();
  }, [count, ...deps]);
  return [active, setActive];
}

export function scrollToSection(i) {
  const el = document.getElementById(sectionDomId(i));
  if (!el) return;
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  el.focus?.({ preventScroll: true });
}
