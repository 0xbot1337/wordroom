// Shell-level overlays: the Focus panel (column ≥ 1280, sheet elsewhere) and the word sheet.
import { useEffect, useRef } from 'preact/hooks';
import { PanelRightOpen } from 'lucide-preact';
import { route } from '../lib/router.js';
import { updateSettings } from '../lib/store.js';
import { focusSheetOpen, wordSheet, closeWordSheet } from '../lib/ui.js';
import { Sheet, Skeleton } from '../components/index.js';
import { Lazy } from './Lazy.jsx';

const loadFocus = () => import('../views/focus/FocusPanel.jsx');
const loadWordSheet = () => import('../study/WordSheet.jsx').then((m) => ({ default: m.WordSheet }));

/** Right column on ≥ 1280 px (DESIGN.md §5). */
export function FocusColumn({ collapsed = false }) {
  if (collapsed) {
    // Slim vertical handle: one click brings the panel back (settings.focusCollapsed).
    return (
      <aside class="focus-col focus-col--collapsed" aria-label="Фокус">
        <button
          type="button"
          class="focus-handle"
          aria-expanded="false"
          title="Показать панель «Фокус»"
          onClick={() => updateSettings({ focusCollapsed: false })}
        >
          <PanelRightOpen aria-hidden="true" />
          <span class="focus-handle__label">Фокус</span>
        </button>
      </aside>
    );
  }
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
  return (
    <Sheet open={open} onClose={() => { focusSheetOpen.value = false; }} title="Фокус" side="auto">
      <Lazy load={loadFocus} props={{ variant: 'sheet' }} />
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
