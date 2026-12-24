// Shell chrome: rail (tablet/desktop), top bar + tab bar + «Ещё» sheet (phone).
import {CourseSwitch as SwitchCourse} from './CourseSwitch.jsx';
import {germanSections,germanPath,isGerman} from '../lib/courses.js';
import { settings, user } from '../lib/store.js';
import { Headphones } from 'lucide-preact';
import { route, href } from '../lib/router.js';
import { focusSheetOpen, moreSheetOpen, pageTitle } from '../lib/ui.js';
import { preloadRoute } from '../routes.js';
import { Logo, Sheet, IconButton, cx } from '../components/index.js';
import { Avatar } from '../components/Avatar.jsx';
import { RAIL_NAV, BOTTOM_NAV, TAB_NAV, MORE_NAV, MORE_ICON, itemActive, groupBySection, OTHER_SECTION_LABEL } from './nav.js';
import { FocusModeButton } from './FocusMode.jsx';
import { StatusBadge } from './Status.jsx';

const preload = (item) => () => { if (item.name) preloadRoute(item.name); };

/** The icon of a navigation item; the profile shows the learner's avatar once they are signed in. */
function NavIcon({ item }) {
  if (item.name === 'account' && user.value) return <Avatar user={user.value} size="s" class="avatar--nav" />;
  return <item.icon aria-hidden="true" />;
}

function NavLink({ item, path, class: className, labelClass, onClick }) {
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
      <NavIcon item={item} />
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

const deNav=germanSections.map(([id,label,base])=>{
 const source=[...RAIL_NAV,...BOTTOM_NAV].find(i=>i.name===base);
 const path=germanPath(id);
 return {...source,path,label,match:id==='home'?[]:[path],name:id==='home'?'german':'de-'+id};
});
deNav.splice(6,0,{...RAIL_NAV.find(i=>i.name==='folders'),path:'/folders?course=de',match:['/folders']});
const deTabs=['german','de-learn','de-dictionary','de-grammar'].map(name=>deNav.find(i=>i.name===name));
const deBottom=[deNav.at(-1),...BOTTOM_NAV.slice(1)];
const deMore=[...deNav.slice(0,-1).filter(i=>!deTabs.includes(i)),...deBottom];
const inDe=()=>isGerman(route.value,settings.value);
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
          {groupBySection(inDe()?deNav.slice(0,-1):RAIL_NAV).map((g) => (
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
          {(inDe()?deBottom:BOTTOM_NAV).map((item) => (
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
  const tabs=inDe()?deTabs:TAB_NAV;
  const moreActive = !tabs.some((item) => itemActive(item, path));
  return (
    <nav class="tabbar" aria-label="Основная навигация">
      {tabs.map((item) => {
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
            <span>{item.name==='de-learn'?'Занятие':item.label}</span>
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
      {groupBySection(inDe()?deMore:MORE_NAV, OTHER_SECTION_LABEL).map((g, gi, all) => (
        <section key={g.key} class="menu-group" aria-label={g.label}>
          <h3 class="menu-group__title">{g.label}</h3>
          <ul class="menu-list">
            {g.items.map((item) => {
              const active = itemActive(item, path);
              return (
                <li key={item.path}>
                  <a class="menu-list__item" href={href(item.path)} aria-current={active ? 'page' : undefined} onClick={close}>
                    <NavIcon item={item} />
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
