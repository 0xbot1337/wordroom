// The cabinet (#/account when signed in): its numbers, tabs, avatar and the daily Telegram message.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'preact';
import * as store from '../src/lib/store.js';
import { createStorage } from '../src/lib/storage.js';
import { serverAvailable } from '../src/lib/api.js';
import { configureData, clearDataCache } from '../src/lib/data.js';
import { addDays, dayKey, dayStart } from '../src/lib/date.js';
import { stopSync } from '../src/lib/sync.js';
import { AVATARS, Avatar } from '../src/components/Avatar.jsx';
import { Rail } from '../src/shell/Chrome.jsx';
import Account from '../src/views/account/Account.jsx';
import { tabOf } from '../src/views/account/Cabinet.jsx';
import { MAX_PHOTO_BYTES, cropRect, encodePicture } from '../src/views/account/photo.js';
import { ACHIEVEMENTS, achievements, activity, examSets, lessonsRead, todayState, wordCounts, wordLists } from '../src/views/account/summary.js';

vi.mock('../src/views/account/photo.js', async (original) => ({
  ...(await original()),
  // jsdom neither decodes pictures nor draws on a canvas
  openPicture: async (file) => {
    if (!file.type.startsWith('image/')) throw new Error('Это не картинка. Выбери фото или рисунок.');
    return { source: {}, width: 800, height: 400, close() {} };
  },
  drawPicture: () => {},
}));

const NOW = new Date(2026, 11, 24, 15, 0, 0);
const TODAY = dayKey(NOW);
const at = (daysAgo, hour = 12) => dayStart(addDays(TODAY, -daysAgo)).getTime() + hour * 3_600_000;
const item = (id, more = {}) => ({ c: 'words', id, status: 'learning', firstSeen: TODAY, updatedAt: 1, ...more });
const mapOf = (...items) => new Map(items.map((it) => [`${it.c}:${it.id}`, it]));
const review = (k, t, r = 3) => ({ rid: `${k}${t}`, k, t, r, m: 'flash', ms: 5000 });

describe('numbers of the cabinet', () => {
  it('counts words, the words started this week and the due ones', () => {
    const due = { due: new Date(at(1)).toISOString() };
    const items = mapOf(
      item('a', { status: 'known', firstSeen: addDays(TODAY, -40) }),
      item('b', { status: 'review', card: due, firstSeen: addDays(TODAY, -6) }),
      item('c', { status: 'learning', card: { due: new Date(at(-3)).toISOString() }, firstSeen: addDays(TODAY, -7) }),
      item('d', { status: 'new', firstSeen: TODAY }),
      item('e', { status: 'paused', card: due, firstSeen: addDays(TODAY, -30) }),
    );
    expect(wordCounts(items, NOW)).toEqual({ known: 1, learning: 2, due: 1, fresh: 1 });
    expect(wordCounts(new Map(), NOW)).toEqual({ known: 0, learning: 0, due: 0, fresh: 0 });
  });

  it('counts activity and takes the lesson only from today', () => {
    const log = [review('words:a', at(9)), review('words:a', at(6)), review('words:b', at(0))];
    const act = activity(log, {}, NOW);
    expect(act).toMatchObject({ days: 3, reviews: 3, week: { reviews: 2, days: 2 } });
    expect(act.best).toBeGreaterThanOrEqual(act.streak);
    const saved = { date: TODAY, newDone: 5, reviewsDone: 7, minutes: 6.4, goalMet: true, lessonDone: true };
    expect(todayState(saved, { dailyMinutes: 20 }, NOW)).toEqual({ met: true, minutes: 6, goal: 20, newDone: 5, reviewsDone: 7, started: true });
    expect(todayState({ ...saved, date: addDays(TODAY, -1) }, {}, NOW)).toEqual({ met: false, minutes: 0, goal: 15, newDone: 0, reviewsDone: 0, started: false });
  });

  it('lists words with the newest first', () => {
    const items = mapOf(
      item('old', { firstSeen: '2026-11-01', updatedAt: 50, hard: true }),
      item('k1', { status: 'known', firstSeen: '2026-10-01', updatedAt: 10 }),
      item('k2', { status: 'known', firstSeen: '2026-10-02', updatedAt: 20 }),
      item('fresh', { fav: true }),
      item('later', { status: 'new', firstSeen: null }),
      item('own1', { c: 'custom', en: 'serendipity', status: 'new', firstSeen: null }),
    );
    const lists = wordLists(items, 2);
    expect(lists.added).toEqual({ total: 4, keys: ['words:fresh', 'words:old'] });
    expect(lists.learned).toEqual({ total: 2, keys: ['words:k2', 'words:k1'] });
    expect([lists.hard.keys, lists.fav.keys, lists.own.keys]).toEqual([['words:old'], ['words:fresh'], ['custom:own1']]);
  });

  it('gives an achievement only when the number reaches its step', () => {
    const by = (numbers) => Object.fromEntries(achievements(numbers).map((a) => [a.id, a]));
    expect(by({ words: 9 }).words).toMatchObject({ earned: 0, reached: 0, next: 10 });
    expect(by({ words: 100 }).words).toMatchObject({ earned: 3, reached: 100, next: 250 });
    expect(by({ streak: 400 }).streak).toMatchObject({ earned: 8, reached: 365, next: null });
    expect(achievements({}).every((a) => a.value === 0 && a.earned === 0)).toBe(true);
    for (const a of ACHIEVEMENTS) expect([...a.steps].sort((x, y) => x - y)).toEqual(a.steps);
  });

  it('reads grammar and exam results and tolerates broken ones', () => {
    const theory = { grammar: { a: { read: 5 }, b: { read: 0 }, c: null }, exams: { ct: { sets: { t1: { 1: [90, 9, 10, 5], 2: [50, 5, 10, 6] }, t2: { 1: [10, 1, 10, 7] } } }, sat: {} } };
    expect([lessonsRead(theory), examSets(theory)]).toEqual([1, 3]);
    expect([lessonsRead({}), examSets(undefined), examSets({ exams: { ct: { sets: 5 } } })]).toEqual([0, 0, 0]);
  });
});

describe('picture', () => {
  it('cuts a square that stays inside the picture', () => {
    const wide = { width: 800, height: 400 };
    expect(cropRect(wide)).toEqual({ sx: 200, sy: 0, size: 400 });
    expect(cropRect(wide, { zoom: 2, x: 1, y: 1 })).toEqual({ sx: 600, sy: 200, size: 200 });
    expect(cropRect({ width: 300, height: 900 }, { zoom: 0.2, x: 0, y: 0 })).toEqual({ sx: 0, sy: 0, size: 300 });
  });

  const canvas = (answer) => {
    const asked = [];
    return { asked, toBlob: (done, type, quality) => { asked.push([type, quality]); done(answer(type, quality)); } };
  };
  it('lowers the quality until the picture fits', async () => {
    const c = canvas((type, q) => ({ type, size: q > 0.7 ? MAX_PHOTO_BYTES + 1 : MAX_PHOTO_BYTES }));
    expect(await encodePicture(c)).toEqual({ type: 'image/webp', size: MAX_PHOTO_BYTES });
    expect(c.asked.map(([type]) => type)).toEqual(['image/webp', 'image/webp', 'image/webp']);
  });
  it('takes JPEG where the browser cannot write WebP, and says so when nothing fits', async () => {
    const png = canvas((type) => ({ type: type === 'image/webp' ? 'image/png' : type, size: 100 }));
    expect((await encodePicture(png)).type).toBe('image/jpeg');
    await expect(encodePicture(canvas((type) => ({ type, size: MAX_PHOTO_BYTES * 2 })))).rejects.toThrow('Не получилось подготовить');
    await expect(encodePicture(canvas(() => null))).rejects.toThrow('Не получилось подготовить');
  });
});

// ---------------------------------------------------------------- page
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
async function until(fn, timeout = 3000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (fn()) return;
    await tick(10);
  }
  throw new Error(`condition not met: ${fn}\n${document.body.textContent.slice(0, 900)}`);
}
const WORDS = [['A1:give', 'give', 'давать'], ['A1:gift', 'gift', 'подарок']];
const FILES = {
  'manifest.json': { version: 't', levels: ['A1'], chunkSize: 200, files: { levels: { A1: 'a1.json' }, details: {}, lessons: 'lessons.json', exams: 'exams.json' } },
  'a1.json': { level: 'A1', words: WORDS.map(([id, en, ru]) => ({ id, en, ru, level: 'A1', pos: 'noun' })) },
  'lessons.json': { grammar: [{ id: 'g1', title: 'To be', exercises: 4 }, { id: 'g2', title: 'Have got', exercises: 4 }] },
  'exams.json': { exams: [{ id: 'ct', title: 'ЦТ', topics: [{ id: 't1', sets: [{ id: '1' }, { id: '2' }, { id: '3' }, { id: '4' }] }], tests: [] }] },
};
const reply = (body, status = 200) => ({ ok: status < 400, status, headers: { get: () => 'application/json' }, json: async () => body });
const DAILY = { available: true, linked: true, on: true, hour: 17, tz: 'Europe/Minsk', blocked: false };
const USER = { id: 7, email: 'ann@example.com', name: 'Аня', createdAt: '2026-03-02T10:00:00.000Z', hasPassword: true, avatar: null };

let root;
let calls;
let routes; // 'METHOD /path' → body | (request) => body; missing → 404
const show = (query = {}) => render(<Account route={{ path: '/account' }} query={query} />, root);
const button = (text, from = document) => [...from.querySelectorAll('button')].find((b) => b.textContent.includes(text) || b.getAttribute('aria-label') === text);
const panel = (id) => root.querySelector(`#cab-panel-${id}`);
const called = (method, path) => calls.filter((c) => c.method === method && c.path === path);

beforeEach(async () => {
  store.__resetStore({ storage: createStorage({ memory: true }) });
  await store.load();
  configureData({ base: 'http://test.local/data/', fetch: async (url) => {
    const body = FILES[url.replace('http://test.local/data/', '')];
    return body ? reply(body) : reply({}, 404);
  } });
  clearDataCache();
  serverAvailable.value = true;
  calls = [];
  routes = {};
  vi.stubGlobal('fetch', async (url, { method = 'GET', body } = {}) => {
    const path = String(url).split('?')[0];
    const call = { method, path, body: body && JSON.parse(body) };
    calls.push(call);
    const route = routes[`${method} ${path}`];
    if (route === undefined) return reply({ error: { code: 'not_found', message: 'Нет такого адреса' } }, 404);
    const res = typeof route === 'function' ? route(call) : route;
    return res?.fail ? reply({ error: { code: 'x', message: 'Ошибка сервера' } }, res.fail) : reply(res);
  });
  URL.createObjectURL = vi.fn(() => 'blob:picture');
  URL.revokeObjectURL = vi.fn();
  store.setAuth({ token: 't', user: USER });
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  document.body.innerHTML = '';
  stopSync();
  serverAvailable.value = null;
  vi.unstubAllGlobals();
});

describe('cabinet', () => {
  it('knows its tabs', () => {
    expect([tabOf({}), tabOf({ tab: 'plus' }), tabOf({ tab: 'nope' }), tabOf(undefined)]).toEqual(['overview', 'plus', 'overview', 'overview']);
  });

  it('shows who I am, real totals, weak words and course progress', async () => {
    routes['GET /api/stats'] = { totalReviews: 25_500 };
    const today = dayKey();
    store.progress.value = mapOf(item('A1:give', { firstSeen: today }), item('A1:gift', { status: 'known', firstSeen: '2026-01-01' }));
    store.reviews.value = [review('words:A1:give', Date.now() - 60_000, 1)];
    store.theory.value = { ...store.theory.value, grammar: { g1: { read: 1 } }, exams: { ct: { sets: { t1: { 1: [90, 9, 10, 5] } } } } };
    show();
    await until(() => panel('overview').textContent.includes('Грамматика и экзамены') && panel('overview').querySelector('.cab-words a'));
    expect(root.querySelector('.cab-head').textContent).toContain('Аня');
    expect(root.querySelector('.cab-head').textContent).toContain('В Wordroom с 2 марта 2026');
    const tiles = Object.fromEntries([...root.querySelectorAll('.cab-tile')].map((t) => [t.querySelector('dt').textContent, t.querySelector('.cab-tile__value').textContent.replace(/\s/g, ' ')]));
    expect(tiles).toMatchObject({ Знаю: '1', Учу: '1', 'Новых за неделю': '1', Повторений: '25 500' });
    const weak = root.querySelector('.cab-words a');
    expect([weak.textContent, weak.getAttribute('href')]).toEqual(['give', '#/word/A1%3Agive']);
    expect(root.textContent).not.toContain('давать'); // hidden until asked for, like everywhere else
    expect([...root.querySelectorAll('.cab-course')].map((r) => r.textContent)).toEqual(['Грамматика1 из 2 уроков', 'ЦТ1 из 4 наборов']);
    expect(root.querySelectorAll('.cab-ach.is-earned')).toHaveLength(3); // reviews, grammar, exams
  });

  it('works for a new learner and without /api/stats', async () => {
    show();
    await until(() => root.textContent.includes('Начни первое занятие'));
    expect(root.querySelectorAll('.cab-ach')).toHaveLength(ACHIEVEMENTS.length);
    expect(root.querySelector('.cab-ach.is-earned')).toBeNull();
    expect(root.textContent).toContain('Серии пока нет');
  });

  it('puts German first for a German course', async () => {
    store.updateSettings({ course: 'de', deLevel: 'B1' });
    store.german.value = new Map([['x', { status: 'known' }], ['y', { status: 'review', card: { due: '2020-01-01T00:00:00.000Z' } }]]);
    show();
    await until(() => root.querySelector('.cab-overview'));
    expect(root.querySelector('.cab-head').textContent).toContain('B1');
    expect(root.querySelector('.cab-overview .card').textContent).toBe('НемецкийЗнаю1Учу1К повторению1Начать занятие');
    expect(root.textContent).not.toContain('Начни первое занятие');
  });

  it('lists my words with links to the library', async () => {
    store.progress.value = mapOf(item('A1:give', { hard: true }), item('A1:gift', { status: 'known' }));
    show({ tab: 'words' });
    await until(() => panel('words').querySelectorAll('.cab-words a').length === 4); // started: both, learned, hard
    const links = [...panel('words').querySelectorAll('.cab-card__foot a')].map((a) => a.getAttribute('href'));
    expect(links).toEqual(['#/library?sort=recent', '#/library?st=known', '#/library/difficult', '#/library?add=1']);
    expect(panel('overview').textContent).toBe('');
    expect(root.querySelector('[role="tab"][aria-selected="true"]').textContent).toBe('Мои слова');
  });

  it('shows the subscription, its absence on the server and an error', async () => {
    routes['GET /api/plus'] = { active: true, plan: 'year', until: '2090-05-01T00:00:00.000Z', forever: false, orders: [] };
    show({ tab: 'plus' });
    await until(() => panel('plus').textContent.includes('Подписка действует до'));
    expect(panel('plus').querySelector('a').getAttribute('href')).toBe('#/plus');

    render(null, root);
    store.setAuth({ token: 't', user: { ...USER, id: 8 } }); // another account never sees the first one's state
    delete routes['GET /api/plus'];
    show({ tab: 'plus' });
    await until(() => panel('plus').textContent.includes('подписка не подключена'));

    render(null, root);
    routes['GET /api/plus'] = { fail: 500 };
    show({ tab: 'plus' });
    await until(() => button('Попробовать ещё раз', panel('plus')));
  });
});

describe('daily message', () => {
  const linked = { ...USER, telegram: { username: 'ann' } };
  const settings = () => panel('settings');

  it('switches the message and sends the hour with the time zone of the device', async () => {
    store.setAuth({ token: 't', user: linked });
    let daily = { ...DAILY, blocked: true };
    routes['GET /api/profile'] = () => ({ avatar: null, daily });
    routes['PATCH /api/profile'] = ({ body }) => { daily = { ...daily, ...body.daily, blocked: false }; return { avatar: null, daily }; };
    show({ tab: 'settings' });
    await until(() => settings().querySelector('[role="switch"]'));
    expect(settings().textContent).toContain('отправь ему /start');
    const hour = settings().querySelector('.cab-hour [role="combobox"]');
    expect(hour.textContent).toContain('17:00');
    hour.click();
    await until(() => document.querySelector('[role="option"]'));
    [...document.querySelectorAll('[role="option"]')].find((o) => o.textContent.includes('08:00')).click();
    await until(() => called('PATCH', '/api/profile').length === 1);
    expect(called('PATCH', '/api/profile')[0].body).toEqual({ daily: { hour: 8, tz: Intl.DateTimeFormat().resolvedOptions().timeZone } });
    await until(() => !settings().textContent.includes('отправь ему /start'));

    settings().querySelector('[role="switch"]').click();
    await until(() => called('PATCH', '/api/profile').length === 2);
    expect(called('PATCH', '/api/profile')[1].body).toEqual({ daily: { on: false } });
    await until(() => !settings().querySelector('.cab-hour'));
  });

  it('shows the time zone as an offset and offers the one of the device only when the clocks differ', async () => {
    store.setAuth({ token: 't', user: linked });
    const device = vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone: 'Europe/Moscow' });
    let daily = DAILY; // Minsk: the same time as in Moscow
    routes['GET /api/profile'] = () => ({ avatar: null, daily });
    routes['PATCH /api/profile'] = ({ body }) => { daily = { ...daily, ...body.daily }; return { avatar: null, daily }; };
    try {
      show({ tab: 'settings' });
      await until(() => settings().querySelector('.cab-hour'));
      expect(settings().textContent).toContain('Часовой пояс: UTC+3.');
      expect(button('Взять пояс устройства', settings())).toBeUndefined();

      render(null, root);
      daily = { ...DAILY, tz: 'Asia/Yekaterinburg' };
      show({ tab: 'settings' });
      await until(() => button('Взять пояс устройства', settings()));
      expect(settings().textContent).toContain('Часовой пояс: UTC+5, на этом устройстве: UTC+3.');
      button('Взять пояс устройства', settings()).click();
      await until(() => !button('Взять пояс устройства', settings()));
      expect(called('PATCH', '/api/profile').at(-1).body).toEqual({ daily: { tz: 'Europe/Moscow' } });

      render(null, root);
      device.mockReturnValue({ timeZone: 'Etc/Unknown' }); // the server would refuse it, and the hour with it
      show({ tab: 'settings' });
      await until(() => settings().querySelector('.cab-hour [role="combobox"]'));
      settings().querySelector('.cab-hour [role="combobox"]').click();
      await until(() => document.querySelector('[role="option"]'));
      [...document.querySelectorAll('[role="option"]')].find((o) => o.textContent.includes('08:00')).click();
      await until(() => called('PATCH', '/api/profile').length === 2);
      expect(called('PATCH', '/api/profile')[1].body).toEqual({ daily: { hour: 8 } });
    } finally {
      device.mockRestore();
    }
  });

  it('returns the switch when saving fails', async () => {
    store.setAuth({ token: 't', user: linked });
    routes['GET /api/profile'] = { avatar: null, daily: DAILY };
    routes['PATCH /api/profile'] = { fail: 500 };
    show({ tab: 'settings' });
    await until(() => settings().querySelector('[role="switch"]'));
    settings().querySelector('[role="switch"]').click();
    await until(() => called('PATCH', '/api/profile').length === 1);
    await until(() => settings().querySelector('[role="switch"]').getAttribute('aria-checked') === 'true');
  });

  it('asks nothing until the settings are open, and stays away without a bot', async () => {
    store.setAuth({ token: 't', user: linked });
    routes['GET /api/profile'] = { avatar: null, daily: { ...DAILY, available: false } };
    show();
    await until(() => called('GET', '/api/stats').length === 1);
    expect(called('GET', '/api/profile')).toHaveLength(0);
    show({ tab: 'settings' });
    await until(() => called('GET', '/api/profile').length === 1);
    await tick(30);
    expect(settings().textContent).not.toContain('Сообщение в Telegram');
  });
});

describe('avatar', () => {
  const openPicker = async () => {
    show();
    await until(() => button('Сменить аватар', root));
    button('Сменить аватар', root).click();
    await until(() => document.querySelector('[role="dialog"]'));
    return document.querySelector('[role="dialog"]');
  };

  it('draws every built-in picture, and a letter for anything unknown', () => {
    expect(AVATARS).toHaveLength(16);
    for (const a of AVATARS) {
      render(<Avatar value={`set:${a.id}`} />, root);
      expect(root.querySelector('svg.avatar__art')).not.toBeNull();
    }
    for (const value of [null, 'set:dragon', 'set:constructor', 'photo:0123456789abcdef', 'x']) {
      render(<Avatar user={USER} value={value} />, root);
      expect([root.querySelector('svg'), root.textContent]).toEqual([null, 'А']);
    }
  });

  it('saves a built-in picture and shows it in the header and the navigation', async () => {
    routes['PATCH /api/profile'] = ({ body }) => ({ avatar: body.avatar, daily: DAILY });
    const nav = document.body.appendChild(document.createElement('div'));
    render(<Rail />, nav);
    expect(nav.querySelector('[data-tour="account"] .avatar').textContent).toBe('А');
    const dialog = await openPicker();
    const radios = [...dialog.querySelectorAll('input[type="radio"]')];
    expect(radios).toHaveLength(17);
    expect(radios[0].checked).toBe(true);
    radios[1].click();
    await until(() => dialog.querySelectorAll('input[type="radio"]')[1].checked && !radios[0].checked);
    await tick(30);
    button('Сохранить', dialog).click();
    await until(() => store.user.value.avatar === 'set:fox');
    expect(called('PATCH', '/api/profile')[0].body).toEqual({ avatar: 'set:fox' });
    await until(() => root.querySelector('.cab-head svg.avatar__art') && nav.querySelector('[data-tour="account"] svg.avatar__art'));
    render(null, nav);
  });

  it('crops, encodes and uploads an own picture', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done, type) => done(new Blob(['pixels'], { type })));
    routes['POST /api/profile/avatar'] = { user: { ...USER, avatar: 'photo:0123456789abcdef' } };
    const dialog = await openPicker();
    const input = dialog.querySelector('input[type="file"]');
    const choose = (file) => {
      Object.defineProperty(input, 'files', { configurable: true, value: [file] });
      input.dispatchEvent(new Event('change', { bubbles: true }));
    };
    choose(new File(['text'], 'a.txt', { type: 'text/plain' }));
    await until(() => dialog.querySelector('[role="alert"]')?.textContent.includes('Это не картинка'));
    choose(new File(['x'], 'me.png', { type: 'image/png' }));
    await until(() => dialog.querySelector('canvas'));
    expect(dialog.querySelector('[role="alert"]')).toBeNull();
    // 800 × 400 at zoom 1 can only move sideways
    expect([...dialog.querySelectorAll('input[type="range"]')].map((r) => r.disabled)).toEqual([false, false, true]);
    button('Сохранить', dialog).click();
    await until(() => store.user.value.avatar === 'photo:0123456789abcdef');
    expect(called('POST', '/api/profile/avatar')[0].body).toEqual({ image: btoa('pixels') });
    await until(() => root.querySelector('.cab-head img')?.getAttribute('src') === 'blob:picture');
    expect(calls.some((c) => c.path.startsWith('/api/profile/avatar/'))).toBe(false); // no second download
  });

  it('keeps the dialog and the old avatar when the server refuses', async () => {
    routes['PATCH /api/profile'] = { fail: 500 };
    const dialog = await openPicker();
    dialog.querySelectorAll('input[type="radio"]')[3].click();
    await tick(30);
    button('Сохранить', dialog).click();
    await until(() => dialog.querySelector('[role="alert"]')?.textContent.includes('Ошибка сервера'));
    expect(store.user.value.avatar).toBeNull();
  });
});
