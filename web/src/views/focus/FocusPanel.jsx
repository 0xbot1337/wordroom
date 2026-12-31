import {CustomMinutes} from '../../components/CustomMinutes.jsx';
// «Фокус»: compact music player, focus timer and quick notes (legacy dashboard tools).
// variant: 'column' (right column on ≥ 1280 px) | 'sheet' (sheet below 1280 px; the sheet has
// its own «Фокус» title). Player and timer state live in modules, so they survive unmounting.
import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { Play, Pause, SkipBack, SkipForward, Volume2, VolumeX, RotateCcw, Plus, Trash2, Sparkles, Music, Timer, NotebookPen, PanelRightClose } from 'lucide-preact';
import { Button, IconButton, Segmented, ProgressBar, Select } from '../../components/index.js';
import { focus, updateFocus, updateSettings, isSignedIn } from '../../lib/store.js';
import { toast } from '../../lib/toast.js';
import { inSession } from '../../lib/router.js';
import { focusMode } from '../../lib/ui.js';
import { countLabel } from '../../lib/labels.js';
import { dayKey, formatClock } from '../../lib/date.js';
import { player, mutedFrom, music, currentTrack, toggle, next, prev, selectTrack, previewVolume, setVolume, toggleMute } from './music.js';
import { timer, toggleTimer, resetTimer, setDuration, syncIdleDuration } from './timer.js';
import {
  TRACKS, DURATIONS, NOTE_MAX, clock, clockLabel, timerTexts, sessionsOn, noteError, addNote, removeNoteAt, restoreNote, noteDate,
} from './focus-logic.js';
import { WhatsNewDialog } from './WhatsNew.jsx';
import './focus.css';

function Block({ icon: Icon, title, children, labelId }) {
  return (
    <section class="fx-block" aria-labelledby={labelId}>
      <h3 id={labelId} class="fx-block__title"><Icon aria-hidden="true" class="fx-block__icon" />{title}</h3>
      {children}
    </section>
  );
}

function MusicPlayer() {
  const uid = useId();
  const p = player.value;
  const m = music();
  const track = currentTrack();
  const [dragVolume, setDragVolume] = useState(null);
  const volume = dragVolume ?? m.volume;
  const muted = volume === 0;
  const busy = p.playing || p.loading;
  const status = p.error || (p.loading ? 'Включаем музыку…' : p.playing ? `Сейчас играет: ${track.title}` : '');
  return (
    <Block icon={Music} title="Музыка" labelId={`fx-music-${uid}`}>
      <div class="fx-music">
        <div class="field fx-music__select">
          <label class="visually-hidden" for={`fx-track-${uid}`}>Трек</label>
          <Select id={`fx-track-${uid}`} value={track.id} onChange={(id) => selectTrack(id)} options={TRACKS.map((t) => ({ value: t.id, label: t.title }))} />
          <p class="muted fx-small">{track.genre}, без слов</p>
        </div>
        <div class="fx-music__controls">
          <IconButton icon={SkipBack} label="Предыдущий трек" onClick={prev} />
          <button
            type="button"
            class={`fx-play${busy ? ' is-playing' : ''}`}
            aria-label={busy ? 'Пауза музыки' : 'Включить музыку'}
            title={busy ? 'Пауза музыки' : 'Включить музыку'}
            onClick={toggle}
          >
            {busy ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
          </button>
          <IconButton icon={SkipForward} label="Следующий трек" onClick={next} />
          <span class="fx-small muted tabular fx-music__time" aria-hidden="true">{formatClock(p.time)} / {formatClock(track.duration)}</span>
        </div>
        <ProgressBar size="s" value={p.time} max={track.duration} label="Прослушано" valueText={`${formatClock(p.time)} из ${formatClock(track.duration)}`} />
        <div class="fx-volume">
          <IconButton icon={muted ? VolumeX : Volume2} label={mutedFrom.value != null || muted ? 'Включить звук' : 'Выключить звук'} onClick={toggleMute} size="s" />
          <input
            class="fx-range"
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={volume}
            aria-label="Громкость"
            aria-valuetext={`${Math.round(volume * 100)}%`}
            onInput={(e) => setDragVolume(previewVolume(e.currentTarget.value))}
            onChange={(e) => { setVolume(e.currentTarget.value); setDragVolume(null); }}
          />
        </div>
        <p class={p.error ? 'fx-error fx-small' : 'visually-hidden'} role="status">{status}</p>
      </div>
    </Block>
  );
}

function FocusTimer() {
  const uid = useId();
  const t = timer.value;
  const f = focus.value;
  useEffect(() => { syncIdleDuration(); }, [f.duration]);
  const texts = timerTexts(t);
  const done = sessionsOn(f.days, dayKey());
  const pick = (m) => {
    if (m === t.total / 60) return;
    setDuration(m);
    toast(`Фокус: ${m} минут.`, { id: 'focus-timer' });
  };
  return (
    <Block icon={Timer} title="Таймер" labelId={`fx-timer-${uid}`}>
      <Segmented class="custom-time-presets" label="Длительность фокуса" size="m" block options={DURATIONS.map((d) => ({ value: d, label: `${d} мин` }))} value={t.total / 60} onChange={pick} />
      <CustomMinutes label="Длительность фокуса" choices={DURATIONS} value={t.total/60} onChange={pick}/>
      <div class={`fx-timer${t.running ? ' is-running' : ''}`}>
        <p class="fx-timer__clock tabular" role="timer" aria-label={clockLabel(t.remaining)}>{clock(t.remaining)}</p>
        <p class="fx-timer__state"><span class="fx-dot" aria-hidden="true" />{texts.status}</p>
      </div>
      <ProgressBar value={t.total - t.remaining} max={t.total} label="Прогресс фокуса" valueText={clockLabel(t.remaining)} tone={t.remaining === 0 ? 'good' : 'accent'} />
      <div class="fx-timer__actions">
        <Button variant={t.running ? 'secondary' : 'primary'} icon={t.running ? Pause : Play} onClick={toggleTimer} block>{texts.action}</Button>
        <IconButton icon={RotateCcw} label="Сбросить таймер" variant="secondary" onClick={() => resetTimer()} disabled={!t.running && t.remaining === t.total} />
      </div>
      {done > 0 && <p class="muted fx-small">Сегодня: {countLabel(done, ['подход', 'подхода', 'подходов'])} фокуса.</p>}
    </Block>
  );
}

export function Notes({ variant }) {
  const uid = useId();
  const notes = Array.isArray(focus.value.notes) ? focus.value.notes : [];
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [all, setAll] = useState(false);
  const inputRef = useRef(null);
  const home = variant === 'dashboard';
  const limit = variant === 'column' ? 3 : 5;
  const shown = all ? notes : notes.slice(0, limit);
  const add = (e) => {
    e.preventDefault();
    const err = noteError(text);
    setError(err);
    if (err) { inputRef.current?.focus(); return; }
    updateFocus((f) => ({ notes: addNote(f.notes, text) }));
    setText('');
    toast('Заметка сохранена.', { id: 'focus-note' });
  };
  const remove = (index) => {
    const note = notes[index];
    updateFocus((f) => ({ notes: removeNoteAt(f.notes, index) }));
    toast('Заметка удалена.', {
      id: 'focus-note',
      duration: 6000,
      action: { label: 'Вернуть', onClick: () => updateFocus((f) => ({ notes: restoreNote(f.notes, note, index) })) },
    });
  };
  const inputId = `fx-note-${uid}`;
  const errId = `${inputId}-err`;
  return (
    <Block icon={NotebookPen} title="Заметки" labelId={`fx-notes-${uid}`}>
      <form class="fx-note-form" onSubmit={add} noValidate>
        <label class={home ? 'visually-hidden' : 'field__label'} for={inputId}>Новая заметка</label>
        <textarea
          class="input input--area"
          id={inputId}
          ref={inputRef}
          rows={2}
          maxLength={NOTE_MAX}
          placeholder="Слово, ассоциация или маленькая победа"
          value={text}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error ? errId : undefined}
          onInput={(e) => { setText(e.currentTarget.value); if (error) setError(''); }}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) add(e); }}
        />
        <p id={errId} class="field__error" aria-live="polite" hidden={!error}>{error}</p>
        {home ? <button class="sb-glass" type="submit">Добавить<Plus aria-hidden="true"/></button> :
          <Button type="submit" variant="secondary" icon={Plus}>Добавить</Button>}
      </form>
      {notes.length === 0 ? home ? null : (
        <p class="muted fx-small">Пока пусто. Здесь появится твоя первая заметка.</p>
      ) : (
        <ul class="fx-notes" aria-label="Мои заметки">
          {shown.map((n, i) => (
            <li key={`${n.created}-${i}`} class="fx-note">
              <div class="fx-note__body">
                <p class="fx-note__text">{n.text}</p>
                {n.created && <p class="muted fx-small"><time dateTime={n.created}>{noteDate(n.created)}</time></p>}
              </div>
              <IconButton icon={Trash2} size="s" label="Удалить заметку" onClick={() => remove(i)} />
            </li>
          ))}
        </ul>
      )}
      {notes.length > limit && (
        <button type="button" class="fx-link" aria-expanded={all} onClick={() => setAll((v) => !v)}>
          {all ? 'Свернуть' : `Показать все (${notes.length})`}
        </button>
      )}
      <p class="muted fx-small">{isSignedIn.value ? 'Заметки синхронизируются с аккаунтом.' : 'Заметки хранятся на этом устройстве.'}</p>
    </Block>
  );
}

export default function FocusPanel({ variant = 'column', showNotes = true }) {
  const [newsOpen, setNewsOpen] = useState(false);
  return (
    <div class={`fx-panel fx-panel--${variant}`}>
      {variant === 'column' && (
        <div class="fx-panel__head">
          <h2 class="fx-panel__title">Фокус</h2>
          <IconButton
            icon={PanelRightClose}
            label="Свернуть панель «Фокус»"
            size="s"
            aria-expanded="true"
            onClick={() => updateSettings({ focusPanel: false })}
          />
        </div>
      )}
      {import.meta.env.MODE === 'redesign' && inSession.value && (
        <Button onClick={() => { focusMode.value = true; }}>Скрыть меню на время занятия</Button>
      )}
      <MusicPlayer />
      <FocusTimer />
      {showNotes && <Notes variant={variant} />}
      <button type="button" class="fx-link fx-news-link" onClick={() => setNewsOpen(true)}>
        <Sparkles aria-hidden="true" /> Что нового в Wordroom 2
      </button>
      <WhatsNewDialog open={newsOpen} onClose={() => setNewsOpen(false)} />
    </div>
  );
}
