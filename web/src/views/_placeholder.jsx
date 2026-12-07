// Temporary scaffolding for views that are not built yet. A view replaces its placeholder
// with the real page; this file can be deleted once no view imports it.
import { X } from 'lucide-preact';
import { back } from '../lib/router.js';
import { useHotkeys } from '../lib/hotkeys.js';

/** Regular page: heading + one-line description + optional content. */
export function PlaceholderPage({ title, lead, children }) {
  return (
    <div class="page">
      <header class="page-head">
        <div class="page-head__text">
          <h1>{title}</h1>
          {lead && <p class="page-head__lead">{lead}</p>}
        </div>
      </header>
      {children}
    </div>
  );
}

/** Session-mode screen (no chrome): close button + heading. Esc closes. */
export function PlaceholderSession({ title, lead, children }) {
  useHotkeys({ Escape: () => back('/') });
  return (
    <div class="session">
      <div class="session__bar">
        <button type="button" class="icon-btn icon-btn--ghost icon-btn--m" aria-label="Закрыть" title="Закрыть" onClick={() => back('/')}>
          <X class="icon-btn__icon" aria-hidden="true" />
        </button>
      </div>
      <div class="session__body">
        <h1>{title}</h1>
        {lead && <p class="muted">{lead}</p>}
        {children}
      </div>
    </div>
  );
}
