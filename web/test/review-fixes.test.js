// Logic behind several review fixes: reset keeps the learner's own material, held keys do not
// answer card after card, Telegram colours keep contrast, offline levels notice data updates,
// focus notes stay under the sync size limit.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createStorage } from '../src/lib/storage.js';
import * as store from '../src/lib/store.js';
import { resetProgress, hasOwnMaterial } from '../src/views/settings/reset.js';
import { registerHotkeys } from '../src/lib/hotkeys.js';
import { telegramTokens, contrast, isTelegramUrl } from '../src/lib/telegram.js';
import { levelOutdated, bypassUrl } from '../src/lib/offline.js';
import { fitNotes, NOTES_BYTES } from '../src/views/focus/focus-logic.js';
import { valueBytes } from '../src/lib/sync.js';

describe('resetProgress', () => {
  beforeEach(async () => {
    store.__resetStore({ storage: createStorage({ memory: true }) });
    await store.load();
  });

  it('resets learning state but keeps notes, lists and favourites', async () => {
    const card = { due: new Date().toISOString(), stability: 5, difficulty: 5, reps: 3, lapses: 0, state: 2 };
    store.updateItem('words', 'A1:you', { status: 'review', card, fav: true, notes: { association: 'ю', memory: '', personalExample: '', source: '' } });
    store.updateItem('words', 'A1:go', { status: 'known' });
    store.updateItem('words', 'A1:cat', { status: 'learning', card, lists: { collocations: [], synonyms: ['kitty'], antonyms: [], family: [] } });
    store.updateItem('custom', 'c1', { status: 'review', card, en: 'gizmo', ru: 'штука' });
    const res = await resetProgress();
    expect(res).toMatchObject({ removed: 1, kept: 3 });
    expect(store.getItem('words', 'A1:go')).toBeNull();
    expect(store.getItem('words', 'A1:you')).toMatchObject({ status: 'new', card: null, fav: true, notes: { association: 'ю' } });
    expect(store.getItem('words', 'A1:cat').lists.synonyms).toEqual(['kitty']);
    expect(store.getItem('custom', 'c1')).toMatchObject({ status: 'new', card: null, en: 'gizmo' });
    expect(store.syncMeta.value.pending).toEqual(expect.arrayContaining(['p:words:A1:go', 'p:words:A1:you']));
    expect(store.syncMeta.value.tombstones['p:words:A1:go']).toBeGreaterThan(0);
  });

  it('hasOwnMaterial ignores empty defaults', () => {
    expect(hasOwnMaterial(store.defaultItem('words', 'A1:x'))).toBe(false);
    expect(hasOwnMaterial({ ...store.defaultItem('words', 'A1:x'), tags: ['база'] })).toBe(true);
  });
});

describe('hotkeys', () => {
  it('ignores key auto-repeat unless the binding allows it', () => {
    const known = vi.fn();
    const pan = vi.fn();
    const off = registerHotkeys({ k: known, ArrowLeft: { handler: pan, repeat: true } });
    const press = (key, repeat) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key, repeat, bubbles: true, cancelable: true }));
    press('k', false);
    press('k', true);
    press('k', true);
    press('ArrowLeft', true);
    expect(known).toHaveBeenCalledTimes(1);
    expect(pan).toHaveBeenCalledTimes(1);
    off();
  });
});

describe('Telegram theme', () => {
  it('keeps secondary text readable and cards lighter than the page', () => {
    const t = telegramTokens({
      bg_color: '#ffffff', secondary_bg_color: '#efeff3', section_bg_color: '#ffffff',
      text_color: '#000000', hint_color: '#999999', button_color: '#2481cc', button_text_color: '#ffffff',
    });
    expect(contrast('#999999', '#ffffff')).toBeLessThan(4.5);
    expect(t['--ink-2']).toBeNull(); // #999 on white fails 4.5:1 → keep ours
    expect(t['--bg']).toBe('#efeff3');
    expect(t['--surface']).toBe('#ffffff');
    expect(t['--accent']).toBe('#2481cc');
    expect(t['--surface-2']).toContain('color-mix');
    expect(t['--accent-soft']).toContain('var(--accent)');
    const dark = telegramTokens({ bg_color: '#212121', secondary_bg_color: '#0f0f0f', text_color: '#ffffff', hint_color: '#aaaaaa', subtitle_text_color: '#b0b0b0' });
    expect(dark['--ink-2']).toBe('#b0b0b0');
  });

  it('recognises a reload inside Telegram after the router replaced the launch hash', () => {
    expect(isTelegramUrl({ hash: '#/learn', search: '' })).toBe(false);
    sessionStorage.setItem('__telegram__initParams', '{"tgWebAppVersion":"7.0"}');
    expect(isTelegramUrl({ hash: '#/learn', search: '' })).toBe(true);
    sessionStorage.clear();
  });
});

describe('offline levels', () => {
  it('notices a dictionary rebuild and bypasses the service worker routes', () => {
    expect(levelOutdated({ version: 'a' }, 'b')).toBe(true);
    expect(levelOutdated({ version: 'a' }, 'a')).toBe(false);
    expect(levelOutdated({ date: 1 }, 'b')).toBe(false); // recorded before versions were kept
    expect(bypassUrl('https://x/audio/heart/ab.mp3')).toBe('https://x/audio/heart/ab.mp3?dl=1');
  });
});

describe('focus notes', () => {
  it('stay within the byte budget, newest first', () => {
    const notes = Array.from({ length: 500 }, (_, i) => ({ text: `${i} ${'я'.repeat(1999)}`, created: null }));
    const kept = fitNotes(notes);
    expect(kept[0].text.startsWith('0 ')).toBe(true);
    expect(kept.length).toBeLessThan(20);
    expect(valueBytes(kept)).toBeLessThanOrEqual(NOTES_BYTES);
  });
});
