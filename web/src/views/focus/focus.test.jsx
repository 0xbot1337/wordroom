// «Фокус» panel: pure helpers, the module-level timer and player, and a render test (jsdom).
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render } from 'preact';
import { createStorage } from '../../lib/storage.js';
import * as store from '../../lib/store.js';
import { dayKey } from '../../lib/date.js';
import { sessionOverride } from '../../lib/router.js';
import { serverAvailable } from '../../lib/api.js';
import {
  TRACKS, stepTrack, normalizeMusic, clock, clockLabel, timerTexts, remainingFrom, addSession, sessionsOn,
  noteError, addNote, removeNoteAt, restoreNote, NOTES_LIMIT, SESSION_DUCK,
} from './focus-logic.js';
import { timer, start, pauseTimer, tick, setDuration, resetTimer, __resetTimer } from './timer.js';
import { player, play, pause, next, selectTrack, setVolume, toggleMute, __resetMusic } from './music.js';
import FocusPanel from './FocusPanel.jsx';
import { whatsNewItems } from './WhatsNew.jsx';

const wait = (ms = 0) => new Promise((r) => setTimeout(r, ms));
async function until(fn, timeout = 3000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (fn()) return;
    await wait(10);
  }
  throw new Error(`condition not met: ${fn}`);
}
const byText = (root, sel, text) => [...root.querySelectorAll(sel)].find((el) => el.textContent.includes(text));

class FakeAudio {
  static instances = [];
  constructor() {
    this.listeners = {};
    this.src = '';
    this.volume = 1;
    this.currentTime = 0;
    this.paused = true;
    this.preload = 'auto';
    FakeAudio.instances.push(this);
  }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  emit(type) { (this.listeners[type] || []).forEach((fn) => fn()); }
  getAttribute(name) { return name === 'src' ? this.src : null; }
  async play() { this.paused = false; this.emit('playing'); }
  pause() { this.paused = true; this.emit('pause'); }
}

beforeEach(async () => {
  store.__resetStore({ storage: createStorage({ memory: true }) });
  await store.load();
  FakeAudio.instances = [];
  globalThis.Audio = FakeAudio;
  __resetMusic();
  __resetTimer();
  sessionOverride.value = 0;
});
afterEach(() => {
  __resetMusic();
  __resetTimer();
  delete globalThis.Audio;
  document.body.innerHTML = '';
});

describe('focus helpers', () => {
  it('has the four legacy tracks and wraps around', () => {
    expect(TRACKS.map((t) => t.id)).toEqual(['quiet', 'steady', 'deep', 'evening']);
    expect(stepTrack('evening', 1)).toBe('quiet');
    expect(stepTrack('quiet', -1)).toBe('evening');
    expect(normalizeMusic({ track: 'nope', volume: 3 })).toEqual({ track: 'quiet', volume: 1 });
    expect(normalizeMusic(undefined)).toEqual({ track: 'quiet', volume: 0.45 });
  });

  it('formats the timer and its phases', () => {
    expect(clock(25 * 60)).toBe('25:00');
    expect(clock(65)).toBe('01:05');
    expect(clockLabel(62)).toBe('Осталось 1 минута 2 секунды');
    expect(remainingFrom(10_500, 10_000)).toBe(1);
    expect(timerTexts({ running: false, remaining: 900, total: 900 }).action).toBe('Начать фокус');
    expect(timerTexts({ running: true, remaining: 800, total: 900 }).action).toBe('Пауза');
    expect(timerTexts({ running: false, remaining: 800, total: 900 }).action).toBe('Продолжить');
    expect(timerTexts({ running: false, remaining: 0, total: 900 })).toEqual({ status: 'Отличная работа', action: 'Ещё один подход' });
    expect(sessionsOn(addSession(addSession({}, '2026-12-08'), '2026-12-08'), '2026-12-08')).toBe(2);
  });

  it('adds, removes and restores notes (newest first, capped)', () => {
    expect(noteError('   ')).toBe('Напиши хотя бы одно слово.');
    const a = addNote([], ' первая ', new Date('2026-12-01T10:00:00Z'));
    const b = addNote(a, 'вторая');
    expect(b.map((n) => n.text)).toEqual(['вторая', 'первая']);
    expect(a[0].created).toBe('2026-12-01T10:00:00.000Z');
    const removed = removeNoteAt(b, 1);
    expect(removed.map((n) => n.text)).toEqual(['вторая']);
    expect(restoreNote(removed, b[1], 1).map((n) => n.text)).toEqual(['вторая', 'первая']);
    const many = Array.from({ length: NOTES_LIMIT }, (_, i) => ({ text: String(i), created: null }));
    expect(addNote(many, 'x')).toHaveLength(NOTES_LIMIT);
  });

  it('hides the sync news item on static hosting', () => {
    expect(whatsNewItems(false).some((i) => i.id === 'sync')).toBe(false);
    expect(whatsNewItems(true).some((i) => i.id === 'sync')).toBe(true);
    expect(whatsNewItems(null).some((i) => i.id === 'sync')).toBe(true);
  });
});

describe('focus timer', () => {
  it('counts down from the deadline and records a finished session', () => {
    setDuration(15);
    expect(store.focus.value.duration).toBe(15);
    expect(timer.value.remaining).toBe(900);
    const t0 = Date.now();
    start(t0);
    expect(timer.value.running).toBe(true);
    tick(t0 + 60_000);
    expect(timer.value.remaining).toBe(840);
    pauseTimer(t0 + 120_000);
    expect(timer.value).toMatchObject({ running: false, remaining: 780 });
    start(t0 + 200_000);
    tick(t0 + 200_000 + 780_000);
    expect(timer.value).toMatchObject({ running: false, remaining: 0 });
    expect(sessionsOn(store.focus.value.days, dayKey(new Date(t0)))).toBe(1);
    start(t0 + 2_000_000); // «Ещё один подход» starts over
    expect(timer.value.remaining).toBe(900);
    resetTimer({ silent: true });
    expect(timer.value).toMatchObject({ running: false, remaining: 900 });
  });
});

describe('focus music', () => {
  it('never autoplays, remembers track and volume, keeps playing across tracks, ducks in sessions', async () => {
    store.updateSettings({ music: { track: 'deep', volume: 0.6 } });
    expect(FakeAudio.instances).toHaveLength(0);
    await play();
    const a = FakeAudio.instances[0];
    expect(a.src).toMatch(/music\/deep\.mp3$/);
    expect(a.preload).toBe('none');
    expect(player.value.playing).toBe(true);
    expect(a.volume).toBeCloseTo(0.6);

    await next();
    expect(store.settings.value.music.track).toBe('evening');
    expect(a.src).toMatch(/music\/evening\.mp3$/);
    expect(a.paused).toBe(false);

    sessionOverride.value = 1;
    expect(a.volume).toBeCloseTo(0.6 * SESSION_DUCK);
    sessionOverride.value = 0;
    expect(a.volume).toBeCloseTo(0.6);

    setVolume(0.3);
    expect(store.settings.value.music.volume).toBe(0.3);
    expect(a.volume).toBeCloseTo(0.3);
    toggleMute();
    expect(store.settings.value.music.volume).toBe(0);
    toggleMute();
    expect(store.settings.value.music.volume).toBe(0.3);

    pause();
    expect(player.value.playing).toBe(false);
    await selectTrack('quiet');
    expect(a.paused).toBe(true); // paused stays paused

    a.emit('ended'); // end of a track moves on and plays (legacy loop)
    await wait(0);
    expect(store.settings.value.music.track).toBe('steady');
  });
});

describe('focus panel', () => {
  let root;
  beforeEach(() => {
    root = document.createElement('div');
    document.body.appendChild(root);
    serverAvailable.value = false;
  });
  afterEach(() => {
    render(null, root);
    serverAvailable.value = null;
  });

  it('renders the player, timer and notes; adds and deletes notes', async () => {
    store.updateFocus({ notes: [{ text: 'старая заметка', created: '2026-11-01T10:00:00.000Z' }] });
    render(<FocusPanel variant="column" />, root);
    await until(() => root.querySelector('h2'));
    expect(root.querySelector('h2').textContent).toBe('Фокус');
    expect(FakeAudio.instances).toHaveLength(0); // nothing plays on mount
    expect(root.querySelector('[role="timer"]').textContent).toBe('25:00');
    expect(root.textContent).toContain('старая заметка');

    root.querySelector('button[aria-label="Включить музыку"]').click();
    await until(() => root.querySelector('button[aria-label="Пауза музыки"]'));
    expect(player.value.playing).toBe(true);

    byText(root, '[role="radio"]', '45 мин').click();
    await until(() => root.querySelector('[role="timer"]').textContent === '45:00');
    byText(root, 'button', 'Начать фокус').click();
    await until(() => byText(root, 'button', 'Пауза') && timer.value.running);

    const form = root.querySelector('.fx-note-form');
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await until(() => root.textContent.includes('Напиши хотя бы одно слово.'));
    const input = form.querySelector('textarea');
    input.value = 'новое слово: serendipity';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await wait(20);
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await until(() => store.focus.value.notes.length === 2);
    expect(store.focus.value.notes[0].text).toBe('новое слово: serendipity');
    await until(() => root.textContent.includes('serendipity'));

    root.querySelector('button[aria-label="Удалить заметку"]').click();
    await until(() => store.focus.value.notes.length === 1);
    expect(store.focus.value.notes[0].text).toBe('старая заметка');

    byText(root, 'button', 'Что нового в Wordroom 2').click();
    await until(() => document.querySelector('[role="dialog"]'));
    expect(document.querySelector('[role="dialog"]').textContent).toContain('Умные повторения');
    expect(document.querySelector('[role="dialog"]').textContent).not.toContain('Вход и синхронизация');
    await until(() => store.focus.value.seenIntro === true);
  });
});
