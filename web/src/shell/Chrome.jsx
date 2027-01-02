// Shell chrome: the main menu (side rail or top menu on wide screens, tab bar or dock on phones) and the bar of
// sections of the open hub. Which of them shows is decided in CSS by data-layout on <html> (styles/looks.css).
import { useEffect, useRef, useState } from 'preact/hooks';
import { Ellipsis, Headphones, Search } from 'lucide-preact';
import { courseOf } from '../lib/courses.js';
import { settings, updateSettings, user } from '../lib/store.js';
import { route, href, inSession } from '../lib/router.js';
import { focusSheetOpen, findOpen, pageTitle } from '../lib/ui.js';
import { preloadRoute } from '../routes.js';
import { Logo, IconButton, Sheet, cx } from '../components/index.js';
import { Label } from '../components/Label.jsx';
import { immersed, peekRussian } from '../lib/immersion.js';
import { Avatar } from '../components/Avatar.jsx';
import { CourseSwitch } from './CourseSwitch.jsx';
import { lookOf } from '../lib/looks.js';
import { headerV2, hubsAtHome, styleV2, v2 } from '../say/state.js';
import { HUBS, GERMAN_HUBS, soonHubs, longMenu, itemActive, hubActive, hubOf } from './nav.js';
import { FocusModeButton } from './FocusMode.jsx';
import { StatusBadge } from './Status.jsx';

export const preload = (item) => () => { if (item.name) preloadRoute(item.name); };
export const currentHubs = () => {
  const course = courseOf(route.value, settings.value);
  return course === 'en' ? HUBS : course === 'de' ? GERMAN_HUBS : soonHubs(course);
};
/** «Старое оформление»: the long menu instead of the five hubs. */
const longMenuOn = () => lookOf(settings.value).layout === 'old';
/** «Wordroom 2.0»: the header lists the sections of the profile, its home page the other hubs. */
export const profileInHeader = () => headerV2.value && hubsAtHome.value && currentHubs() === HUBS;

/** The icon of a hub; the profile shows the learner's avatar once they are signed in. */
function HubIcon({ hub }) {
  if (hub.id === 'profile' && user.value) return <Avatar user={user.value} size="s" class="avatar--nav" />;
  if (hub.id === 'profile' && styleV2.value && v2.value) return <span class="avatar avatar--s avatar--nav sd-guest" />;
  return <hub.icon aria-hidden="true" />;
}

function HubLink({ hub, path, class: className, labelClass }) {
  return (
    <a
      class={className}
      href={href(hub.path)}
      aria-current={hubActive(hub, path) ? 'page' : undefined}
      title={hub.label}
      data-nav={hub.id}
      onMouseEnter={preload(hub)}
      onFocus={preload(hub)}
    >
      <span class={`${className}-icon`}><HubIcon hub={hub} /></span>
      <span class={labelClass}><Label>{hub.label}</Label></span>
    </a>
  );
}

const SectionLink = ({ item, path, class: className, onClick }) => (
  <a
    class={className}
    onClick={onClick}
    href={href(item.path)}
    aria-current={itemActive(item, path) ? 'page' : undefined}
    data-nav={item.name.replace(/^de-/, '')}
    onMouseEnter={preload(item)}
    onFocus={preload(item)}
  >
    <item.icon aria-hidden="true" />
    <span><Label>{item.label}</Label></span>
  </a>
);

/** With labels in another language: everything back to Russian while it is on. */
export function RussianButton() {
  if (!immersed()) return null;
  return <button type="button" class="lang-switch lang-peek" aria-pressed={peekRussian.value} aria-label="Показать подписи по-русски" title="Подписи по-русски" onClick={() => { peekRussian.value = !peekRussian.value; }}>RU</button>;
}

export function FindButton({ class: className }) {
  return (
    <IconButton class={className} icon={Search} label="Поиск по сайту" title="Поиск по сайту (Ctrl+K)" data-nav="find" aria-haspopup="dialog" aria-expanded={findOpen.value} onClick={() => { findOpen.value = true; }} />
  );
}

/** Music, timer and notes: the panel beside the page on wide screens, a sheet elsewhere. */
function FocusButton({ column }) {
  const shown = column ? settings.value.focusPanel === true : focusSheetOpen.value;
  return (
    <IconButton
      icon={Headphones}
      label="Фокус: музыка, таймер, заметки"
      data-nav="focus"
      aria-expanded={shown}
      onClick={() => { if (column) updateSettings({ focusPanel: !shown }); else focusSheetOpen.value = true; }}
    />
  );
}

/** Tools of the shell: search, focus panel, language, sync state. */
function Tools({ focusColumn }) {
  return (
    <>
      <StatusBadge compact />
      <RussianButton />
      <FindButton />
      <FocusButton column={focusColumn} />
      <FocusModeButton />
    </>
  );
}

export function Rail({ focusColumn = false }) {
  const path = route.value.path;
  return (
    <div class="rail">
      <div class="rail__inner">
        <a class="rail__brand" href={href('/')} aria-label="Wordroom — на главную">
          <Logo size={32} />
          <span class="rail__brand-text">Wordroom</span>
        </a>
        <nav class="rail__nav" aria-label="Основная навигация">
          {longMenuOn() ? longMenu(currentHubs()).map((g) => (
            <div key={g.id} class="rail__group rail__group--long" data-nav={g.id} role="group" aria-label={g.label}>
              <p class="rail__heading" aria-hidden="true"><Label>{g.label}</Label></p>
              {g.items.map((item) => <SectionLink key={item.path} item={item} path={path} class="rail__item" />)}
            </div>
          )) : currentHubs().map((hub) => {
            const open = hub.items.length > 0 && hubActive(hub, path);
            return (
              <div key={hub.id} class="rail__group">
                <HubLink hub={hub} path={path} class="rail__item" labelClass="rail__label" />
                {open && (
                  <div class="rail__sub">
                    {hub.items.map((item) => <SectionLink key={item.name} item={item} path={path} class="rail__subitem" />)}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
        <div class="rail__tools">
          <Tools focusColumn={focusColumn} />
          <CourseSwitch small />
        </div>
      </div>
    </div>
  );
}

/** Sections of the open hub, on top of its pages. */
export function SectionNav() {
  const path = route.value.path;
  const hub = hubOf(path, currentHubs());
  const ref = useRef(null);
  useEffect(() => {
    // Only the row moves: scrollIntoView would also move the page and undo the place restored on «Назад».
    const row = ref.current?.firstElementChild;
    const item = row?.querySelector('[aria-current="page"]');
    if (item) row.scrollLeft = item.offsetLeft - (row.clientWidth - item.offsetWidth) / 2;
  }, [path]);
  if (!hub?.items.length || (hub.id === 'profile' && profileInHeader()) || path === '/study' || path === '/account' || path === '/onboarding' || inSession.value) return null;
  return (
    <nav class="sections" aria-label={`Разделы: ${hub.label}`} ref={ref}>
      <div class="sections__row">
        {hub.items.map((item) => <SectionLink key={item.name} item={item} path={path} class="sections__item" />)}
      </div>
    </nav>
  );
}

export function TopBar() {
  const r = route.value;
  const title = pageTitle.value ?? (r.name === 'today' ? 'Wordroom' : r.def?.title ?? 'Wordroom');
  return (
    <header class="topbar">
      <a class="topbar__logo" href={href('/')} aria-label="Wordroom — на главную">
        <Logo size={28} />
      </a>
      <p class="topbar__title">{title}</p>
      <CourseSwitch small />
      <Tools />
    </header>
  );
}

export function TabBar() {
  const path = route.value.path;
  const hubs = currentHubs();
  if (longMenuOn()) return <LongTabBar hubs={hubs} path={path} />;
  return (
    <nav class={cx('tabbar', `tabbar--${hubs.length}`)} aria-label="Основная навигация">
      {hubs.map((hub) => <HubLink key={hub.id} hub={hub} path={path} class="tabbar__item" labelClass="tabbar__label" />)}
    </nav>
  );
}

/** Phone menu of the earlier version: four links and «Ещё» with everything else. */
function LongTabBar({ hubs, path }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const menu = longMenu(hubs);
  const [today, learn, ...study] = menu[0].items;
  const words = menu[1].items[0];
  const grammar = study.find((i) => /grammar/.test(i.name));
  const tabs = [today, { ...learn, label: 'Занятие' }, { ...words, label: 'Словарь' }, grammar];
  return (
    <>
      <nav class="tabbar tabbar--5" aria-label="Основная навигация">
        {tabs.map((t) => (
          <a key={t.path} class="tabbar__item" href={href(t.path)} aria-current={itemActive(t, path) ? 'page' : undefined} data-nav={t.name.replace(/^de-/, '')}>
            <span class="tabbar__item-icon"><t.icon aria-hidden="true" /></span><span class="tabbar__label"><Label>{t.label}</Label></span>
          </a>
        ))}
        <button type="button" class="tabbar__item" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
          <span class="tabbar__item-icon"><Ellipsis aria-hidden="true" /></span><span class="tabbar__label">Ещё</span>
        </button>
      </nav>
      <Sheet open={open} onClose={close} title="Ещё" side="bottom">
        {menu.map((g) => (
          <section key={g.id} class="long-menu" aria-label={g.label}>
            <h3 class="rail__heading">{g.label}</h3>
            {g.items.filter((i) => !tabs.some((t) => t.path === i.path)).map((item) => <SectionLink key={item.path} item={item} path={path} class="rail__subitem" onClick={close} />)}
          </section>
        ))}
      </Sheet>
    </>
  );
}
