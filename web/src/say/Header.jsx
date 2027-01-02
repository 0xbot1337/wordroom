import { useEffect } from 'preact/hooks';
import { AudioLines, Moon, Pause, Play, RotateCcw, Sun } from 'lucide-preact';
import { focusSheetOpen } from '../lib/ui.js';
import { focus, settings, updateSettings, user } from '../lib/store.js';
import { dayKey } from '../lib/date.js';
import { route, href } from '../lib/router.js';
import { lookOf, modeOf } from '../lib/looks.js';
import { resolvedTheme } from '../lib/theme.js';
import { IconButton, Logo, Select } from '../components/index.js';
import { Avatar } from '../components/Avatar.jsx';
import { Label } from '../components/Label.jsx';
import { CourseSwitch } from '../shell/CourseSwitch.jsx';
import { FocusModeButton } from '../shell/FocusMode.jsx';
import { StatusBadge } from '../shell/Status.jsx';
import { FindButton, RussianButton, currentHubs, preload, profileInHeader } from '../shell/Chrome.jsx';
import { hubActive, itemActive } from '../shell/nav.js';
import { clock, clockLabel, DURATIONS, sessionsOn } from '../views/focus/focus-logic.js';
import { resetTimer, setDuration, syncIdleDuration, timer, toggleTimer } from '../views/focus/timer.js';

/** The logo of the site and its name as one picture, so both shrink together in a narrow header. */
export function Brand() {
  return (
    <span aria-hidden="true" class="sd-brand">
      <svg viewBox="0 0 651 136" preserveAspectRatio="xMinYMid meet">
        <Logo size={128} />
        <text x="156" y="100" textLength="480" lengthAdjust="spacingAndGlyphs">Wordroom</text>
      </svg>
    </span>
  );
}

export function ThemeSwitch() {
  const dark = resolvedTheme(modeOf(settings.value)) === 'dark';
  return <IconButton class="sd-theme" label={dark ? 'Светлая тема' : 'Тёмная тема'}
    icon={dark ? Sun : Moon} onClick={() => updateSettings({ theme: dark ? 'light' : 'dark', look: lookOf(settings.peek()) })} />;
}

/** Share the running timer with the player across page changes. */
export function HeaderFocus() {
  const saved = focus.value;
  useEffect(() => { syncIdleDuration(); }, [saved.duration]);
  const { remaining, running, total } = timer.value;
  const minutes = total / 60;
  const choices = DURATIONS.includes(minutes) ? DURATIONS : [...DURATIONS, minutes].sort((a, b) => a - b);
  const session = sessionsOn(saved.days, dayKey()) + 1;
  const label = running ? 'Пауза таймера' : remaining > 0 && remaining < total ? 'Продолжить таймер' : 'Запустить таймер';
  return (
    <div class="sd-focus" role="group" aria-label="Таймер и музыка">
      <IconButton class="sd-focus-play" label={label} icon={running ? Pause : Play} onClick={toggleTimer} />
      <Select class="sd-duration" popupClass="sb-menu" aria-label="Длительность таймера"
        title={`Сессия ${session} · Выбрать длительность`} value={minutes} onChange={value => setDuration(Number(value))}
        renderValue={() => <><small>Таймер</small><span role="timer" aria-label={clockLabel(remaining)}>{clock(remaining)}</span></>}>
        {choices.map(m => <option key={m} value={m}>{m} мин</option>)}
      </Select>
      <IconButton class="sd-focus-reset" label="Сбросить таймер" icon={RotateCcw} onClick={() => resetTimer()} />
      <button type="button" data-nav="focus" aria-expanded={focusSheetOpen.value} aria-haspopup="dialog"
        onClick={()=>{focusSheetOpen.value=true}}><AudioLines size={18} aria-hidden="true"/>Музыка</button>
    </div>
  );
}

const Shortcut = ({ item, id, label = item.label, active }) => (
  <a class="sd-shortcut" href={href(item.path)} data-nav={id} aria-current={active ? 'page' : undefined}
    onMouseEnter={preload(item)} onFocus={preload(item)}><span><Label>{label}</Label></span></a>
);

/**
 * The header of «Wordroom 2.0» above every page. With its home page it lists the profile, because the other hubs are
 * pictures there; with another home page (other styles, other courses) it lists the hubs, which a phone has below.
 */
export function SayHeader() {
  const hubs = currentHubs();
  const home = hubs.find(hub => hub.id === 'today');
  const profile = hubs.find(hub => hub.id === 'profile');
  const path = route.value.path === '/settings/look' ? '/settings' : route.value.path;
  const own = profileInHeader();
  const plus = profile.items.find(item => item.name === 'plus');
  const signedIn = Boolean(user.value);
  return (
    <header class="sd-home-header">
      <div class="sd-home-inner">
        <a class="sd-home-brand" href={href(home.path)} aria-label="Wordroom — на главную"><Brand /></a>
        <nav class={own ? 'sd-shortcuts' : 'sd-shortcuts sd-shortcuts--hubs'} aria-label="Разделы сайта">
          <Shortcut item={home} id="today" label="Главная" active={path === home.path} />
          {own
            ? profile.items.filter(item => !['account', 'look', 'sources', 'plus'].includes(item.name))
              .map(item => <Shortcut key={item.name} item={item} id={item.name} active={itemActive(item, path)} />)
            : hubs.filter(hub => hub !== home && hub !== profile)
              .map(hub => <Shortcut key={hub.id} item={hub} id={hub.id} active={hubActive(hub, path)} />)}
          <Shortcut item={plus} id="plus" active={itemActive(plus, path)} />
        </nav>
        <div class="sd-home-tools">
          <StatusBadge compact />
          <HeaderFocus />
          <FindButton />
          <ThemeSwitch />
          <FocusModeButton />
          <RussianButton />
          <CourseSwitch small />
          <a class={signedIn ? 'sd-profile' : 'sd-login'} href={href(profile.path)} data-nav="profile"
            aria-label={signedIn ? profile.label : undefined} title={signedIn ? profile.label : undefined}
            onMouseEnter={preload(profile)} onFocus={preload(profile)}>
            {signedIn ? <Avatar user={user.value} size="s" class="avatar--nav" /> : 'Войти'}
          </a>
        </div>
      </div>
    </header>
  );
}
