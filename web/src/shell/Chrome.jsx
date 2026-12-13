// Shell chrome: rail (tablet/desktop), top bar + tab bar + «Ещё» sheet (phone).
import { settings,updateSettings } from '../lib/store.js';
import { Headphones } from 'lucide-preact';
import { route, href } from '../lib/router.js';
import { focusSheetOpen, moreSheetOpen, pageTitle } from '../lib/ui.js';
import { preloadRoute } from '../routes.js';
import { Logo, Sheet, IconButton, cx } from '../components/index.js';
import { RAIL_NAV, BOTTOM_NAV, TAB_NAV, MORE_NAV, MORE_ICON, itemActive, groupBySection, OTHER_SECTION_LABEL } from './nav.js';
import { FocusModeButton } from './FocusMode.jsx';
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
      data-tour={item.name}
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

function SwitchCourse({small=false}){
  return <a class="lang-switch" href="#/de" aria-label="Перейти к немецкому" title="Перейти к немецкому" onClick={()=>updateSettings({course:'de'})}>{small?'DE':settings.value.course==='de'?'Вернуться к немецкому':'DE · Немецкий'}</a>
}
export function Rail() {
  const path = route.value.path;
  return (
    <nav class="rail" aria-label="Основная навигация">
      <div class="rail__inner">
        <div class="rail__top">
          <a class="rail__brand" href={href('/')} aria-label="Wordroom — на главную">
            <Logo size={32} />
            <span class="rail__brand-text">Wordroom</span>
          </a>
          <FocusModeButton class="rail__zen" />
        </div>
        <div class="rail__scroll">
          <SwitchCourse/>
          {groupBySection(RAIL_NAV).map((g) => (
            <div key={g.key} class="rail__nav" role="group" aria-label={g.label}>
              <p class="rail__heading" aria-hidden="true">{g.label}</p>
              {g.items.map((item) => (
                <NavLink key={item.path} item={item} path={path} class="rail__item" labelClass="rail__label" />
              ))}
            </div>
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
      <SwitchCourse small/>
      <StatusBadge compact />
      <FocusModeButton />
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
            data-tour={item.name}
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
        data-tour="more"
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
      {groupBySection(MORE_NAV, OTHER_SECTION_LABEL).map((g, gi, all) => (
        <section key={g.key} class="menu-group" aria-label={g.label}>
          <h3 class="menu-group__title">{g.label}</h3>
          <ul class="menu-list">
            {g.items.map((item) => {
              const Icon = item.icon;
              const active = itemActive(item, path);
              return (
                <li key={item.path}>
                  <a class="menu-list__item" href={href(item.path)} aria-current={active ? 'page' : undefined} onClick={close}>
                    <Icon aria-hidden="true" />
                    <span>{item.label}</span>
                  </a>
                </li>
              );
            })}
            {gi === all.length - 1 && (
              <li>
                <button type="button" class="menu-list__item" onClick={() => { close(); focusSheetOpen.value = true; }}>
                  <Headphones aria-hidden="true" />
                  <span>Фокус: музыка, таймер, заметки</span>
                </button>
              </li>
            )}
          </ul>
        </section>
      ))}
    </Sheet>
  );
}
