// App shell (DESIGN.md §5): rail on tablet/desktop, top bar + tab bar + «Ещё» sheet on phones,
// Focus panel as a column on ≥ 1280 px and a sheet elsewhere, no chrome in session mode.
import { useEffect } from 'preact/hooks';
import { route, inSession } from './lib/router.js';
import { moreSheetOpen, focusSheetOpen } from './lib/ui.js';
import { useMediaQuery } from './lib/hooks.js';
import { ToastHost, cx } from './components/index.js';
import { GlossHost } from './components/GlossHost.jsx';
import { Rail, TopBar, TabBar, MoreSheet } from './shell/Chrome.jsx';
import { FocusColumn, FocusSheet, WordSheetHost } from './shell/Hosts.jsx';
import { RouteView } from './shell/RouteView.jsx';

function skipToMain(e) {
  // A plain href="#main" would be taken by the hash router.
  e.preventDefault();
  const main = document.getElementById('main');
  main?.focus();
  main?.scrollIntoView?.();
}

export function App() {
  const r = route.value;
  const session = inSession.value;
  const tablet = useMediaQuery('(min-width: 768px)');
  const desktopWide = useMediaQuery('(min-width: 1280px)');
  const focusColumn = !session && desktopWide;

  // Phone-only and sheet-only overlays close when the layout no longer needs them.
  useEffect(() => { if (tablet) moreSheetOpen.value = false; }, [tablet]);
  useEffect(() => { if (focusColumn || session) focusSheetOpen.value = false; }, [focusColumn, session]);

  return (
    <div class={cx('app', session && 'app--session', focusColumn && 'app--focus', r.meta?.wide && 'app--wide')}>
      <a class="skip-link" href="#main" onClick={skipToMain}>Перейти к содержимому</a>
      {!session && <Rail />}
      <div class="app__body">
        {!session && <TopBar />}
        <main id="main" class="main" tabIndex={-1}>
          <RouteView />
        </main>
      </div>
      {focusColumn && <FocusColumn />}
      {!session && <TabBar />}
      {!session && !tablet && <MoreSheet />}
      {!session && !focusColumn && <FocusSheet />}
      <WordSheetHost />
      <GlossHost />
      <ToastHost />
    </div>
  );
}
