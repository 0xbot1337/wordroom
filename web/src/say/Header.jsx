import { useEffect } from 'preact/hooks';
import { AudioLines, Moon, Pause, Play, RotateCcw, Sun } from 'lucide-preact';
import { focusSheetOpen } from '../lib/ui.js';
import { focus, settings, updateSettings } from '../lib/store.js';
import { dayKey } from '../lib/date.js';
import { resolvedTheme } from '../lib/theme.js';
import { IconButton, Select } from '../components/index.js';
import { clock, clockLabel, DURATIONS, sessionsOn } from '../views/focus/focus-logic.js';
import { resetTimer, setDuration, syncIdleDuration, timer, toggleTimer } from '../views/focus/timer.js';

export function PreviewBrand({ compact = false }) {
  return <span aria-hidden="true" class={compact ? 'sd-brand sd-mark' : 'sd-brand'} />;
}

export function ThemeSwitch() {
  const dark = resolvedTheme(settings.value.theme) === 'dark';
  return <IconButton class="sd-theme" label={dark ? 'Светлая тема' : 'Тёмная тема'}
    icon={dark ? Sun : Moon} onClick={() => updateSettings({ theme: dark ? 'light' : 'dark' })} />;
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
      <button type="button" data-nav="music" aria-expanded={focusSheetOpen.value} aria-haspopup="dialog"
        onClick={()=>{focusSheetOpen.value=true}}><AudioLines size={18} aria-hidden="true"/>Музыка</button>
    </div>
  );
}
