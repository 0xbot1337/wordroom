// Settings and Offline pages: pure helpers and render tests (jsdom).
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render } from 'preact';
import { createStorage } from '../../lib/storage.js';
import * as store from '../../lib/store.js';
import {
  clampRetention, retentionText, confirmMatches, percent,
} from './prefs.js';
import { downloadVoice, recordedVoice, percentDone, usageShare } from './offline-logic.js';
import { resetProgress } from './reset.js';
import { pickOption, selectOptions } from '../../../test/select-utils.js';

vi.mock('../../lib/speech.js', async () => {
  const { signal: sig } = await import('@preact/signals');
  return {
    play: vi.fn(async () => true),
    playSentence: vi.fn(async () => true),
    playSample: vi.fn(async () => true),
    stop: vi.fn(),
    isPlaying: sig(false),
    playingKey: sig(null),
    deviceVoices: sig([{ key: 'device:Samantha', name: 'Samantha', lang: 'en-US' }]),
    speechAvailable: () => true,
    canHear: () => true,
    hasEnglishDeviceVoice: () => true,
    neuralVoiceOn: () => true,
    initVoices: () => {},
    rankVoices: () => [],
    voiceKey: () => '',
    RATES: [0.75, 0.85, 1, 1.1, 1.25],
    NEURAL_VOICES: ['heart', 'bella'],
  };
});

const offlineMock = vi.hoisted(() => ({ supported: true, estimate: { usage: 5 * 1024 * 1024, quota: 1024 ** 3 }, persisted: false }));
vi.mock('../../lib/offline.js', async () => {
  const store = await import('../../lib/store.js');
  return {
    CACHE_DATA: 'wr-offline-data',
    CACHE_AUDIO: 'wr-offline-audio',
    clearOfflineCaches: vi.fn(async () => {}),
    levelOutdated: (meta, version) => Boolean(meta?.version && version && meta.version !== version),
    offlineSupported: () => offlineMock.supported,
    downloadLevel: vi.fn(async (level, onProgress, { voice }) => {
      onProgress({ done: 0, total: 4, failed: 0, bytes: 0 });
      await new Promise((r) => setTimeout(r, 40));
      onProgress({ done: 2, total: 4, failed: 0, bytes: 2048 });
      await new Promise((r) => setTimeout(r, 40));
      onProgress({ done: 4, total: 4, failed: 0, bytes: 4096 });
      store.updateOfflineMeta((m) => ({ levels: { ...(m.levels || {}), [level]: { date: Date.now(), voice, files: 4, failed: 0 } } }));
      return { total: 4, failed: 0, bytes: 4096 };
    }),
    removeLevel: vi.fn(async (level) => {
      store.updateOfflineMeta((m) => { const levels = { ...(m.levels || {}) }; delete levels[level]; return { levels }; });
    }),
    storageEstimate: async () => offlineMock.estimate,
    requestPersist: vi.fn(async () => { offlineMock.persisted = true; return true; }),
    isPersisted: async () => offlineMock.persisted,
    formatBytes: (b) => `${Math.round(b / 1024)} КБ`,
  };
});

vi.mock('../../lib/data.js', async (orig) => ({
  ...(await orig()),
  getManifest: async () => ({ version: 't', levels: ['A1', 'B1'], counts: { A1: 1200, B1: 2400 }, files: {} }),
}));

const { default: Settings } = await import('./Settings.jsx');
const { default: OfflineSettings } = await import('./OfflineSettings.jsx');
const offline = await import('../../lib/offline.js');

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
async function until(fn, timeout = 10000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (fn()) return;
    await tick(10);
  }
  throw new Error(`condition not met: ${fn}`);
}
function typeInto(input, value) {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}
const byText = (root, sel, text) => [...root.querySelectorAll(sel)].find((el) => el.textContent.includes(text));
const labelled = (root, text) => {
  const label = byText(root, 'label', text);
  return label ? document.getElementById(label.htmlFor) : null;
};

describe('settings helpers', () => {
  it('clamps retention to 0.80–0.95 and explains it in plain words', () => {
    expect(clampRetention(0.5)).toBe(0.8);
    expect(clampRetention(0.99)).toBe(0.95);
    expect(clampRetention('x')).toBe(0.9);
    expect(percent(0.87)).toBe('87%');
    expect(retentionText(0.9)).toMatch('9 раз из 10');
    expect(retentionText(0.95)).toMatch('экзамен');
    expect(retentionText(0.8)).toMatch('времени совсем мало');
  });

  it('checks the typed confirmation', () => {
    expect(confirmMatches('  СБРОСИТЬ ')).toBe(true);
    expect(confirmMatches('сброс')).toBe(false);
  });

  it('offline helpers', () => {
    expect(downloadVoice(true, 'heart')).toBe('heart');
    expect(downloadVoice(false, 'heart')).toBe('none');
    expect(downloadVoice(true, 'device:x')).toBe('none');
    expect(recordedVoice(undefined)).toBe('none');
    expect(percentDone({ done: 1, total: 4 })).toBe(25);
    expect(percentDone(null)).toBe(0);
    expect(usageShare({ usage: 50, quota: 100 })).toBe(0.5);
    expect(usageShare(null)).toBe(null);
  });
});

describe('settings view', () => {
  let root;
  beforeEach(async () => {
    store.__resetStore({ storage: createStorage({ memory: true }) });
    await store.load();
    root = document.createElement('div');
    document.body.appendChild(root);
  });
  afterEach(() => {
    render(null, root);
    document.body.innerHTML = '';
  });

  it.runIf(import.meta.env.MODE === 'redesign')('changes the appearance inside settings and keeps a single link to advanced options', async () => {
    render(<Settings />, root);
    const picker = root.querySelector('.sd-appearance');
    expect(picker.open).toBe(false);
    picker.querySelector('summary').click();
    expect(picker.open).toBe(true);
    byText(picker, '.look-preset', 'Премиум').click();
    await until(() => store.settings.value.look?.style === 'premium');
    await until(() => picker.querySelector('summary').textContent.includes('Премиум'));
    expect(picker.querySelector('[aria-pressed="true"]').textContent).toContain('Премиум');
    expect(root.querySelectorAll('a[href="#/settings/look"]')).toHaveLength(1);
  });

  it('saves every preference at once', async () => {
    render(<Settings />, root);
    await until(() => root.querySelector('h1'));
    expect(root.querySelector('h1').textContent).toBe('Настройки');

    expect(root.querySelector('a[href="#/settings/look"]').textContent).toContain('Кабинет, синий');
    expect(root.textContent).toMatch(/Получится около \d+ минут/);

    const range = root.querySelector('input[type="range"]');
    expect(range.min).toBe('0.8');
    expect(range.max).toBe('0.95');
    typeInto(range, '0.93');
    await until(() => store.settings.value.retention === 0.93);
    await until(() => root.textContent.includes('Подходит перед экзаменом'));

    const type = async (label, value) => {
      const input = labelled(root, label);
      input.focus();
      await tick(20);
      typeInto(input, value);
      await tick(20);
      input.blur();
      return input;
    };
    await type('Новых слов', '23');
    await until(() => store.settings.value.dailyNew === 23);
    const reviews = await type('Повторений', '5000'); // the largest number means «no limit»
    await until(() => store.settings.value.dailyReviews === 1000);
    await until(() => reviews.value === 'Все');
    byText(root, '.count', 'Новых слов').querySelector('[aria-label$="больше"]').click();
    await until(() => store.settings.value.dailyNew === 25);

    const voice = labelled(root, 'Голос');
    expect(await selectOptions(voice)).toEqual(expect.arrayContaining(['heart', 'bella', 'device:Samantha']));
    await pickOption(voice, 'bella');
    expect(store.settings.value.voice).toBe('bella');

    const showTr = byText(root, '[role="switch"]', 'Показывать переводы сразу');
    showTr.click();
    await until(() => store.settings.value.showTranslations === true);

    byText(root, '[role="radio"]', '0,75×').click();
    await until(() => store.settings.value.rate === 0.75);

    const autoplay = byText(root, '[role="switch"]', 'Озвучивать слово');
    autoplay.click();
    await until(() => store.settings.value.autoplay === false);

    const name = labelled(root, 'Как к тебе обращаться');
    typeInto(name, '  Мира ');
    await tick(20);
    name.dispatchEvent(new Event('blur'));
    name.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    await until(() => store.settings.value.name === 'Мира');

    expect(root.querySelector('a[href="#/placement"]').textContent).toContain('Тест уровня');
    expect(root.querySelector('a[href="#/settings/offline"]')).toBeTruthy();
  });

  it('resets progress only after the typed confirmation', async () => {
    store.updateItem('words', 'A1:go', { status: 'known' });
    store.updateItem('custom', 'c1', { status: 'learning', en: 'gizmo', ru: 'штука' });
    store.addReview({ k: 'words:A1:go', r: 3 });
    store.updateDaily({ newDone: 4, streak: 6 });
    render(<Settings />, root);
    await until(() => byText(root, 'button', 'Сбросить…'));
    byText(root, 'button', 'Сбросить…').click();
    await until(() => document.querySelector('[role="alertdialog"]'));
    const dialog = document.querySelector('[role="alertdialog"]');
    const confirm = byText(dialog, 'button', 'Сбросить прогресс');
    expect(confirm.disabled).toBe(true);
    typeInto(labelled(dialog, 'чтобы подтвердить'), 'Сбросить');
    await until(() => !byText(dialog, 'button', 'Сбросить прогресс').disabled);
    dialog.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await until(() => store.reviews.value.length === 0);
    expect(store.getItem('words', 'A1:go')).toBeFalsy();
    expect(store.getItem('custom', 'c1')).toBeTruthy(); // own words kept by default
    expect(store.daily.value.streak).toBe(0);
    expect(store.daily.value.newDone).toBe(0);
  });

  it('resetProgress can drop own words too', () => {
    store.updateItem('custom', 'c1', { status: 'learning', en: 'gizmo', ru: 'штука' });
    expect(resetProgress({ keepCustom: false }).items).toBe(1);
    expect(store.getItem('custom', 'c1')).toBeFalsy();
  });
});

describe('offline view', () => {
  let root;
  beforeEach(async () => {
    store.__resetStore({ storage: createStorage({ memory: true }) });
    await store.load();
    offlineMock.supported = true;
    offlineMock.persisted = false;
    root = document.createElement('div');
    document.body.appendChild(root);
  });
  afterEach(() => {
    render(null, root);
    document.body.innerHTML = '';
  });

  it('says when the browser cannot work offline', async () => {
    offlineMock.supported = false;
    render(<OfflineSettings />, root);
    await until(() => root.textContent.includes('Офлайн-режим недоступен'));
  });

  it('downloads a level with progress, shows storage, asks to persist and removes the level', async () => {
    render(<OfflineSettings />, root);
    await until(() => root.querySelector('[aria-label="Скачать уровень B1 для офлайна"]'));
    expect(root.textContent).toMatch(/2\s?400 слов/u);
    await until(() => root.textContent.includes('Занято 5120 КБ'));

    root.querySelector('[aria-label="Скачать уровень B1 для офлайна"]').click();
    await until(() => root.querySelector('[role="progressbar"][aria-label="Скачивание уровня B1"]'));
    await until(() => store.offlineMeta.value.levels?.B1);
    expect(offline.downloadLevel).toHaveBeenCalledWith('B1', expect.any(Function), expect.objectContaining({ voice: 'heart' }));
    await until(() => root.textContent.includes('с озвучкой'));

    byText(root, 'button', 'Включить').click();
    await until(() => root.textContent.includes('Включено: браузер не удалит'));

    root.querySelector('[aria-label="Удалить уровень B1 с устройства"]').click();
    await until(() => !store.offlineMeta.value.levels?.B1);
    expect(offline.removeLevel).toHaveBeenCalledWith('B1', 'heart');
  });

  it('skips audio when the audio toggle is off', async () => {
    store.updateOfflineMeta({ audio: false });
    render(<OfflineSettings />, root);
    await until(() => root.querySelector('[aria-label="Скачать уровень A1 для офлайна"]'));
    root.querySelector('[aria-label="Скачать уровень A1 для офлайна"]').click();
    await until(() => store.offlineMeta.value.levels?.A1);
    expect(offline.downloadLevel).toHaveBeenLastCalledWith('A1', expect.any(Function), expect.objectContaining({ voice: 'none' }));
  });
});

