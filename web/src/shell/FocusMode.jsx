// «Фокус-режим»: hides the rail, tab bar and focus panel during a session until Esc or the button.
import { useEffect } from 'preact/hooks';
import { Maximize2, Minimize2 } from 'lucide-preact';
import { inSession } from '../lib/router.js';
import { focusMode } from '../lib/ui.js';
import { IconButton, cx } from '../components/index.js';

/** Toggle shown in the rail / top bar while a session runs. */
export function FocusModeButton({ class: className }) {
  if (!inSession.value) return null;
  return (
    <IconButton
      class={cx('focus-mode-btn', className)}
      icon={Maximize2}
      label="Фокус-режим: скрыть меню"
      onClick={() => { focusMode.value = true; }}
    />
  );
}

/** Small floating button + Esc while focus mode is on. */
export function FocusModeExit() {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"], [role="listbox"]')) return;
      // Capture phase: Esc brings the menu back first; the session's own «Закончить занятие?» waits for the next Esc.
      e.preventDefault();
      e.stopPropagation();
      focusMode.value = false;
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
  return (
    <button type="button" class="focus-mode-exit" title="Показать меню (Esc)" onClick={() => { focusMode.value = false; }}>
      <Minimize2 aria-hidden="true" />
      <span>Показать меню</span>
      <kbd class="kbd">Esc</kbd>
    </button>
  );
}
