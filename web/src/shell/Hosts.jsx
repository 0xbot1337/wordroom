// Shell-level overlays: the Focus panel (column ≥ 1280, sheet elsewhere) and the word sheet.
import { useEffect, useRef } from 'preact/hooks';
import { route } from '../lib/router.js';
import { findOpen, focusSheetOpen, wordSheet, closeWordSheet } from '../lib/ui.js';
import { Sheet, Skeleton } from '../components/index.js';
import { headerV2, hubsAtHome } from '../say/state.js';
import { Lazy } from './Lazy.jsx';

const loadFocus = () => import('../views/focus/FocusPanel.jsx');
const loadFind = () => import('../views/find/Find.jsx');
const loadWordSheet = () => import('../study/WordSheet.jsx').then((m) => ({ default: m.WordSheet }));

/** Right column on ≥ 1280 px (settings.focusPanel). */
export function FocusColumn() {
  return (
    <aside class="focus-col" aria-label="Фокус">
      <div class="focus-col__inner">
        <Lazy load={loadFocus} props={{ variant: 'column' }} fallback={<Skeleton lines={6} />} />
      </div>
    </aside>
  );
}

/** Focus panel as a sheet below 1280 px. Never rendered in session mode. */
export function FocusSheet() {
  const open = focusSheetOpen.value;
  const showNotes = !(headerV2.value && hubsAtHome.value); // «Wordroom 2.0» has the notes on its home page
  return (
    <Sheet open={open} onClose={() => { focusSheetOpen.value = false; }} title={showNotes ? 'Фокус' : 'Таймер и музыка'} side="auto">
      <Lazy load={loadFocus} props={{ variant: 'sheet', showNotes }} />
    </Sheet>
  );
}

/** Word details in a sheet (WordLink sheet mode → openWordSheet(id)). Closes on navigation. */
export function WordSheetHost() {
  const id = wordSheet.value;
  const last = useRef(id);
  if (id) last.current = id; // keep content during the exit animation
  const shown = last.current;
  const path = route.value.path;
  useEffect(() => { closeWordSheet(); }, [path]);
  if (!shown) return null;
  // Related words open inside the sheet with «Назад» (study/WordSheet).
  return <Lazy load={loadWordSheet} props={{ open: Boolean(id), onClose: closeWordSheet, id: shown }} fallback={null} />;
}

/** Search over the features of the site: Ctrl+K or the magnifier in the menu. */
export function FindHost() {
  const open = findOpen.value;
  const used = useRef(false);
  if (open) used.current = true;
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.code === 'KeyK') {
        e.preventDefault();
        findOpen.value = !findOpen.peek();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return used.current ? <Lazy load={loadFind} props={{ open, onClose: () => { findOpen.value = false; } }} fallback={null} /> : null;
}
