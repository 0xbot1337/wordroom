// Renders the running walk (tour.js): a spotlight on the element of the step and a card beside it.
// The lit element can be pressed itself: that is the next step too.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { route, inBare, navigate } from '../../lib/router.js';
import { useMediaQuery } from '../../lib/hooks.js';
import { findOpen } from '../../lib/ui.js';
import { focusables } from '../../components/modal.js';
import { Button, cx } from '../../components/index.js';
import { headerV2, hubsAtHome } from '../../say/state.js';
import { nextStep, tour, finishTour } from './tour.js';

const PAD = 6;
const WAIT = 5000; // a page of the step may still be loading
const SETTLE = 4000; // and grow above the element

/** «Wordroom 2.0» shows the hubs on its home page: the tour of the site lights them up there. */
const AT_HOME = ['[data-nav="study"]', '[data-nav="words"]', '[data-nav="exams"]'];
const placed = (step) => (step.path && step.path !== '/' && headerV2.value && hubsAtHome.value && AT_HOME.includes(step.selectors?.[0]) ? { ...step, path: '/' } : step);

function findTarget(selectors = []) {
  for (const sel of selectors) {
    // The rail, the section bar and the tab bar can carry the same name; only one of them is visible.
    const el = [...document.querySelectorAll(sel)].find((e) => e.getClientRects().length > 0);
    if (el) return el;
  }
  return null;
}

/** Position of the card next to the spotlight; on phones it takes the half of the screen without it. */
function cardStyle(rect, phone) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  if (phone) return rect && rect.top + rect.height / 2 < vh / 2 ? { bottom: 'calc(var(--safe-bottom) + 16px)' } : { top: 'calc(var(--safe-top) + 16px)' };
  const w = 360;
  if (!rect) return { left: `${(vw - w) / 2}px`, top: `${Math.max(24, vh / 2 - 130)}px` };
  if (vw - rect.right > w + 24) return { left: `${rect.right + 16}px`, top: `${Math.min(Math.max(16, rect.top - 8), Math.max(16, vh - 260))}px` };
  const left = `${Math.min(Math.max(16, rect.left), vw - w - 16)}px`;
  if (rect.bottom + 240 < vh) return { left, top: `${rect.bottom + 16}px` };
  if (rect.top > 250) return { left, bottom: `${vh - rect.top + 16}px` };
  return { left, bottom: '16px' };
}

export function TourHost() {
  return tour.value && !inBare.value ? <Walk key={tour.value.steps[0].title} /> : null;
}

function Walk() {
  const { steps, i } = tour.value;
  const step = useMemo(() => placed(steps[i]), [steps, i]);
  const phone = !useMediaQuery('(min-width: 768px)');
  const [rect, setRect] = useState(null);
  const [ready, setReady] = useState(!step.selectors);
  const rootRef = useRef(null);
  const cardRef = useRef(null);
  const lit = useRef(null);
  const last = i === steps.length - 1;

  // Open the page of the step, then wait for its element: views are loaded on demand.
  useEffect(() => {
    let el = null;
    let timer;
    const box = () => {
      const r = el.getBoundingClientRect();
      const bottom = Math.min(r.bottom, r.top + window.innerHeight * 0.7);
      const next = { top: r.top - PAD, left: r.left - PAD, width: r.width + 2 * PAD, height: bottom - r.top + 2 * PAD, right: r.right + PAD, bottom: bottom + PAD };
      setRect((was) => (was && Object.keys(next).every((k) => Math.abs(was[k] - next[k]) < 0.5) ? was : next));
    };
    // The page can still replace the element while its data loads.
    const measure = () => {
      if (el && !el.isConnected) el = findTarget(step.selectors) ?? findTarget(step.fallback);
      if (!el) return;
      if (Date.now() - began < SETTLE) reveal();
      box();
    };
    const began = Date.now();
    const reveal = () => {
      const r = el.getBoundingClientRect();
      if (r.top < 80 || r.bottom > window.innerHeight - 80 || r.left < 0 || r.right > window.innerWidth) el.scrollIntoView?.({ block: r.height > window.innerHeight * 0.6 ? 'start' : 'center', inline: 'center' });
    };
    lit.current = null;
    const look = () => {
      el = findTarget(step.selectors) ?? (Date.now() - began > WAIT / 2 ? findTarget(step.fallback) : null);
      lit.current = el;
      if (!el) {
        if (step.selectors && Date.now() - began < WAIT) timer = setTimeout(look, 80);
        else { setRect(null); setReady(true); }
        return;
      }
      for (let d = el.closest('details'); d; d = d.parentElement?.closest('details')) d.open = true;
      reveal();
      box();
      setReady(true);
      timer = setInterval(measure, 250); // the page moves while it opens and loads
    };
    setReady(!step.selectors);
    const [path] = (step.path ?? '').split('?');
    if (path && (path !== route.peek().path || step.path.includes('?'))) navigate(step.path);
    look();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => { clearTimeout(timer); clearInterval(timer); window.removeEventListener('resize', measure); window.removeEventListener('scroll', measure, true); };
  }, [step, phone]);
  // While the page loads there is no card: the layer itself holds the focus.
  useEffect(() => { (ready ? cardRef : rootRef).current?.focus({ preventScroll: true }); }, [step, ready]);
  // After the walk the learner stands at the place they were led to.
  useEffect(() => {
    const before = document.activeElement;
    return () => {
      const el = lit.current?.isConnected ? focusables(lit.current.parentElement).find((x) => x === lit.current || lit.current.contains(x)) : null;
      const to = el ?? (before?.isConnected ? before : null);
      to?.focus?.({ preventScroll: true });
    };
  }, []);
  // The search lies under the dim: opening it ends the walk.
  useEffect(() => { if (findOpen.value) finishTour(); }, [findOpen.value]);

  const go = (dir) => {
    const n = nextStep(i, dir, steps.length);
    if (n.done) finishTour();
    else tour.value = { steps, i: n.index };
  };

  // On the window and before everyone else, so that the shortcuts of the page behind stay silent.
  const keys = useRef(null);
  keys.current = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); finishTour(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    else if (e.key === 'Tab') {
      const items = focusables(cardRef.current);
      if (!items.length) { e.preventDefault(); return; }
      const first = items[0];
      const lastEl = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === cardRef.current)) { e.preventDefault(); lastEl.focus(); }
      else if (!e.shiftKey && document.activeElement === lastEl) { e.preventDefault(); first.focus(); }
    }
  };
  useEffect(() => {
    const onKey = (e) => keys.current(e);
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  return (
    <div class="tour" ref={rootRef} tabIndex={-1}>
      <div class="tour__blocker" aria-hidden="true" />
      {rect && ready
        ? <div class="tour__spot" aria-hidden="true" onClick={() => go(1)} style={{ top: `${rect.top}px`, left: `${rect.left}px`, width: `${rect.width}px`, height: `${rect.height}px` }} />
        : <div class="tour__spot tour__spot--none" aria-hidden="true" />}
      {ready && (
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
          {steps.length > 1 && <p class="tour__step">Шаг {i + 1} из {steps.length}</p>}
          <h2 id="tour-title" class="tour__title">{step.title}</h2>
          <p id="tour-text" class="tour__text">{step.text}</p>
          {steps.length > 1 && (
            <div class="tour__dots" aria-hidden="true">
              {steps.map((x, k) => <span key={x.id} class={cx('tour__dot', k === i && 'is-on')} />)}
            </div>
          )}
          <div class="tour__actions">
            {last ? <span /> : <Button variant="ghost" onClick={finishTour}>Закрыть</Button>}
            <div class="tour__nav">
              {i > 0 && <Button variant="secondary" onClick={() => go(-1)}>Назад</Button>}
              <Button onClick={() => go(1)}>{last ? 'Понятно' : 'Дальше'}</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
