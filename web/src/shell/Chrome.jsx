// Shell chrome: rail (tablet/desktop), top bar + tab bar + «Ещё» sheet (phone).
import { Headphones } from 'lucide-preact';
import { route, href } from '../lib/router.js';
import { focusSheetOpen, moreSheetOpen, pageTitle } from '../lib/ui.js';
import { preloadRoute } from '../routes.js';
import { Logo, Sheet, IconButton, cx } from '../components/index.js';
import { RAIL_NAV, BOTTOM_NAV, TAB_NAV, MORE_NAV, MORE_ICON, itemActive } from './nav.js';
import { StatusBadge } from './Status.jsx';

const preload = (item) => () => { if (item.name) preloadRoute(item.name); };

function NavLink({ item, path, class: className, labelClass, onClick }) {
  const Icon = item.icon;
  const active = itemActive(item, path);
  return (
    <a
      class={className}
      href={href(item.path)}
      aria-current={active ? 'page' : undefined}
      title={item.label}
      onMouseEnter={preload(item)}
      onFocus={preload(item)}
      onClick={onClick}
    >
      <Icon aria-hidden="true" />
      <span class={labelClass}>{item.label}</span>
    </a>
  );
}

function FocusButton({ class: className }) {
  return (
    <IconButton
      class={cx('focus-open', className)}
      icon={Headphones}
      label="Фокус: музыка, таймер, заметки"
      aria-haspopup="dialog"
      aria-expanded={focusSheetOpen.value}
      onClick={() => { focusSheetOpen.value = true; }}
    />
  );
}

export function Rail() {
  const path = route.value.path;
  return (
    <nav class="rail" aria-label="Основная навигация">
      <div class="rail__inner">
        <a class="rail__brand" href={href('/')} aria-label="Wordroom — на главную">
          <Logo size={32} />
          <span class="rail__brand-text">Wordroom</span>
        </a>
        <div class="rail__nav">
          {RAIL_NAV.map((item) => (
            <NavLink key={item.path} item={item} path={path} class="rail__item" labelClass="rail__label" />
          ))}
        </div>
        <div class="rail__nav rail__nav--bottom">
          <div class="rail__status">
            <StatusBadge compact />
            <FocusButton />
          </div>
          {BOTTOM_NAV.map((item) => (
            <NavLink key={item.path} item={item} path={path} class="rail__item" labelClass="rail__label" />
          ))}
        </div>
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
      <StatusBadge compact />
      <FocusButton />
    </header>
  );
}

export function TabBar() {
  const path = route.value.path;
  const moreActive = !TAB_NAV.some((item) => itemActive(item, path));
  return (
    <nav class="tabbar" aria-label="Основная навигация">
      {TAB_NAV.map((item) => {
        const Icon = item.icon;
        return (
          <a
            key={item.path}
            class="tabbar__item"
            href={href(item.path)}
            aria-current={itemActive(item, path) ? 'page' : undefined}
            onClick={() => { moreSheetOpen.value = false; }}
          >
            <span class="tabbar__icon"><Icon aria-hidden="true" /></span>
            <span>{item.label}</span>
          </a>
        );
      })}
      <button
        type="button"
        class={cx('tabbar__item', moreActive && 'is-active')}
        aria-haspopup="dialog"
        aria-expanded={moreSheetOpen.value}
        onClick={() => { moreSheetOpen.value = true; }}
      >
        <span class="tabbar__icon"><MORE_ICON aria-hidden="true" /></span>
        <span>Ещё</span>
      </button>
    </nav>
  );
}

export function MoreSheet() {
  const path = route.value.path;
  const close = () => { moreSheetOpen.value = false; };
  return (
    <Sheet open={moreSheetOpen.value} onClose={close} title="Ещё" side="bottom">
      <ul class="menu-list">
        {MORE_NAV.map((item) => {
          const Icon = item.icon;
          const active = path === item.path || path.startsWith(`${item.path}/`);
          return (
            <li key={item.path}>
              <a class="menu-list__item" href={href(item.path)} aria-current={active ? 'page' : undefined} onClick={close}>
                <Icon aria-hidden="true" />
                <span>{item.label}</span>
              </a>
            </li>
          );
        })}
        <li>
          <button type="button" class="menu-list__item" onClick={() => { close(); focusSheetOpen.value = true; }}>
            <Headphones aria-hidden="true" />
            <span>Фокус: музыка, таймер, заметки</span>
          </button>
        </li>
      </ul>
    </Sheet>
  );
}
