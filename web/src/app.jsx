// App shell (DESIGN.md §5): the main menu, the sections of the open hub, the page, and the «Фокус» panel as a column on
// ≥ 1280 px or a sheet elsewhere. The chrome stays during study sessions; it disappears only on first-run onboarding
// (bare) or in the optional «Фокус-режим».
import { useEffect } from 'preact/hooks';
import { route, inSession, inBare } from './lib/router.js';
import { focusSheetOpen, focusMode } from './lib/ui.js';
import { settings, user } from './lib/store.js';
import { useMediaQuery } from './lib/hooks.js';
import { headerV2, v2 } from './say/state.js';
import { ToastHost, cx } from './components/index.js';
import { GlossHost } from './components/GlossHost.jsx';
import { Rail, SectionNav, TopBar, TabBar } from './shell/Chrome.jsx';
import { FindHost, FocusColumn, FocusSheet, WordSheetHost } from './shell/Hosts.jsx';
import { FocusModeExit } from './shell/FocusMode.jsx';
import { RouteView } from './shell/RouteView.jsx';
import { TourHost } from './views/guide/TourHost.jsx';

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
  const chrome = !bare && !zen;
  const wide = useMediaQuery('(min-width: 1280px)');
  const Header = headerV2.value ? v2.value.SayHeader : null; // «Wordroom 2.0»: one header on every screen, with the timer and the music
  const column = !Header && chrome && wide && settings.value.focusPanel === true;

  // Focus mode only lives as long as the session.
  useEffect(() => { if (!session) focusMode.value = false; }, [session]);
  useEffect(() => { if (column || !chrome) focusSheetOpen.value = false; }, [column, chrome]);

  return (
    <div class={cx('app', !chrome && 'app--session', session && 'app--in-session', column && 'app--focus', r.meta?.wide && 'app--wide')}>
      <a class="skip-link" href="#main" onClick={skipToMain}>Перейти к содержимому</a>
      {chrome && (Header ? <Header /> : <Rail focusColumn={wide} />)}
      <div class="app__body">
        {chrome && !Header && <TopBar />}
        {chrome && <SectionNav />}
        <main id="main" class="main" tabIndex={-1}>
          <RouteView key={user.value?.id ?? 'guest'} />
        </main>
      </div>
      {column && <FocusColumn />}
      {chrome && <TabBar />}
      {chrome && !column && <FocusSheet />}
      {zen && <FocusModeExit />}
      {!bare && <TourHost />}
      {!bare && <FindHost />}
      <WordSheetHost />
      <GlossHost />
      <ToastHost />
    </div>
  );
}
