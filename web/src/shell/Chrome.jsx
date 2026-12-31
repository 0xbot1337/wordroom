// Shell chrome: the main menu (side rail or top menu on wide screens, tab bar or dock on phones) and the bar of
// sections of the open hub. Which of them shows is decided in CSS by data-layout on <html> (styles/looks.css).
import { useEffect, useRef } from 'preact/hooks';
import { Headphones, Search } from 'lucide-preact';
import { isGerman } from '../lib/courses.js';
import { lookOf } from '../lib/looks.js';
import { settings, updateSettings, user } from '../lib/store.js';
import { route, href, inSession } from '../lib/router.js';
import { focusSheetOpen, findOpen, pageTitle } from '../lib/ui.js';
import { preloadRoute } from '../routes.js';
import { Logo, IconButton, cx } from '../components/index.js';
import { Avatar } from '../components/Avatar.jsx';
import { CourseSwitch } from './CourseSwitch.jsx';
import { HUBS, GERMAN_HUBS, itemActive, hubActive, hubOf } from './nav.js';
import { FocusModeButton } from './FocusMode.jsx';
import { HeaderFocus, PreviewBrand, ThemeSwitch } from '../say/Header.jsx';
import { previewProfile } from '../say/PreviewProfile.jsx';
import { StatusBadge } from './Status.jsx';

const preview = import.meta.env.MODE === 'redesign';
const brand = preview ? 'Say by Day' : 'Wordroom';
const preload = (item) => () => { if (item.name) preloadRoute(item.name); };
export const currentHubs = () => (isGerman(route.value, settings.value) ? GERMAN_HUBS : HUBS);

/** The preview also gives local learners a recognisable profile picture. */
function HubIcon({ hub }) {
  if (hub.id === 'profile') {
    if (user.value) return <Avatar user={user.value} size="s" class="avatar--nav" />;
    if (preview) return <span class="avatar avatar--s avatar--nav sd-guest" aria-hidden="true" />;
  }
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
      <span class={labelClass}>{hub.label}</span>
    </a>
  );
}

const SectionLink = ({ item, path, class: className, textOnly = false }) => (
  <a
    class={className}
    href={href(item.path)}
    aria-current={itemActive(item, path) ? 'page' : undefined}
    data-nav={item.name.replace(/^de-/, '')}
    onMouseEnter={preload(item)}
    onFocus={preload(item)}
  >
    {!textOnly && <item.icon aria-hidden="true" />}
    <span>{item.label}</span>
  </a>
);

function FindButton({ class: className }) {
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
  const panel = <FocusButton column={focusColumn} />;
  return (
    <>
      <StatusBadge compact />
      {preview && <HeaderFocus>{panel}</HeaderFocus>}
      <FindButton />
      {preview ? <ThemeSwitch /> : <>{panel}<FocusModeButton /></>}
    </>
  );
}

/** One persistent preview header. Only the destinations depend on the active course. */
export function SayHeader({ focusColumn = false }) {
  const hubs = currentHubs();
  const home = hubs.find(hub => hub.id === 'today');
  const profile = hubs.find(hub => hub.id === 'profile');
  const path = route.value.path === '/settings/look' ? '/settings' : route.value.path;
  const showAvatar = Boolean(user.value) || previewProfile.value;
  const shortcuts = [
    { name: home.name, label: 'Главная', path: home.path, exact: true },
    ...profile.items.filter(item => !['account', 'look', 'sources'].includes(item.name))
      .sort((a, b) => Number(a.name === 'plus') - Number(b.name === 'plus')),
  ];
  return (
    <header class="sd-home-header">
      <div class="sd-home-inner">
        <a class="sd-home-brand" href={href(home.path)} aria-label={brand + ' — на главную'}>
          <PreviewBrand />
        </a>
        <nav class="sd-shortcuts" aria-label="Разделы сайта">
          {shortcuts.map(item => (
            <SectionLink key={item.name} item={item} path={path} class="sd-shortcut" textOnly />
          ))}
        </nav>
        <div class="sd-home-tools">
          <Tools focusColumn={focusColumn} />
          <CourseSwitch small />
          <a class={showAvatar ? 'sd-profile' : 'sd-login'} href={href(profile.path)} data-nav="profile"
            aria-label={showAvatar ? profile.label : undefined}
            title={showAvatar ? (user.value ? profile.label : 'Демопрофиль') : undefined}
            onMouseEnter={preload(profile)} onFocus={preload(profile)}>
            {showAvatar ? <HubIcon hub={profile} /> : 'Войти'}
          </a>
        </div>
      </div>
    </header>
  );
}

export function Rail({ focusColumn = false }) {
  const path = route.value.path;
  // The optional side layouts keep their course links below the shared header.
  if (preview && !['side', 'slim'].includes(lookOf(settings.value).layout)) return null;
  return (
    <div class="rail">
      <div class="rail__inner">
        {!preview && (
          <a class="rail__brand" href={href('/')} aria-label={brand + ' — на главную'}>
            <Logo size={32} /><span class="rail__brand-text">Wordroom</span>
          </a>
        )}
        <nav class="rail__nav" aria-label="Основная навигация">
          {currentHubs().map((hub) => {
            const open = !(preview && hub.id === 'profile') && hub.items.length > 0 && hubActive(hub, path);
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
        {!preview && (
          <div class="rail__tools">
            <Tools focusColumn={focusColumn} />
            <CourseSwitch small />
          </div>
        )}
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
  if (!hub?.items.length || (preview && hub.id === 'profile') || path === '/study' || path === '/account' || path === '/onboarding' || inSession.value) return null;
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
  const title = pageTitle.value ?? (r.name === 'today' ? brand : r.def?.title ?? brand);
  return (
    <header class="topbar">
      <a class="topbar__logo" href={href('/')} aria-label={brand + ' — на главную'}>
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
  return (
    <nav class={cx('tabbar', `tabbar--${hubs.length}`)} aria-label="Основная навигация">
      {hubs.map((hub) => <HubLink key={hub.id} hub={hub} path={path} class="tabbar__item" labelClass="tabbar__label" />)}
    </nav>
  );
}
