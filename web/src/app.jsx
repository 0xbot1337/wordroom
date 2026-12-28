// App shell (DESIGN.md §5): rail on tablet/desktop, top bar + tab bar + «Ещё» sheet on phones,
// Focus panel as a column on ≥ 1280 px (collapsible) and a sheet elsewhere. The chrome stays during
// study sessions; it disappears only on first-run onboarding (bare) or in the optional «Фокус-режим».
import { useEffect } from 'preact/hooks';
import { route, inSession, inBare } from './lib/router.js';
import { moreSheetOpen, focusSheetOpen, focusMode } from './lib/ui.js';
import { settings,user } from './lib/store.js';
import { useMediaQuery } from './lib/hooks.js';
import { ToastHost, cx } from './components/index.js';
import { GlossHost } from './components/GlossHost.jsx';
import { Rail, TopBar, TabBar, MoreSheet } from './shell/Chrome.jsx';
import { FocusColumn, FocusSheet, WordSheetHost } from './shell/Hosts.jsx';
import { FocusModeExit } from './shell/FocusMode.jsx';
import { RouteView } from './shell/RouteView.jsx';
import { TourHost } from './views/guide/TourHost.jsx';
import { isGerman } from './lib/courses.js';
import { PreviewHeader } from './say/Header.jsx';

function skipToMain(e) {
  // A plain href="#main" would be taken by the hash router.
  e.preventDefault();
  const main = document.getElementById('main');
  main?.focus();
  main?.scrollIntoView?.();
}

export function App() {
  const r = route.value;
  const bare = inBare.value;
  const session = inSession.value;
  const zen = session && focusMode.value;
  const preview = import.meta.env.MODE === 'redesign' && !isGerman(r, settings.value);
  const chrome = !preview && !bare && !zen;
  const compact = preview && !bare && !session;
  const tablet = useMediaQuery('(min-width: 768px)');
  const desktopWide = useMediaQuery('(min-width: 1280px)');
  const focusColumn = chrome && desktopWide;
  const collapsed = settings.value.focusCollapsed === true;

  // Focus mode only lives as long as the session.
  useEffect(() => { if (!session) focusMode.value = false; }, [session]);
  // Phone-only and sheet-only overlays close when the layout no longer needs them.
  useEffect(() => { if (tablet) moreSheetOpen.value = false; }, [tablet]);
  useEffect(() => { if (focusColumn || (!chrome && !compact)) focusSheetOpen.value = false; }, [focusColumn, chrome, compact]);

  return (
    <div class={cx('app', !chrome && 'app--session', session && 'app--in-session', focusColumn && 'app--focus', focusColumn && collapsed && 'app--focus-collapsed', r.meta?.wide && 'app--wide')}>
      <a class="skip-link" href="#main" onClick={skipToMain}>Перейти к содержимому</a>
      {chrome && <Rail />}
      {compact && <PreviewHeader />}
      <div class="app__body">
        {chrome && <TopBar />}
        <main id="main" class="main" tabIndex={-1}>
          <RouteView key={user.value?.id??'guest'} />
        </main>
      </div>
      {focusColumn && <FocusColumn collapsed={collapsed} />}
      {chrome && <TabBar />}
      {chrome && !tablet && <MoreSheet />}
      {(compact || (chrome && !focusColumn)) && <FocusSheet />}
      {zen && <FocusModeExit />}
      {!bare && <TourHost />}
      <WordSheetHost />
      <GlossHost />
      <ToastHost />
    </div>
  );
}
