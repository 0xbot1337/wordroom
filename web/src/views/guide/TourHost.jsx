// Coach-mark tour host: starts the tour once after onboarding and renders the spotlight + card.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { route, inBare } from '../../lib/router.js';
import { settings } from '../../lib/store.js';
import { useMediaQuery } from '../../lib/hooks.js';
import { Button, cx } from '../../components/index.js';
import {
  TOUR_STEPS, stepSelectors, shouldAutoStart, nextStep, tourOpen, tourStep, startTour, finishTour,
} from './tour.js';

const PAD = 6;

function findTarget(step, phone) {
  for (const sel of stepSelectors(step, phone)) {
    // The rail and the tab bar can both carry the same name; only one of them is visible.
    const el = [...document.querySelectorAll(sel)].find((e) => e.getClientRects().length > 0);
    if (el) return el;
  }
  return null;
}

/** Card position next to the spotlight rect (desktop); phones use CSS (bottom/top sheet). */
function cardStyle(rect, phone) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  if (phone) {
    const below = rect && rect.top < vh / 2;
    return below ? { bottom: '16px' } : { top: '16px' };
  }
  const w = 360;
  if (!rect) return { left: `${(vw - w) / 2}px`, top: `${Math.max(24, vh / 2 - 130)}px` };
  const spaceRight = vw - rect.right;
  let left;
  let top;
  if (spaceRight > w + 24) {
    left = rect.right + 16;
    top = Math.min(Math.max(16, rect.top - 8), vh - 260);
  } else {
    left = Math.min(Math.max(16, rect.left), vw - w - 16);
    top = rect.bottom + 16 > vh - 240 ? Math.max(16, rect.top - 230) : rect.bottom + 16;
  }
  return { left: `${left}px`, top: `${top}px` };
}

export function TourHost() {
  const bare = inBare.value;
  const path = route.value.path;
  const s = settings.value;
  // Auto start: once, after onboarding, on the Today page.
  useEffect(() => {
    if (tourOpen.peek() || !shouldAutoStart(s, path, bare)) return undefined;
    const t = setTimeout(() => { if (shouldAutoStart(settings.peek(), route.peek().path, inBare.peek())) startTour(); }, 1200);
    return () => clearTimeout(t);
  }, [s.onboardingDone, s.tour?.main, path, bare]);
  return tourOpen.value && !bare ? <Tour /> : null;
}

function Tour() {
  const phone = !useMediaQuery('(min-width: 768px)');
  const i = tourStep.value;
  const step = TOUR_STEPS[i];
  const [rect, setRect] = useState(null);
  const cardRef = useRef(null);
  const last = i === TOUR_STEPS.length - 1;

  const measure = () => {
    const el = findTarget(step, phone);
    if (!el) { setRect(null); return; }
    el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    const r = el.getBoundingClientRect();
    setRect({ top: r.top - PAD, left: r.left - PAD, width: r.width + 2 * PAD, height: r.height + 2 * PAD, right: r.right + PAD, bottom: r.bottom + PAD });
  };

  useLayoutEffect(() => { measure(); }, [i, phone]);
  useEffect(() => {
    const on = () => measure();
    window.addEventListener('resize', on);
    window.addEventListener('scroll', on, true);
    return () => { window.removeEventListener('resize', on); window.removeEventListener('scroll', on, true); };
  }, [i, phone]);
  useEffect(() => { cardRef.current?.focus({ preventScroll: true }); }, [i]);

  const go = (dir) => {
    const n = nextStep(i, dir);
    if (n.done) finishTour();
    else tourStep.value = n.index;
  };

  const onKeyDown = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); finishTour(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    else if (e.key === 'Tab') {
      const items = [...cardRef.current.querySelectorAll('button:not([disabled])')];
      if (!items.length) return;
      const first = items[0];
      const lastEl = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === cardRef.current)) { e.preventDefault(); lastEl.focus(); }
      else if (!e.shiftKey && document.activeElement === lastEl) { e.preventDefault(); first.focus(); }
    }
  };

  return (
    <div class="tour" onKeyDown={onKeyDown}>
      <div class="tour__blocker" aria-hidden="true" onClick={(e) => e.stopPropagation()} />
      {rect
        ? <div class="tour__spot" aria-hidden="true" style={{ top: `${rect.top}px`, left: `${rect.left}px`, width: `${rect.width}px`, height: `${rect.height}px` }} />
        : <div class="tour__spot tour__spot--none" aria-hidden="true" />}
      <div
        ref={cardRef}
        class="tour__card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-text"
        tabIndex={-1}
        style={cardStyle(rect, phone)}
      >
        <p class="tour__step">Шаг {i + 1} из {TOUR_STEPS.length}</p>
        <h2 id="tour-title" class="tour__title">{step.title}</h2>
        <p id="tour-text" class="tour__text">{step.text}</p>
        <div class="tour__dots" aria-hidden="true">
          {TOUR_STEPS.map((x, k) => <span key={x.id} class={cx('tour__dot', k === i && 'is-on')} />)}
        </div>
        <div class="tour__actions">
          <Button variant="ghost" onClick={finishTour}>Пропустить</Button>
          <div class="tour__nav">
            {i > 0 && <Button variant="secondary" onClick={() => go(-1)}>Назад</Button>}
            <Button onClick={() => go(1)}>{last ? 'Готово' : 'Дальше'}</Button>
          </div>
        </div>
      </div>
    </div>
  );
}
