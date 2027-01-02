// Several tabs of one browser: one storage, each tab with its own memory and its own sync. Nothing a tab has stored may
// miss the server, whichever tab syncs, changes something or is closed, and in whatever order.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createStorage } from '../src/lib/storage.js';
import { answerRow, appendRows, eventsOf } from '../src/views/exams/prep/log.js';

const net = vi.hoisted(() => ({ up: true, server: null, pause: null, health: null, loseAnswer: false }));
vi.mock('../src/lib/api.js', async () => {
  const { signal } = await import('@preact/signals');
  class ApiError extends Error { constructor(code) { super(code); this.code = code; } }
  const serverAvailable = signal(null);
  const call = async (fn) => {
    if (!net.up) throw new ApiError('network');
    await net.pause?.('sent');
    const res = structuredClone(fn());
    await net.pause?.('answered');
    if (net.loseAnswer) { net.loseAnswer = false; throw new ApiError('network'); }
    return res;
  };
  return {
    ApiError, serverAvailable, detectServer: async () => { await net.health?.(); serverAvailable.value = net.up; return net.up; },
    api: {
      get: (path) => call(() => net.server.get(Number(/since=(\d+)/.exec(path)[1]))),
      post: (path, body) => { const sent = structuredClone(body); return call(() => net.server.post(sent)); },
    },
  };
});
vi.mock('../src/lib/toast.js', () => ({ toast: () => {}, toastError: () => {} }));

function fakeServer() {
  let rev = 0;
  const kv = new Map(), reviews = new Map();
  const since = (n, except = new Set()) => ({
    rev, more: false, items: [...kv].filter(([k, v]) => v.rev > n && !except.has(k)).map(([key, v]) => ({ key, value: v.value, updatedAt: v.updatedAt, deleted: v.deleted })),
    reviews: [...reviews.values()].filter((r) => r.rev > n).map(({ rev: _, ...r }) => r),
  });
  return {
    kv, reviews, posts: 0, get: (n) => since(n),
    post({ since: n, items, reviews: list }) {
      this.posts += 1;
      const won = new Set();
      for (const it of items) if (!(kv.get(it.key)?.updatedAt >= it.updatedAt)) { kv.set(it.key, { value: it.deleted ? null : it.value, updatedAt: it.updatedAt, deleted: Boolean(it.deleted), rev: ++rev }); won.add(it.key); }
      for (const r of list) if (!reviews.has(`${r.k}|${r.t}`)) reviews.set(`${r.k}|${r.t}`, { ...r, rev: ++rev });
      const out = since(n, won);
      for (const it of items) if (!won.has(it.key) && !out.items.some((x) => x.key === it.key)) { const v = kv.get(it.key); out.items.push({ key: it.key, value: v.value, updatedAt: v.updatedAt, deleted: v.deleted }); }
      return out;
    },
  };
}

const ACCOUNT = { token: 't', user: { id: 7, email: 'a@b.c' } };
let disk, open, n = 0;
/** A tab: its own copy of every module, the common storage. */
async function tab({ storage = disk(), load = true } = {}) {
  vi.resetModules();
  const store = await import('../src/lib/store.js'), sync = await import('../src/lib/sync.js'), { resetProgress } = await import('../src/views/settings/reset.js');
  store.__resetStore({ storage });
  if (load) await store.load();
  const t = { store, sync, reset: resetProgress, go: () => sync.syncNow(), async close({ crash = false } = {}) { if (!crash) await store.flush(); sync.stopSync(); store.__resetStore({ storage: createStorage({ memory: true }) }); open.delete(t); } };
  open.add(t);
  return t;
}
const stored = async (key) => (await disk().get(key));
const queued = async () => { const s = await stored('sync'); return { pending: [...(s?.pending ?? [])].sort(), reviews: [...(s?.reviewQueue ?? [])].sort() }; };
/** Whatever is in the storage is on the server at this version or waits in the queue, and the other way round. */
async function whole() {
  const all = new Map(await disk().entries()), sync = all.get('sync'), lost = [];
  for (const [key, v] of all) {
    if (!/^(p:|de:|prep:|settings$|daily$|focus$|theory$)/.test(key) || !v.updatedAt) continue;
    if (!(net.server.kv.get(key)?.updatedAt >= v.updatedAt) && !sync.pending.includes(key)) lost.push(key);
  }
  for (const r of all.get('reviews') ?? []) if (!net.server.reviews.has(`${r.k}|${r.t}`) && !sync.reviewQueue.includes(`${r.k}|${r.t}`)) lost.push(`${r.k}|${r.t}`);
  for (const id of sync?.reviewQueue ?? []) if (!(all.get('reviews') ?? []).some((r) => `${r.k}|${r.t}` === id)) lost.push(`empty ${id}`);
  return lost;
}
const words = (t, from, count) => { for (let i = from; i < from + count; i++) { t.store.updateItem('words', `A1:w${i}`, { status: 'learning', by: i }); t.store.addReview({ k: `words:A1:w${i}`, r: 3, t: 1000 + i }); } };
const answer = (t, id, at = Date.now()) => { const r = appendRows(t.store.prep.peek(), 'ct', 'samedev1', [answerRow({ at, topic: 'a5', id, right: true })]); t.store.savePrep(r.set, r.drop); };
const answers = (values) => eventsOf(new Map([...values].filter(([k]) => k.startsWith('prep:')).map(([k, v]) => [k.slice(5), v.value ?? v])), 'ct').map((e) => e.id).sort();

const kinds = {
  memory: () => { const one = createStorage({ memory: true }); return () => one; },
  // Every tab has its own connection to the database.
  IndexedDB: () => { const dbName = `tabs-${++n}`, first = createStorage({ dbName }); let used = false; return () => { if (!used) { used = true; return first; } return createStorage({ dbName }); }; },
};
beforeEach(() => { open = new Set(); net.up = true; net.server = fakeServer(); net.pause = null; net.health = null; net.loseAnswer = false; vi.spyOn(console, 'warn').mockImplementation(() => {}); });
afterEach(async () => { for (const t of [...open]) await t.close({ crash: true }); vi.restoreAllMocks(); vi.useRealTimers(); });

describe.each(Object.keys(kinds))('tabs over %s', (kind) => {
  beforeEach(async () => { disk = kinds[kind](); await disk().set('auth', ACCOUNT); });
  /** Two tabs that have synced once. */
  const pair = async () => { const A = await tab(), B = await tab(); await A.go(); await B.go(); return [A, B]; };

  it('(a) what a tab did offline before it was closed is sent by an idle tab', async () => {
    const [A, B] = await pair();
    net.up = false;
    words(A, 0, 5); A.store.updateTheory({ grammar: { be: { read: true } } }); answer(A, 'x1');
    await A.close();
    net.up = true;
    expect(await B.go()).toBe(true);
    await B.store.flush();
    for (let i = 0; i < 5; i++) expect(net.server.kv.get(`p:words:A1:w${i}`).value.by).toBe(i);
    expect(net.server.reviews.size).toBe(5);
    expect(net.server.kv.get('theory').value.grammar).toEqual({ be: { read: true } });
    expect(answers(net.server.kv)).toEqual(['x1']);
    expect(await queued()).toEqual({ pending: [], reviews: [] });
    expect(B.store.getItem('words', 'A1:w3').by).toBe(3);
    expect(B.store.reviews.value).toHaveLength(5);
  });

  it('(a) a fresh tab finds the whole queue when the idle tab only changes something itself', async () => {
    const [A, B] = await pair();
    net.up = false;
    words(A, 0, 5); A.store.updateTheory({ grammar: { be: { read: true } } }); answer(A, 'x1');
    await A.close();
    words(B, 10, 1); B.store.updateTheory({ grammar: { have: { read: true } } }); answer(B, 'x2');
    await B.close();
    const C = await tab();
    expect(C.store.reviews.value).toHaveLength(6);
    expect(C.store.pendingReviews()).toHaveLength(6);
    expect(C.store.theory.value.grammar).toEqual({ be: { read: true }, have: { read: true } });
    net.up = true;
    await C.go(); await C.store.flush();
    expect([...net.server.kv.keys()].filter((k) => k.startsWith('p:'))).toHaveLength(6);
    expect(net.server.reviews.size).toBe(6);
    expect(net.server.kv.get('theory').value.grammar).toEqual({ be: { read: true }, have: { read: true } });
    expect(answers(net.server.kv)).toEqual(['x1', 'x2']);
    expect(await queued()).toEqual({ pending: [], reviews: [] });
  });

  it('(b) the periodic sync of one tab leaves what the other is recording', async () => {
    const [A, B] = await pair();
    net.pause = async (when) => { if (when === 'answered') { net.pause = null; net.up = false; words(A, 0, 3); await A.store.flush(); } };
    await B.go(); // A writes between the answer of the server and the end of the sync of B
    await B.store.flush();
    await A.close();
    expect((await queued()).pending).toEqual(['p:words:A1:w0', 'p:words:A1:w1', 'p:words:A1:w2']);
    expect((await queued()).reviews).toHaveLength(3);
    net.up = true;
    const C = await tab();
    await C.go();
    expect(net.server.reviews.size).toBe(3);
    expect(net.server.kv.has('p:words:A1:w2')).toBe(true);
  });

  it('(c) unsent changes of both tabs stay: words, reviews, theory, focus, settings, the day', async () => {
    const [A, B] = await pair();
    net.up = false;
    words(A, 0, 2); words(B, 5, 3);
    A.store.updateSettings({ theme: 'dark' }); B.store.updateSettings({ name: 'Мира' });
    A.store.updateTheory({ grammar: { be: { read: true } }, days: { '2027-01-02': { grammar: [5, 1000] } } });
    B.store.updateTheory({ grammar: { have: { read: true } }, days: { '2027-01-02': { grammar: [3, 500] } } });
    A.store.updateFocus({ notes: [{ text: 'a', created: '1' }] }); B.store.updateFocus({ notes: [{ text: 'b', created: '2' }], quickNote: 'q' });
    A.store.recordDaily({ newDone: 2, minutes: 1.5 }); B.store.recordDaily({ newDone: 3, lessonDone: true, goalMet: true });
    await Promise.all([A.close(), B.close()]);
    const C = await tab(), s = C.store;
    expect([...s.progress.value.keys()]).toHaveLength(5);
    expect(s.reviews.value).toHaveLength(5);
    expect(s.settings.value).toMatchObject({ theme: 'dark', name: 'Мира' });
    expect(s.theory.value).toMatchObject({ grammar: { be: { read: true }, have: { read: true } }, days: { '2027-01-02': { grammar: [8, 1500] } } });
    expect(s.focus.value.notes.map((x) => x.text).sort()).toEqual(['a', 'b']);
    expect(s.focus.value.quickNote).toBe('q');
    expect(s.daily.value).toMatchObject({ newDone: 5, minutes: 1.5, lessonDone: true, goalMet: true, streak: 1 });
    net.up = true;
    await C.go(); await s.flush();
    expect(net.server.kv.get('settings').value).toMatchObject({ theme: 'dark', name: 'Мира' });
    expect(net.server.kv.get('daily').value.newDone).toBe(5);
    expect(net.server.reviews.size).toBe(5);
    expect(await whole()).toEqual([]);
    expect((await queued()).pending).toEqual([]);
  });

  it('a change made while its older version is being sent stays queued, in the same tab and in another', async () => {
    for (const other of [false, true]) {
      const [A, B] = await pair(), writer = other ? B : A;
      A.store.updateItem('words', 'A1:x', { by: 1 }); A.store.updateTheory({ grammar: { be: { n: 1 } } });
      await A.store.flush();
      net.pause = async (when) => { if (when === 'answered') { net.pause = null; net.up = false; writer.store.updateItem('words', 'A1:x', { by: 2 }); writer.store.updateTheory((t) => ({ grammar: { ...t.grammar, have: { n: 2 } } })); await writer.store.flush(); } };
      await A.go(); await A.store.flush();
      expect((await queued()).pending).toEqual(['p:words:A1:x', 'theory']);
      net.up = true;
      await A.close(); await B.close();
      const C = await tab();
      await C.go(); await C.store.flush();
      expect(net.server.kv.get('p:words:A1:x').value.by).toBe(2);
      expect(net.server.kv.get('theory').value.grammar).toMatchObject({ be: { n: 1 }, have: { n: 2 } });
      expect((await queued()).pending).toEqual([]);
      await C.close();
      net.server = fakeServer(); disk = kinds[kind](); await disk().set('auth', ACCOUNT);
    }
  });

  it('deletions wait in the queue too, and a later change in another tab wins over them', async () => {
    const [A, B] = await pair();
    words(A, 0, 2); await A.go(); await B.go(); await B.store.flush();
    net.up = false;
    A.store.removeItem('words', 'A1:w0'); A.store.removeItem('words', 'A1:w1'); await A.store.flush();
    await new Promise((r) => setTimeout(r, 3));
    B.store.updateItem('words', 'A1:w1', { by: 'B' });
    await A.close(); await B.close();
    net.up = true;
    const C = await tab();
    expect([...C.store.progress.value.keys()]).toEqual(['words:A1:w1']);
    await C.go(); await C.store.flush();
    expect(net.server.kv.get('p:words:A1:w0').deleted).toBe(true);
    expect(net.server.kv.get('p:words:A1:w1').value.by).toBe('B');
    expect(await queued()).toEqual({ pending: [], reviews: [] });
  });

  it('a value stored late does not undo a deletion the server knows already', async () => {
    const [A, B] = await pair();
    words(A, 0, 1); await A.go(); await B.go(); await B.store.flush();
    A.store.updateItem('words', 'A1:w0', { by: 'late' }); // in the memory of A only
    const before = A.store.getItem('words', 'A1:w0').updatedAt;
    await new Promise((r) => setTimeout(r, 3));
    B.store.removeItem('words', 'A1:w0');
    await B.go(); await B.store.flush();
    expect(net.server.kv.get('p:words:A1:w0')).toMatchObject({ deleted: true });
    expect(net.server.kv.get('p:words:A1:w0').updatedAt).toBeGreaterThan(before);
    await A.close(); await B.close();
    const C = await tab();
    await C.go();
    expect(C.store.getItem('words', 'A1:w0')).toBeNull();
  });

  it('a lost answer of the server loses nothing', async () => {
    const [A] = await pair();
    words(A, 0, 3);
    net.loseAnswer = true;
    expect(await A.go()).toBe(false);
    expect((await queued()).pending).toHaveLength(3);
    expect(await A.go()).toBe(true); await A.store.flush();
    expect(await queued()).toEqual({ pending: [], reviews: [] });
  });

  it('a cleared review log does not come back from another tab, and its later reviews stay', async () => {
    const [A, B] = await pair();
    words(A, 0, 3); await A.go(); await B.go(); await B.store.flush();
    A.store.clearReviews(); await A.store.flush();
    B.store.addReview({ k: 'words:A1:new', r: 3, t: 9000 }); await B.store.flush();
    expect((await stored('reviews')).map((r) => r.k)).toEqual(['words:A1:new']);
    await B.go();
    expect(B.store.reviews.value.map((r) => r.k)).toEqual(['words:A1:new']);
  });

  it('keeps the profiles apart: a tab of another account neither takes nor sends the queue', async () => {
    const [A, B] = await pair();
    net.up = false;
    words(A, 0, 2); await A.store.flush();
    await B.store.switchProfile({ token: 'u', user: { id: 8 } });
    const mine = net.server;
    net.server = fakeServer(); net.up = true;
    words(B, 20, 1);
    await B.go(); await B.store.flush();
    expect([...net.server.kv.keys()].filter((k) => k.startsWith('p:'))).toEqual(['p:words:A1:w20']);
    expect(net.server.reviews.size).toBe(1);
    expect((await queued()).pending).toHaveLength(2);
    net.server = mine;
    await A.go(); await A.store.flush();
    expect([...mine.kv.keys()].filter((k) => k.startsWith('p:')).sort()).toEqual(['p:words:A1:w0', 'p:words:A1:w1']);
    expect(await queued()).toEqual({ pending: [], reviews: [] });
  });

  it('a write that fails leaves neither a value without its entry nor the other way round', async () => {
    const real = disk(), t = await tab({ storage: { ...real, transact: (keys, fn) => (t.broken ? Promise.reject(new Error('quota')) : real.transact(keys, fn)) } });
    t.broken = true;
    words(t, 0, 2); await t.store.flush();
    expect((await real.keys()).filter((k) => k.startsWith('p:'))).toEqual([]);
    t.broken = false;
    await t.store.flush();
    expect((await queued()).pending).toHaveLength(2);
    expect(await whole()).toEqual([]);
  });
});

describe('storage that can be read but not written', () => {
  const full = async () => {
    disk = kinds.memory(); await disk().set('auth', ACCOUNT);
    const real = disk(), t = await tab({ storage: { ...real, transact: (keys, fn) => (t.broken ? Promise.reject(new Error('quota')) : real.transact(keys, fn)) } });
    return t;
  };
  it('an accepted entry is sent once, and leaves the stored queue when writing works again', async () => {
    const t = await full();
    await t.go(); await t.store.flush(); net.server.posts = 0;
    words(t, 0, 2); t.store.updateTheory({ grammar: { be: 1 } }); t.store.recordDaily({ newDone: 2 }); await t.store.flush();
    t.store.removeItem('words', 'A1:w1'); await t.store.flush();
    t.broken = true;
    for (let i = 0; i < 3; i++) expect(await t.go()).toBe(true);
    expect(net.server.posts).toBe(1);
    expect(net.server.reviews.size).toBe(2);
    t.store.updateItem('words', 'A1:w0', { by: 'later' }); // a new change is still sent
    await t.go(); await t.go();
    expect(net.server.posts).toBe(2);
    expect(net.server.kv.get('p:words:A1:w0').value.by).toBe('later');
    t.broken = false;
    await t.go(); await t.store.flush();
    expect(net.server.posts).toBe(2);
    expect(await queued()).toEqual({ pending: [], reviews: [] });
    expect((await stored('p:words:A1:w0')).by).toBe('later');
    expect(await whole()).toEqual([]);
  });
  it('the first sync of an account with older objects on the server ends too', async () => {
    const t = await full();
    net.server.post({ since: 0, items: [{ key: 'settings', value: { theme: 'light' }, updatedAt: 5 }, { key: 'theory', value: { grammar: { have: 1 } }, updatedAt: 5 }], reviews: [] });
    t.store.updateSettings({ theme: 'dark' }); t.store.updateTheory({ grammar: { be: 1 } }); await t.store.flush();
    t.broken = true; net.server.posts = 0;
    await t.go(); await t.go();
    expect(net.server.posts).toBeLessThanOrEqual(2);
    expect(t.store.settings.value.theme).toBe('light');
  });
});

describe('a change while the account is being switched', () => {
  const GUEST = null, EIGHT = { token: 'u', user: { id: 8 } };
  it.each(['settings', 'daily'])('stays in its own profile (%s)', async (what) => {
    disk = kinds.IndexedDB();
    const real = disk(), t = await tab({ storage: real }), s = t.store;
    words(t, 0, 200); s.updateSettings({ theme: 'dark', name: 'G' }); s.recordDaily({ newDone: 7 }); await s.flush();
    await s.switchProfile(EIGHT);
    s.updateSettings({ theme: 'light', name: 'EIGHT' }); s.recordDaily({ newDone: 1 }); await s.flush();
    await s.switchProfile(GUEST); await s.flush();
    const entries = real.entries; let once = true;
    real.entries = async () => {
      const all = entries();
      if (once) {
        once = false;
        await new Promise((r) => setImmediate(r));
        if (what === 'settings') s.updateSettings({ course: 'en' }); else { s.recordDaily({ newDone: 1 }); void s.flush(); }
      }
      return all;
    };
    await s.switchProfile(EIGHT);
    s.updateSettings({ theme: 'dark' }); s.recordDaily({ newDone: 1 }); await s.flush();
    await new Promise((r) => setTimeout(r, 30));
    await t.close({ crash: true });
    const c = (await tab()).store;
    expect(c.settings.value).toMatchObject({ theme: 'dark', name: 'EIGHT' });
    expect(c.daily.value.newDone).toBe(2);
    await c.switchProfile(GUEST);
    expect(c.settings.value).toMatchObject({ theme: 'dark', name: 'G', ...(what === 'settings' ? { course: 'en' } : {}) });
    expect(c.daily.value.newDone).toBe(what === 'daily' ? 8 : 7);
  });
  it('reading the same profile again keeps a change stored meanwhile', async () => {
    disk = kinds.IndexedDB();
    const real = disk(), t = await tab({ storage: real }), s = t.store;
    s.recordDaily({ newDone: 2 }); await s.flush();
    const entries = real.entries; let once = true;
    real.entries = async () => { const all = await entries(); if (once) { once = false; s.recordDaily({ newDone: 1 }); await s.flush(); } return all; };
    await s.load();
    expect(s.daily.value.newDone).toBe(3);
    s.recordDaily({ newDone: 1 }); await s.flush();
    expect((await stored('daily')).newDone).toBe(4);
  });
});

it('two tabs that move the progress of the guest into a new account at once do not add it up', async () => {
  for (const gap of [0, 2, 6, 12]) {
    disk = kinds.IndexedDB(); net.server = fakeServer(); net.pause = null;
    const A = await tab(), s = A.store, day = s.daily.value.date;
    words(A, 0, 1); s.updateSettings({ onboardingDone: true }); s.recordDaily({ newDone: 5, minutes: 10 });
    s.updateTheory({ days: { [day]: { grammar: [5, 1000] } } }); s.updateFocus({ notes: [{ text: 'a', created: '1' }], days: { [day]: 25 } });
    await s.flush();
    await s.switchProfile(ACCOUNT);
    const B = await tab();
    let open = null, count = 0; // both first answers arrive together
    net.pause = async (when) => { if (when !== 'answered') return; count += 1; if (count === 1) await new Promise((r) => { open = r; }); else if (count === 2) open(); };
    const first = A.go(); for (let i = 0; i < gap; i++) await new Promise((r) => setImmediate(r));
    await Promise.all([first, B.go()]);
    for (const t of [A, B, A, B]) { await t.go(); await t.store.flush(); }
    const at = `gap ${gap}`, kv = net.server.kv;
    expect(kv.get('daily').value, at).toMatchObject({ newDone: 5, minutes: 10 });
    expect(kv.get('theory').value.days, at).toEqual({ [day]: { grammar: [5, 1000] } });
    expect(kv.get('focus').value, at).toMatchObject({ notes: [{ text: 'a' }], days: { [day]: 25 } });
    expect(kv.has('p:words:A1:w0'), at).toBe(true);
    expect(net.server.reviews.size, at).toBe(1);
    for (const t of [A, B]) { expect(t.store.daily.value.newDone, at).toBe(5); await t.close(); }
  }
});

it('a setting set back after a change of another device stays, although a second tab stores that change later', async () => {
  disk = kinds.memory(); await disk().set('auth', ACCOUNT);
  const A = await tab(), B = await tab();
  A.store.updateSettings({ theme: 'light' }); A.store.updateFocus({ quickNote: 'one' });
  for (const t of [A, B]) { await t.go(); await t.store.flush(); }
  const other = (key, value) => ({ key, value: { ...net.server.kv.get(key).value, ...value }, updatedAt: net.server.kv.get(key).updatedAt + 5 });
  net.server.post({ since: 0, items: [other('settings', { theme: 'dark' }), other('focus', { quickNote: 'two' })], reviews: [] });
  await B.go(); // the change is in the memory of B only
  await A.go(); await A.store.flush();
  expect(A.store.settings.value.theme).toBe('dark');
  A.store.updateSettings({ theme: 'light' }); A.store.updateFocus({ quickNote: 'one' }); await A.store.flush();
  await B.store.flush();
  for (const t of [B, A, B]) { await t.go(); await t.store.flush(); }
  for (const t of [A, B]) { expect(t.store.settings.value.theme).toBe('light'); expect(t.store.focus.value.quickNote).toBe('one'); }
  expect(net.server.kv.get('settings').value.theme).toBe('light');
});

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
describe('a sync that starts while the account is being switched', () => {
  const EIGHT = { token: 'u', user: { id: 8 } };
  it.each([['online', null], ['online', EIGHT], ['button', null], ['button', EIGHT]])('brings nothing of the old account into the new profile (%s, %o)', async (how, next) => {
    disk = kinds.memory(); await disk().set('auth', ACCOUNT);
    const real = disk(); let slow = 0;
    const t = await tab({ storage: { ...real, entries: async () => { if (slow) await wait(slow); return real.entries(); } } }); // a large profile
    await t.sync.startSync(); await t.store.flush();
    // Another device of the old account learns a word.
    net.server.post({ since: 0, items: [{ key: 'p:words:A1:other', value: { status: 'learning' }, updatedAt: Date.now() }], reviews: [{ k: 'words:A1:other', r: 3, t: 77 }] });
    slow = 40; let asked = 0;
    net.pause = async (when) => { asked += 1; if (when === 'answered') await wait(200); };
    if (how === 'online') { net.health = () => wait(10); window.dispatchEvent(new Event('online')); net.health = null; }
    t.sync.stopSync();
    const done = t.store.switchProfile(next);
    if (how === 'button') void t.sync.syncNow({ manual: true });
    await done;
    if (how === 'button') expect(asked).toBeGreaterThan(0); // the old account was asked before the switch ended
    net.server = fakeServer(); net.pause = null;
    if (next) expect(await t.sync.startSync()).toBe(true);
    await wait(250); await t.store.flush();
    expect(t.store.progress.value.size).toBe(0);
    expect(t.store.reviews.value).toEqual([]);
    expect(t.store.syncMeta.value).toMatchObject({ cursor: 0, syncedUser: next ? 8 : null });
    expect(t.sync.syncStatus.value.state).toBe(next ? 'idle' : 'disabled');
    expect([...net.server.kv.keys()]).toEqual([]);
  });
});

describe('the progress of the guest in a new account', () => {
  /** A guest with progress has signed in; `hook` is called once when the write of the move begins. */
  const signedIn = async (hook, when = (v) => !v.broken) => {
    disk = kinds.IndexedDB();
    const real = disk(), state = { broken: false };
    const t = await tab({ storage: { ...real, transact: (keys, fn) => { const p = when(state) ? real.transact(keys, fn) : Promise.reject(new Error('quota')); if (state.armed) { state.armed = false; hook?.(t, state); } return p; }, delMany: (keys) => (state.broken ? Promise.reject(new Error('quota')) : real.delMany(keys)) } });
    words(t, 0, 1); t.store.updateSettings({ onboardingDone: true, name: 'FIRST' }); t.store.recordDaily({ newDone: 5 }); await t.store.flush();
    await t.store.switchProfile(ACCOUNT);
    return { t, state, real };
  };
  const guestWords = async (real) => [...await real.keys()].filter((k) => /^p:|^reviews$|^daily$/.test(k));
  const secondAccount = async (t) => {
    t.sync.stopSync(); await t.store.switchProfile(null);
    expect(t.store.progress.value.size).toBe(0);
    net.server = fakeServer();
    await t.store.switchProfile({ token: 'u', user: { id: 8 } }); await t.go(); await t.store.flush();
    expect(t.store.progress.value.size).toBe(0);
    expect(t.store.settings.value.name).toBe('');
    expect([...net.server.kv.keys()]).toEqual([]);
  };
  const moving = (t, state, then) => { const off = t.store.onChange((c) => { if (c.key === 'daily' && t.store.progress.value.size) { off(); then ? then() : (state.armed = true); } }); };
  it('does not stay with the guest when something changes during the move', async () => {
    const { t, state, real } = await signedIn((x) => x.store.updateSettings({ theme: 'dark' }));
    moving(t, state);
    await t.go(); await t.store.flush();
    expect(t.store.settings.value.theme).toBe('dark');
    expect(await real.get('profile:7:p:words:A1:w0')).toMatchObject({ by: 0 });
    expect(await guestWords(real)).toEqual([]);
    await secondAccount(t);
  });
  it('stays with the guest until the account has it stored, and no longer', async () => {
    const { t, state, real } = await signedIn();
    moving(t, state, () => { state.broken = true; });
    await t.go();
    expect(await real.get('profile:7:p:words:A1:w0')).toBeUndefined();
    expect(await guestWords(real)).toHaveLength(3);
    state.broken = false;
    t.store.updateFocus({ quickNote: 'x' }); await t.store.flush();
    expect(await real.get('profile:7:p:words:A1:w0')).toMatchObject({ by: 0 });
    expect(await guestWords(real)).toEqual([]);
    await secondAccount(t);
  });
  it('keeps what another tab has stored for the guest since it was read', async () => {
    const { t, state, real } = await signedIn();
    const late = { status: 'known', by: 'late', updatedAt: Date.now() + 5 };
    moving(t, state, () => { void real.set('p:words:A1:w0', late); });
    await t.go(); await t.store.flush();
    expect(await guestWords(real)).toEqual(['p:words:A1:w0']);
    expect(await real.get('p:words:A1:w0')).toEqual(late);
  });

  // The first tab has finished the move and the learner changes a setting; the second one has read the guest's records before.
  it.each(['light', 'system'])('a setting changed in one tab (%s) stays when another ends its move later', async (theme) => {
    disk = kinds.IndexedDB();
    const A = await tab();
    words(A, 0, 1); A.store.updateSettings({ onboardingDone: true, theme: 'dark' }); A.store.recordDaily({ newDone: 5 }); await A.store.flush();
    await A.store.switchProfile(ACCOUNT);
    const real = disk(); let hold = null;
    const B = await tab({ storage: { ...real, entries: async () => { const all = await real.entries(); await hold?.(); return all; } } });
    let read, go; const wasRead = new Promise((r) => { read = r; }), mayGo = new Promise((r) => { go = r; });
    net.pause = async (when) => { if (when === 'answered') hold = async () => { hold = null; read(); await mayGo; }; };
    const second = B.go(); await wasRead; net.pause = null;
    await A.go(); A.store.updateSettings({ theme }); A.store.recordDaily({ newDone: 1 }); await A.store.flush();
    await wait(3); go(); await second;
    for (const t of [A, B, A, B]) { await t.go(); await t.store.flush(); }
    for (const t of [A, B]) { expect(t.store.settings.value).toMatchObject({ theme, onboardingDone: true }); expect(t.store.daily.value.newDone).toBe(6); }
    expect(net.server.kv.get('settings').value.theme).toBe(theme);
  });
  it('a setting changed in the account before the other tab ends its move stays', async () => {
    for (const late of [false, true]) { // stored before the move, or after it
      disk = kinds.IndexedDB(); net.server = fakeServer();
      const A = await tab();
      words(A, 0, 1); A.store.updateSettings({ onboardingDone: true, theme: 'dark' }); await A.store.flush();
      await A.store.switchProfile(ACCOUNT);
      const B = await tab();
      await wait(3); A.store.updateSettings({ theme: 'light' });
      if (!late) { const pull = net.server.get; net.server.get = (n) => { net.server.get = pull; return pull(n); }; net.pause = async (when) => { if (when === 'answered') { net.pause = null; setImmediate(() => void A.store.flush()); } }; }
      await wait(3); await B.go(); await A.store.flush();
      for (const t of [A, B, A, B]) { await t.go(); await t.store.flush(); }
      for (const t of [A, B]) { expect(t.store.settings.value, `late ${late}`).toMatchObject({ theme: 'light', onboardingDone: true }); await t.close(); }
      expect(net.server.kv.get('settings').value.theme).toBe('light');
    }
  });
});

describe('the progress of the guest: a new account, and no second one', () => {
  const EIGHT = { token: 'u', user: { id: 8 } };
  /** A guest with two words, a note and a goal; `state.broken`: nothing can be written, `state.unread`: reads that will fail. */
  const guestTab = async () => {
    disk = kinds.memory();
    const real = disk(), state = { broken: false, unread: 0 };
    const storage = { ...real, transact: (keys, fn) => ((state.broken === 'all' || (state.broken && keys.length > 1)) ? Promise.reject(new Error('quota')) : real.transact(keys, fn)), entries: async () => (state.unread-- > 0 ? null : real.entries()) };
    const t = await tab({ storage });
    words(t, 0, 2);
    t.store.updateItem('words', 'A1:w0', { status: 'known', card: { s: 50 }, notes: { association: 'mine', memory: '', personalExample: '', source: '' } });
    t.store.updateSettings({ onboardingDone: true, name: 'FIRST', level: 'B1' }); t.store.recordDaily({ newDone: 2, goalMet: true }); t.store.updateFocus({ notes: [{ text: 'g', created: '1' }] });
    t.store.updateTheory({ grammar: { be: { read: true } } });
    await t.store.flush();
    return { t, state, real, storage };
  };
  const signOut = async (t) => { t.sync.stopSync(); await t.store.switchProfile(null); };
  const left = (t) => [...t.store.progress.value.keys()].sort();
  const secondGetsNothing = async (t) => {
    net.server = fakeServer(); await t.store.switchProfile(EIGHT); await t.go(); await t.store.flush();
    expect(left(t)).toEqual([]); expect(t.store.reviews.value).toEqual([]); expect(t.store.settings.value.name).toBe('');
    expect([...net.server.kv.keys()]).toEqual([]);
  };

  it('what was learnt in the new account before the server first answered is joined with it', async () => {
    const { t } = await guestTab(), s = t.store;
    net.up = false; await wait(3);
    await s.switchProfile(ACCOUNT); await t.go();
    s.updateItem('words', 'A1:new', { status: 'learning' }); s.updateItem('words', 'A1:w0', { status: 'learning', fav: true }); s.addReview({ k: 'words:A1:new', r: 3, t: 9000 });
    s.updateSettings({ theme: 'dark' }); s.recordDaily({ newDone: 1 }); s.updateFocus({ notes: [{ text: 'a', created: '2' }] }); s.updateTheory({ grammar: { have: { read: true } } });
    await s.flush();
    net.up = true; await t.go(); await s.flush();
    expect(left(t)).toEqual(['words:A1:new', 'words:A1:w0', 'words:A1:w1']);
    expect(s.getItem('words', 'A1:w0')).toMatchObject({ status: 'learning', fav: true, card: { s: 50 }, notes: { association: 'mine' } });
    expect(s.reviews.value.map((r) => r.t)).toEqual([1000, 1001, 9000]);
    expect(s.settings.value).toMatchObject({ onboardingDone: true, name: 'FIRST', level: 'B1', theme: 'dark' });
    expect(s.daily.value).toMatchObject({ newDone: 3, goalMet: true, streak: 1 });
    expect(s.focus.value.notes.map((x) => x.text).sort()).toEqual(['a', 'g']);
    expect(s.theory.value.grammar).toEqual({ be: { read: true }, have: { read: true } });
    expect(net.server.kv.has('p:words:A1:w1')).toBe(true); expect(net.server.reviews.size).toBe(3);
    expect(s.syncMeta.value).toMatchObject({ pending: [], reviewQueue: [] });
    await signOut(t);
    expect(left(t)).toEqual([]);
    words(t, 5, 1); // a later guest stays apart from the account, which is not new any more
    await s.switchProfile(ACCOUNT); await t.go(); await s.flush();
    expect(left(t)).toHaveLength(3);
  });
  it('an account with progress on the server takes nothing, whatever is in the memory and on whichever page it came', async () => {
    for (const paged of [false, true]) {
      const { t } = await guestTab();
      net.server = fakeServer();
      net.server.post({ since: 0, items: [{ key: 'p:words:A1:old', value: { status: 'known' }, updatedAt: 5 }], reviews: [] });
      const { get } = net.server;
      if (paged) net.server.get = (since) => (since ? get(since) : { ...get(0), more: true });
      net.up = false; await t.store.switchProfile(ACCOUNT); await t.go();
      t.store.updateItem('words', 'A1:new', { status: 'learning' });
      net.up = true; await t.go(); await t.store.flush(); await t.go();
      expect(left(t)).toEqual(['words:A1:new', 'words:A1:old']);
      await signOut(t);
      expect(left(t)).toEqual(['words:A1:w0', 'words:A1:w1']);
      await t.close();
    }
  });
  it('waits for the next sync when the storage cannot be read', async () => {
    const { t, state } = await guestTab();
    await t.store.switchProfile(ACCOUNT);
    net.pause = async (when) => { if (when === 'answered') { net.pause = null; await t.store.flush(); state.unread = 2; } };
    await t.go(); state.unread = 0;
    expect(left(t)).toEqual([]);
    t.store.updateItem('words', 'A1:new', { status: 'learning' });
    await t.go(); await t.store.flush();
    expect(left(t)).toEqual(['words:A1:new', 'words:A1:w0', 'words:A1:w1']);
    await signOut(t);
    await secondGetsNothing(t);
  });

  /** Only the ownership reservation fits. The server has the data but the account write failed. */
  const sentOnly = async (guest) => {
    await guest.t.store.switchProfile(ACCOUNT);
    guest.state.broken = true;
    await guest.t.go(); await guest.t.store.flush();
    expect(net.server.kv.has('p:words:A1:w1')).toBe(true);
  };
  it('a crash before the account write cannot give a second account a copy', async () => {
    const guest = await guestTab();
    words(guest.t, 2, 501);
    await guest.t.store.flush();
    await sentOnly(guest);
    await guest.t.close({ crash: true });
    guest.state.broken = false;
    await guest.real.del('auth');
    const t = await tab({ storage: guest.storage });
    await secondGetsNothing(t);
  });
  it('resumes an interrupted first page only for the reserved owner', async () => {
    const guest = await guestTab(), { t, storage, state } = guest;
    words(t, 2, 501);
    await t.store.flush();
    net.pause = async when => {
      if (when === 'answered' && net.server.posts === 1) net.up = false;
    };
    await sentOnly(guest);
    expect(net.server.posts).toBe(1);
    expect(net.server.kv.size).toBe(500);
    await t.close({ crash: true });
    net.up = true; net.pause = null; state.broken = false;
    const back = await tab({ storage });
    await back.go(); await back.store.flush();
    expect(left(back)).toHaveLength(503);
    expect([...net.server.kv.keys()].filter(k => k.startsWith('p:'))).toHaveLength(503);
    await signOut(back);
    await secondGetsNothing(back);
  });
  it('does not send unclaimed guest data on complete storage failure', async () => {
    const { t, state } = await guestTab();
    await t.store.switchProfile(ACCOUNT);
    state.broken = 'all';
    await t.go();
    expect(left(t)).toEqual([]);
    expect(net.server.kv.size).toBe(0);
    state.broken = false;
    await t.go();
    expect(left(t)).toHaveLength(2);
  });
  it('an answer from another tab does not erase the pending guest note', async () => {
    const { t } = await guestTab(), s = t.store;
    await s.switchProfile(ACCOUNT);
    s.updateSyncMeta({ newAccount: true });
    await s.adoptGuest();
    const key = 'p:words:A1:w0', updatedAt = s.getItem('words', 'A1:w0').updatedAt + 5;
    s.applyRemote({ key, value: { status: 'learning' }, updatedAt });
    await s.flush();
    expect(s.getItem('words', 'A1:w0')).toMatchObject({ status: 'learning', notes: { association: 'mine' } });
    const sent = s.pendingEntries().find(x => x.key === key);
    expect(sent?.updatedAt).toBeGreaterThan(updatedAt);
    s.clearPending([sent]);
    await s.flush();
    // A deliberate later removal with no pending edits must stay removed.
    s.applyRemote({ key, value: { status: 'known' }, updatedAt: sent.updatedAt + 1 });
    await s.flush();
    expect(s.getItem('words', 'A1:w0').notes?.association).toBeFalsy();
    expect(s.pendingEntries().some(x => x.key === key)).toBe(false);
  });
  it('a copy left by a write that failed goes when the account is opened again', async () => {
    const guest = await guestTab(), { state, real, storage } = guest;
    await sentOnly(guest);
    await guest.t.close({ crash: true }); state.broken = false;
    expect(await real.get('p:words:A1:w0')).toBeTruthy();
    // The word was answered on another device, which has had it from the server: with its note and everything else.
    const note = net.server.kv.get('p:words:A1:w0');
    net.server.post({ since: 0, items: [{ key: 'p:words:A1:w0', value: { ...note.value, status: 'learning', card: { s: 1 }, skill: { see: [1, '2027-01-02'] } }, updatedAt: note.updatedAt + 5 }], reviews: [] });
    const t = await tab({ storage });
    await t.go(); await t.store.flush();
    expect(left(t)).toEqual(['words:A1:w0', 'words:A1:w1']);
    expect(t.store.getItem('words', 'A1:w0')).toMatchObject({ status: 'learning', notes: { association: 'mine' } });
    expect((await real.keys()).filter((k) => !/^profile|^auth$/.test(k))).toEqual([]);
    await signOut(t);
    expect(left(t)).toEqual([]);
    await secondGetsNothing(t);
  });
  it('a copy left by a write that failed does not go to another account after signing out', async () => {
    const guest = await guestTab();
    await sentOnly(guest);
    await signOut(guest.t); guest.state.broken = false;
    await secondGetsNothing(guest.t);
    await signOut(guest.t);
    expect(left(guest.t)).toEqual([]);
  });
  it.each([
    ['a word', (s) => s.updateItem('words', 'A1:more', { status: 'learning' })], ['a later answer', (s) => s.updateItem('words', 'A1:w0', { status: 'known' })],
    ['a review', (s) => s.addReview({ k: 'words:A1:w0', r: 3, t: 5000 })], ['a note', (s) => s.updateFocus({ quickNote: 'x' })], ['a lesson', (s) => s.updateTheory({ grammar: { have: { read: true } } })],
  ])('what is left of the guest stays whole when the account lacks %s of it', async (name, more) => {
    const guest = await guestTab(), { state, storage, real } = guest;
    await sentOnly(guest);
    await guest.t.close({ crash: true }); state.broken = false;
    await real.del('auth'); await wait(3);
    let t = await tab({ storage }); more(t.store); await t.store.flush(); await t.close();
    const before = (await real.entries()).filter(([k]) => /^(p:|reviews|focus|theory)/.test(k));
    await real.set('auth', ACCOUNT); t = await tab({ storage });
    await t.go(); await t.store.flush(); await t.go();
    expect(left(t)).toEqual(['words:A1:w0', 'words:A1:w1']);
    expect((await real.entries()).filter(([k]) => /^(p:|reviews|focus|theory)/.test(k))).toEqual(before);
  });

  const noted = (association) => (p) => ({ notes: { ...p.notes, association } });
  // What the guest adds to such a copy, and what happens to the same word in the account after it.
  it.each([
    ['a note', 'words', 'A1:w0', noted('GUEST'), (s) => s.updateItem('words', 'A1:w0', { status: 'known' })],
    ['a note, and the account has another one', 'words', 'A1:w0', noted('GUEST'), (s) => s.updateItem('words', 'A1:w0', noted('ACCOUNT'))],
    ['a list', 'words', 'A1:w0', { lists: { collocations: ['GUEST'], synonyms: [], antonyms: [], family: [] } }, (s) => s.updateItem('words', 'A1:w0', { status: 'known' })],
    ['a tag', 'words', 'A1:w0', { tags: ['GUEST'] }, (s) => s.updateItem('words', 'A1:w0', { tags: ['account'] })],
    ['a favourite', 'words', 'A1:w0', { fav: true, registers: ['GUEST'] }, (s) => s.updateItem('words', 'A1:w0', { status: 'known' })],
    ['a new meaning of an own word', 'custom', 'x', { ru: 'GUEST' }, (s) => s.updateItem('custom', 'x', { fav: true })],
    ['a new meaning of an own word, deleted in the account', 'custom', 'x', { ru: 'GUEST' }, (s) => s.removeItem('custom', 'x')],
  ])('%s is no copy: the guest keeps it although the account has a later version', async (name, c, id, edit, later) => {
    const guest = await guestTab(), { state, storage, real } = guest;
    guest.t.store.updateItem('custom', 'x', { en: 'x', ru: 'old' }); await guest.t.store.flush();
    await sentOnly(guest);
    await guest.t.close({ crash: true }); state.broken = false;
    await real.del('auth'); await wait(3);
    let t = await tab({ storage }); t.store.updateItem(c, id, edit); await t.store.flush(); await t.close(); await wait(3);
    const shared = disk; disk = kinds.memory();
    const phone = await tab(); await phone.store.switchProfile(ACCOUNT); await phone.go(); later(phone.store); await phone.go(); await phone.close();
    disk = shared;
    t = await tab({ storage }); await t.store.switchProfile(ACCOUNT); await t.go(); await t.store.flush(); await t.go();
    expect(JSON.stringify(t.store.getItem(c, id) ?? null)).not.toContain('GUEST');
    await signOut(t);
    expect(JSON.stringify(t.store.getItem(c, id))).toContain('GUEST');
    expect(t.store.progress.value.size).toBe(3);
  });
  it.each(['opened again', 'signed out at once'])('settings, a goal and an open lesson of the guest stay when only the words are a copy (%s)', async (how) => {
    const guest = await guestTab(), { state, storage, real } = guest;
    await sentOnly(guest);
    let t = guest.t;
    if (how === 'opened again') { await t.close({ crash: true }); await real.del('auth'); } else await signOut(t);
    state.broken = false; await wait(3);
    if (how === 'opened again') t = await tab({ storage });
    t.store.updateSettings({ level: 'C1' }); t.store.recordDaily({ newDone: 3 }); t.store.saveLesson({ step: 5 }); await t.store.flush();
    if (how !== 'opened again') net.server = fakeServer();
    await t.store.switchProfile(how === 'opened again' ? ACCOUNT : EIGHT); await t.go(); await t.store.flush();
    expect(left(t)).toEqual(how === 'opened again' ? ['words:A1:w0', 'words:A1:w1'] : []);
    await signOut(t);
    expect(left(t)).toEqual([]); // these are
    expect(t.store.settings.value.level).toBe('C1');
    expect(t.store.daily.value).toMatchObject({ newDone: 5, streak: 1 });
    expect(t.store.lessonDraft.value).toEqual({ step: 5 });
  });

  it.each(['before the move, not stored yet', 'between the read and the write of the move', 'after the move'])('an answer in a second tab leaves the note of the guest in the account (%s)', async (when) => {
    const { t, real } = await guestTab();
    await t.store.switchProfile(ACCOUNT); await wait(3);
    const b = await tab({ storage: real }), answer = () => b.store.updateItem('words', 'A1:w0', { status: 'learning' });
    if (/^before/.test(when)) answer();
    if (/^between/.test(when)) { const s = t.store.__storage(), { transact } = s; let armed = true; s.transact = async (keys, fn) => { if (armed && keys.includes('p:words:A1:w0')) { armed = false; answer(); await b.store.flush(); } return transact(keys, fn); }; }
    await t.go(); await t.store.flush(); await wait(3);
    if (/^after/.test(when)) answer();
    for (const x of [b, t, b, t]) { await x.store.flush(); await x.go(); }
    for (const x of [t, b]) expect(x.store.getItem('words', 'A1:w0')).toMatchObject({ status: 'learning', notes: { association: 'mine' } });
    expect(net.server.kv.get('p:words:A1:w0').value.notes.association).toBe('mine');
    expect(await whole()).toEqual([]);
  });
  it('a word deleted in the account before the move was stored does not stay with the guest', async () => {
    const { t, state } = await guestTab();
    await t.store.switchProfile(ACCOUNT); state.broken = true;
    await t.go(); await t.store.flush(); await wait(3);
    t.store.removeItem('words', 'A1:w0'); await t.store.flush(); state.broken = false;
    await t.store.flush(); await t.go(); await t.store.flush();
    expect(left(t)).toEqual(['words:A1:w1']);
    await signOut(t); expect(left(t)).toEqual([]);
    await secondGetsNothing(t);
  });
  it('notes, lists and tags of both stay when the same word was filled in twice', async () => {
    const { t } = await guestTab(), s = t.store;
    s.updateItem('words', 'A1:w0', { firstSeen: '2026-01-01', tags: ['g', 'both'], registers: ['formal'], lists: { collocations: ['gc'], synonyms: ['gs'], antonyms: [], family: [] } });
    s.updateGerman('gut', { status: 'review', tries: 3, notes: { memory: 'G' } }); await s.flush();
    net.up = false; await wait(3); await s.switchProfile(ACCOUNT); await t.go();
    s.updateItem('words', 'A1:w0', { status: 'learning', firstSeen: '2027-01-02', tags: ['both', 'a'], lists: { collocations: ['ac'], synonyms: [], antonyms: [], family: [] }, notes: { association: 'later', memory: 'm', personalExample: '', source: '' } });
    s.updateGerman('gut', { status: 'learning', tries: 1, notes: { memory: 'A' } }); await s.flush();
    net.up = true; await t.go(); await s.flush(); await t.go();
    expect(s.getItem('words', 'A1:w0')).toMatchObject({
      status: 'learning', card: { s: 50 }, firstSeen: '2026-01-01', tags: ['g', 'both', 'a'], registers: ['formal'],
      lists: { collocations: ['gc', 'ac'], synonyms: ['gs'] }, notes: { association: 'mine\nlater', memory: 'm' },
    });
    expect(s.german.value.get('gut')).toMatchObject({ status: 'learning', tries: 1, notes: { memory: 'G\nA' } });
    expect(net.server.kv.get('p:words:A1:w0').value.notes.association).toBe('mine\nlater');
  });

  /** The first sync of the account cannot read the guest's records. */
  const notMoved = async () => {
    const guest = await guestTab(), { t, state } = guest;
    await t.store.switchProfile(ACCOUNT);
    net.pause = async (when) => { if (when === 'answered') { net.pause = null; await t.store.flush(); state.unread = 2; } };
    await t.go(); state.unread = 0; await t.store.flush();
    expect(left(t)).toEqual([]); expect((await guest.real.get('profile:7:sync')).newAccount).toBe(true);
    return guest;
  };
  it.each(['pull', 'push'])('a move that waits does not go into an account another device has filled meanwhile (%s)', async (how) => {
    const { t } = await notMoved();
    const phone = () => net.server.post({ since: 0, items: [{ key: 'p:words:A1:phone', value: { status: 'known' }, updatedAt: Date.now() }, { key: 'settings', value: { name: 'PHONE', level: 'C2', onboardingDone: true }, updatedAt: Date.now() }], reviews: [] });
    if (how === 'pull') phone();
    else { // the guest's records cannot be read this time either, and the answer to a push brings the words
      const { post } = net.server; net.server.post = function (body) { net.server.post = post; phone(); return post.call(this, body); };
      t.store.updateItem('words', 'A1:new', { status: 'learning' });
      const { entries } = t.store.__storage(); let n = 0; t.store.__storage().entries = async () => (++n < 3 ? null : entries());
      await t.go(); t.store.__storage().entries = entries;
    }
    await t.go(); await t.store.flush(); await t.go();
    expect(left(t)).toEqual(how === 'pull' ? ['words:A1:phone'] : ['words:A1:new', 'words:A1:phone']);
    expect(t.store.settings.value).toMatchObject({ name: 'PHONE', level: 'C2' });
    expect(net.server.kv.has('p:words:A1:w0')).toBe(false);
    await signOut(t);
    expect(left(t)).toEqual(['words:A1:w0', 'words:A1:w1']);
  });
  it('a move that waits still happens when the server has only what came from this browser', async () => {
    const { t, real, storage } = await notMoved();
    // An answer that was lost: the word is on the server, and comes back as if it were new.
    t.store.updateItem('words', 'A1:new', { status: 'learning' });
    const sent = structuredClone(t.store.getItem('words', 'A1:new')); await t.store.flush();
    net.server.post({ since: 0, items: [{ key: 'p:words:A1:new', value: sent, updatedAt: sent.updatedAt }], reviews: [] });
    // And a part of the guest's progress, sent by a tab that died before it could store the move.
    for (const key of ['p:words:A1:w0', 'daily', 'settings']) { const value = await real.get(key); net.server.post({ since: 0, items: [{ key, value, updatedAt: value.updatedAt }], reviews: [] }); }
    await t.close();
    const again = await tab({ storage }); await again.go(); await again.store.flush(); await again.go();
    expect(left(again)).toEqual(['words:A1:new', 'words:A1:w0', 'words:A1:w1']);
    expect(again.store.daily.value).toMatchObject({ newDone: 2, streak: 1 }); // not added up
    await signOut(again);
    await secondGetsNothing(again);
  });
});

describe('one word changed in two tabs', () => {
  const two = async () => {
    disk = kinds.memory(); const a = await tab(), edit = (t, patch) => t.store.updateItem('words', 'A1:w', patch);
    edit(a, { status: 'learning', tags: ['old', 'gone'], notes: { association: 'old', memory: '', personalExample: '', source: '' } }); await a.store.flush();
    const b = await tab();
    return { a, b, edit, end: async () => { for (const x of [a, b, a]) { await x.store.flush(); await x.store.refresh(); } const [x, y] = [a, b].map((t) => t.store.getItem('words', 'A1:w')); expect(x).toEqual(y); return x; } };
  };
  it('a note of one and a later answer of the other both stay, in either order of writing', async () => {
    for (const first of ['a', 'b']) {
      const { a, b, edit, end } = await two();
      edit(a, (p) => ({ notes: { ...p.notes, association: 'new' }, tags: ['old', 'fresh'] })); await wait(3); edit(b, { status: 'known' });
      await (first === 'a' ? a : b).store.flush();
      expect(await end()).toMatchObject({ status: 'known', notes: { association: 'new' }, tags: ['old', 'fresh'] });
      await a.close(); await b.close();
    }
  });
  it('a note taken away stays away', async () => {
    const { a, b, edit, end } = await two();
    edit(a, (p) => ({ notes: { ...p.notes, association: '' } })); await a.store.flush(); await wait(3); edit(b, { status: 'known', tags: ['old', 'gone', 'b'] });
    expect(await end()).toMatchObject({ status: 'known', notes: { association: '' }, tags: ['old', 'gone', 'b'] });
  });
  it('a first note written in both: both stay', async () => {
    const { a, b, edit, end } = await two();
    edit(a, (p) => ({ notes: { ...p.notes, memory: 'A' } })); await a.store.flush(); await wait(3); edit(b, (p) => ({ notes: { ...p.notes, memory: 'B' } }));
    expect((await end()).notes).toMatchObject({ association: 'old', memory: 'A\nB' });
  });
  it('the same note changed in both: the later one counts', async () => {
    const { a, b, edit, end } = await two();
    edit(a, (p) => ({ notes: { ...p.notes, association: 'A' } })); await a.store.flush(); await wait(3); edit(b, (p) => ({ notes: { ...p.notes, association: 'B' } }));
    expect((await end()).notes.association).toBe('B');
  });
});

it('a focus note written in an older account before its first answer stays', async () => {
  disk = kinds.memory();
  net.server.post({ since: 0, items: [{ key: 'focus', value: { notes: [{ text: 'PHONE', created: '1' }] }, updatedAt: 5 }], reviews: [] });
  const t = await tab(); net.up = false; await t.store.switchProfile(ACCOUNT); await t.go();
  t.store.updateFocus({ notes: [{ text: 'PC', created: '2' }] }); await t.store.flush();
  net.up = true; await t.go(); await t.store.flush(); await t.go();
  expect(t.store.focus.value.notes.map((x) => x.text)).toEqual(['PC', 'PHONE']);
  expect(net.server.kv.get('focus').value.notes).toHaveLength(2);
});

it('a database that did not open at startup is opened again before a sign-in', async () => {
  const dbName = `late-${Math.random()}`; disk = () => createStorage({ dbName });
  let t = await tab(); words(t, 0, 2); t.store.updateSettings({ name: 'G', onboardingDone: true }); await t.close();
  const { get } = IDBObjectStore.prototype; let bad = 1;
  IDBObjectStore.prototype.get = function (...a) { if (bad-- > 0) throw new DOMException('closing', 'InvalidStateError'); return get.apply(this, a); };
  try { t = await tab(); } finally { IDBObjectStore.prototype.get = get; }
  expect(t.store.progress.value.size).toBe(0);
  t.store.updateItem('words', 'A1:z', { status: 'learning' });
  await t.store.switchProfile(ACCOUNT); await t.go(); await t.store.flush();
  expect([...t.store.progress.value.keys()].sort()).toEqual(['words:A1:w0', 'words:A1:w1', 'words:A1:z']);
  await t.store.switchProfile(null);
  expect(t.store.progress.value.size).toBe(0);
});

describe('a storage that cannot be read for a moment', () => {
  /** The records without a prefix belong to account 7. */
  const ofSeven = async () => {
    disk = kinds.IndexedDB();
    await disk().setMany([['profileOwner', '7'], ['auth', ACCOUNT], ['settings', { name: 'SEVEN', onboardingDone: true, updatedAt: 5 }], ['p:words:A1:w0', { status: 'known', updatedAt: 5 }], ['reviews', [{ k: 'words:A1:w0', r: 3, t: 1 }]]]);
  };
  /** The next `count` reads of the whole storage end with an error of the database. */
  const failing = (count) => {
    const { getAll } = IDBObjectStore.prototype; let n = count;
    return vi.spyOn(IDBObjectStore.prototype, 'getAll').mockImplementation(function (...a) { if (n-- > 0) throw new Error('UnknownError'); return getAll.apply(this, a); });
  };
  const records = async () => new Map(await disk().entries());

  it.each(['start', 'sign out', 'sign in'])('keeps its owner and mixes no accounts (%s)', async (when) => {
    await ofSeven();
    let t;
    if (when === 'start') { failing(1); t = await tab(); expect(t.store.getItem('words', 'A1:w0').status).toBe('known'); expect(t.store.user.value.id).toBe(7); }
    else { t = await tab(); failing(1); }
    await t.store.switchProfile(when === 'sign in' ? { token: 'u', user: { id: 8 } } : null); await t.store.flush();
    expect(await stored('profileOwner')).toBe('7');
    if (when !== 'sign in') { expect(t.store.progress.value.size).toBe(0); await t.store.switchProfile({ token: 'u', user: { id: 8 } }); }
    await t.go(); await t.store.flush();
    expect(t.store.progress.value.size).toBe(0);
    expect(t.store.settings.value.name).toBe('');
    expect([...net.server.kv.keys()]).toEqual([]);
  });
  it('at startup the app goes on in memory and writes nothing there', async () => {
    await ofSeven(); const before = await records();
    const fails = failing(Infinity), t = await tab({ load: false });
    await expect(t.store.load()).rejects.toThrow('Не получилось прочитать');
    expect(t.store.loaded.value).toBe(true);
    fails.mockRestore();
    words(t, 0, 2); t.store.updateSettings({ name: 'X' }); await t.store.flush(); await t.store.refresh();
    expect(t.store.progress.value.size).toBe(2);
    expect(await records()).toEqual(before);
    await t.close();
    expect((await tab()).store.getItem('words', 'A1:w0').status).toBe('known');
  });
  /** A guest with progress; the tab started without being able to read it and has learnt something since. */
  const blind = async () => {
    disk = kinds.IndexedDB();
    const before = await tab(); words(before, 0, 2);
    before.store.updateItem('words', 'A1:w0', { notes: { association: 'mine', memory: '', personalExample: '', source: '' } });
    before.store.updateSettings({ name: 'G', level: 'B2', onboardingDone: true }); before.store.recordDaily({ newDone: 2 }); await before.close(); await wait(3);
    const fails = failing(Infinity), t = await tab({ load: false });
    await expect(t.store.load()).rejects.toThrow('Не получилось прочитать');
    words(t, 5, 1); t.store.updateItem('words', 'A1:w0', { status: 'known' });
    t.store.updateSettings({ name: 'again', level: 'A2', onboardingDone: true }); t.store.recordDaily({ newDone: 1 });
    return { t, fails };
  };
  const all = ['words:A1:w0', 'words:A1:w1', 'words:A1:w5'];
  it('a sign-in in such a tab reads it again: everything of the guest moves into the new account', async () => {
    const { t, fails } = await blind(); fails.mockRestore();
    await t.store.switchProfile(ACCOUNT); await t.go(); await t.store.flush(); await t.go();
    const check = (s) => {
      expect([...s.progress.value.keys()].sort()).toEqual(all);
      expect(s.getItem('words', 'A1:w0')).toMatchObject({ status: 'known', notes: { association: 'mine' } });
      expect(s.reviews.value).toHaveLength(3);
      expect(s.settings.value).toMatchObject({ name: 'G', level: 'B2' }); expect(s.daily.value.newDone).toBe(3);
    };
    check(t.store);
    expect(net.server.reviews.size).toBe(3);
    await t.close();
    const u = await tab(); check(u.store);
    await u.store.switchProfile(null); expect(u.store.progress.value.size).toBe(0);
  });
  it('a sign-in in such a tab into an account with progress leaves it all with the guest', async () => {
    const { t, fails } = await blind(); fails.mockRestore();
    net.server.post({ since: 0, items: [{ key: 'p:words:A1:old', value: { status: 'known' }, updatedAt: 5 }], reviews: [] });
    await t.store.switchProfile(ACCOUNT); await t.go(); await t.store.flush();
    expect([...t.store.progress.value.keys()]).toEqual(['words:A1:old']);
    await t.close(); const u = await tab(); await u.store.switchProfile(null);
    expect([...u.store.progress.value.keys()].sort()).toEqual(all);
  });
  it('while it stays unreadable, the first sign-in asks for a reload and the next one is let in', async () => {
    const { t, fails } = await blind(), before = async () => { fails.mockRestore(); return records(); };
    await expect(t.store.switchProfile(ACCOUNT)).rejects.toThrow('Обнови страницу');
    expect(t.store.user.value).toBe(null);
    expect([...t.store.progress.value.keys()].sort()).toEqual(['words:A1:w0', 'words:A1:w5']);
    await t.store.switchProfile(ACCOUNT); await t.go(); await t.store.flush();
    expect(t.store.user.value.id).toBe(7);
    await t.store.switchProfile(ACCOUNT); // what is in the memory now belongs to the account
    const disk0 = await before();
    expect([...disk0.keys()].filter((k) => /p:|profile:|auth/.test(k)).sort()).toEqual(['p:words:A1:w0', 'p:words:A1:w1']);
    await t.store.switchProfile({ token: 'u', user: { id: 7 } });
    expect(await records()).toEqual(disk0);
  });
  it('the account on the screen stays open when the other one cannot be read', async () => {
    await ofSeven();
    const t = await tab(), fails = failing(Infinity);
    words(t, 1, 1);
    await expect(t.store.switchProfile(null)).rejects.toThrow('Не получилось прочитать');
    fails.mockRestore();
    expect(t.store.user.value.id).toBe(7);
    words(t, 2, 1); await t.store.flush();
    expect([...(await records()).keys()].filter((k) => /p:|profile/.test(k)).sort()).toEqual(['p:words:A1:w0', 'p:words:A1:w1', 'p:words:A1:w2', 'profileOwner']);
    await t.store.switchProfile(null);
    expect(t.store.progress.value.size).toBe(0);
  });
  it('a new owner is named only when nobody is, whatever was read before', async () => {
    await ofSeven();
    const real = disk(); let once = true;
    const t = await tab({ storage: { ...real, entries: async () => { const all = await real.entries(); if (!once) return all; once = false; return []; } } });
    expect(await stored('profileOwner')).toBe('7');
    expect(t.store.getItem('words', 'A1:w0').status).toBe('known');
  });
});

describe('a goal finished after a reset in a tab that still holds the finished day', () => {
  it.each([['guest', false], ['signed in', true]])('counts the day (%s)', async (name, signed) => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 2, 12).getTime() });
    disk = kinds.memory(); if (signed) await disk().set('auth', ACCOUNT);
    const A = await tab();
    A.store.recordDaily({ newDone: 1, goalMet: true }); await A.store.flush(); if (signed) await A.go();
    const B = await tab(); if (signed) await B.go(); await B.store.flush();
    vi.setSystemTime(Date.now() + 1000);
    await A.reset(); await A.store.flush();
    vi.setSystemTime(Date.now() + 1000);
    B.store.recordDaily({ goalMet: true }); await B.store.flush();
    for (const t of [B, A, B]) { if (signed) await t.go(); else await t.store.refresh(); await t.store.flush(); }
    for (const t of [A, B]) expect(t.store.daily.value).toMatchObject({ newDone: 0, goalMet: true, streak: 1 });
    vi.setSystemTime(new Date(2027, 0, 3, 12).getTime());
    B.store.recordDaily({ goalMet: true }); await B.store.flush(); await A.store.refresh();
    expect(A.store.daily.value.streak).toBe(2);
    if (signed) { await B.go(); expect(net.server.kv.get('daily').value.streak).toBe(2); }
  });
  it('is not counted when the reset came after it, also in the same tab', async () => {
    disk = kinds.memory();
    const real = disk(), state = { broken: true }, A = await tab({ storage: { ...real, transact: (keys, fn) => (state.broken ? Promise.reject(new Error('quota')) : real.transact(keys, fn)) } });
    A.store.recordDaily({ goalMet: true }); await A.store.flush();
    await A.reset(); state.broken = false; await A.store.flush(); await A.store.refresh();
    expect(A.store.daily.value).toMatchObject({ streak: 0, goalMet: false });
  });
});

describe('a deletion of something newer than the clock', () => {
  beforeEach(() => { disk = kinds.memory(); vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2027, 0, 2, 12) }); });
  const gone = async () => { const c = await tab(); const out = [c.store.getItem('custom', 'x'), c.store.prep.value.get('ct:try:1') ?? null]; await c.close(); return out; };
  it('stays after the clock was set back, and what is added again stays too', async () => {
    const t = await tab();
    t.store.updateItem('custom', 'x', { status: 'learning' }); t.store.savePrep([['ct:try:1', { v: 1 }]]); await t.store.flush();
    vi.setSystemTime(Date.UTC(2027, 0, 2, 11));
    t.store.removeItem('custom', 'x'); t.store.savePrep([], ['ct:try:1']); await t.store.flush();
    await t.store.refresh();
    expect(t.store.getItem('custom', 'x')).toBeNull();
    expect(await gone()).toEqual([null, null]);
    t.store.updateItem('custom', 'x', { status: 'known' }); t.store.savePrep([['ct:try:1', { v: 2 }]]); await t.store.flush();
    await t.close();
    expect(await gone()).toMatchObject([{ status: 'known' }, { v: 2 }]);
  });
  it('deleted again in one tab and then added in another: the new word stays', async () => {
    await disk().set('auth', ACCOUNT); net.up = false;
    const A = await tab();
    A.store.updateItem('custom', 'x', { by: 1 }); await A.store.flush();
    vi.setSystemTime(Date.UTC(2027, 0, 2, 11));
    A.store.removeItem('custom', 'x'); await A.store.flush();
    const B = await tab();
    A.store.updateItem('custom', 'x', { by: 2 }); await A.store.flush(); A.store.removeItem('custom', 'x'); await A.store.flush();
    await B.store.refresh(); B.store.updateItem('custom', 'x', { by: 3 }); await B.store.flush(); await B.store.refresh();
    expect(B.store.getItem('custom', 'x')?.by).toBe(3);
    expect((await stored('p:custom:x'))?.by).toBe(3);
    net.up = true;
    await A.go(); await A.store.flush();
    expect(net.server.kv.get('p:custom:x').value?.by).toBe(3);
  });
  it('is remembered while the storage cannot be written', async () => {
    await disk().set('auth', ACCOUNT);
    const real = disk(), state = { broken: false }, t = await tab({ storage: { ...real, transact: (keys, fn) => (state.broken ? Promise.reject(new Error('quota')) : real.transact(keys, fn)) } });
    net.up = false; t.store.updateItem('custom', 'x', { by: 1 }); await t.store.flush(); net.up = true; // waits in the stored queue
    vi.setSystemTime(Date.UTC(2027, 0, 2, 11));
    state.broken = true;
    t.store.removeItem('custom', 'x'); await t.go(); await t.go();
    expect(net.server.kv.get('p:custom:x').deleted).toBe(true);
    t.store.updateItem('custom', 'x', { by: 2 }); state.broken = false;
    await t.go(); await t.store.flush(); await t.go();
    expect(net.server.kv.get('p:custom:x').value?.by).toBe(2);
    expect(t.store.getItem('custom', 'x')?.by).toBe(2);
  });
  it('of a word from a device with a fast clock reaches the server', async () => {
    await disk().set('auth', ACCOUNT);
    net.server.post({ since: 0, items: [{ key: 'p:custom:x', value: { status: 'learning' }, updatedAt: Date.now() + 120_000 }], reviews: [] });
    const t = await tab();
    await t.go(); await t.store.flush();
    expect(t.store.getItem('custom', 'x')).not.toBeNull();
    net.up = false;
    t.store.removeItem('custom', 'x'); await t.store.flush(); await t.store.refresh();
    expect(t.store.getItem('custom', 'x')).toBeNull();
    net.up = true;
    await t.go(); await t.store.flush();
    expect(net.server.kv.get('p:custom:x').deleted).toBe(true);
    expect((await gone())[0]).toBeNull();
  });
});

it('«Сбросить прогресс» also clears what another tab has stored since', async () => {
  disk = kinds.memory(); await disk().set('auth', ACCOUNT);
  const A = await tab(), B = await tab();
  words(A, 0, 5); A.store.recordDaily({ newDone: 5, goalMet: true });
  await A.go(); await A.store.flush(); await B.go(); await B.store.flush();
  words(B, 5, 1); B.store.recordDaily({ newDone: 1 }); await B.store.flush();
  expect(B.store.daily.value).toMatchObject({ newDone: 6, streak: 1 });
  await new Promise((r) => setTimeout(r, 3));
  await A.reset(); await A.store.flush();
  await A.go(); await B.go(); await A.store.flush(); await B.store.flush();
  for (const { store } of [A, B]) {
    expect(store.daily.value).toMatchObject({ newDone: 0, streak: 0, goalMet: false });
    expect(store.progress.value.size).toBe(0);
  }
  expect(net.server.kv.get('daily').value).toMatchObject({ newDone: 0, streak: 0 });
  expect(net.server.kv.get('p:words:A1:w5').deleted).toBe(true);
});

describe('«Сбросить прогресс» with a second tab that has not read the storage since', () => {
  it.each([['signed in, all sent', true, true], ['signed in, offline', true, false], ['guest', false, false]])('the old streak and reviews do not come back (%s)', async (name, signed, sent) => {
    disk = kinds.memory(); if (signed) await disk().set('auth', ACCOUNT);
    const A = await tab(); if (signed) await A.go();
    net.up = sent;
    const day = A.store.daily.value.date;
    words(A, 0, 20); A.store.updateDaily({ newDone: 5, reviewsDone: 20, goalMet: true, streak: 30, lastActiveDate: day });
    if (signed) await A.go();
    await A.store.flush();
    const B = await tab();
    await A.reset(); await A.store.flush();
    B.store.updateItem('words', 'A1:new', { status: 'learning' }); B.store.addReview({ k: 'words:A1:new', r: 3, t: 9000 }); B.store.recordDaily({ newDone: 1, reviewsDone: 1 });
    await B.store.flush();
    expect((await stored('reviews')).map((r) => r.k)).toEqual(['words:A1:new']);
    expect(await queued()).toMatchObject({ reviews: ['words:A1:new|9000'] });
    await B.store.refresh(); await A.store.refresh(); await B.store.flush();
    net.up = true;
    if (signed) for (const t of [B, A, B]) { await t.go(); await t.store.flush(); }
    for (const t of [A, B]) {
      expect(t.store.daily.value).toMatchObject({ newDone: 1, reviewsDone: 1, streak: 0, goalMet: false, lastActiveDate: null });
      expect([...t.store.progress.value.keys()]).toEqual(['words:A1:new']);
      if (!sent) expect(t.store.reviews.value.map((r) => r.k)).toEqual(['words:A1:new']);
    }
    if (signed) { expect(net.server.kv.get('daily').value.streak).toBe(0); expect(net.server.reviews.size).toBe(sent ? 21 : 1); }
    B.store.recordDaily({ goalMet: true }); // the chain begins anew
    expect(B.store.daily.value.streak).toBe(1);
  });
  it('a lesson finished there after the reset begins a new chain', async () => {
    disk = kinds.memory();
    const A = await tab(), { addDays } = await import('../src/lib/date.js'), day = A.store.daily.value.date;
    A.store.updateDaily({ streak: 30, lastActiveDate: addDays(day, -1) }); await A.store.flush();
    const B = await tab();
    await A.reset(); await A.store.flush();
    B.store.recordDaily({ newDone: 1, goalMet: true }); await B.store.flush(); await B.store.refresh();
    expect(B.store.daily.value).toMatchObject({ newDone: 1, streak: 1, goalMet: true, lastActiveDate: day });
  });
  it('a review recorded there and not stored yet stays', async () => {
    disk = kinds.memory();
    const A = await tab(); words(A, 0, 3); await A.store.flush();
    const B = await tab();
    B.store.addReview({ k: 'words:A1:early', r: 3, t: 8000 }); // in the memory of B only
    await A.reset(); await A.store.flush();
    await B.store.flush(); await B.store.refresh(); await B.store.refresh();
    expect(B.store.reviews.value.map((r) => r.k)).toEqual(['words:A1:early']);
    expect(await queued()).toMatchObject({ reviews: ['words:A1:early|8000'] });
  });
});

describe('records of the version before', () => {
  beforeEach(async () => { disk = kinds.memory(); await disk().set('auth', ACCOUNT); });
  it('are read without loss', async () => {
    await disk().setMany([
      ['profileOwner', '7'], ['p:words:A1:a', { status: 'known', updatedAt: 5 }], ['p:words:A1:b', { status: 'known', updatedAt: 6 }], ['reviews', [{ k: 'words:A1:a', r: 3, t: 1 }, { k: 'words:A1:b', r: 3, t: 2 }]],
      ['theory', { grammar: { be: 1 }, updatedAt: 9 }], ['sync', { cursor: 4, lastSync: 1, pending: ['p:words:A1:a', 'theory', 'p:custom:z'], tombstones: { 'p:custom:z': 8 }, reviewQueue: ['words:A1:b|2'], syncedUser: 7 }],
    ]);
    const A = await tab();
    A.store.updateItem('words', 'A1:c', {}); await A.store.flush();
    expect(await stored('sync')).toMatchObject({ cursor: 4, pending: ['p:words:A1:a', 'theory', 'p:custom:z', 'p:words:A1:c'], tombstones: { 'p:custom:z': 8 }, reviewQueue: ['words:A1:b|2'], syncedUser: 7 });
    await A.go(); await A.store.flush();
    expect([...net.server.kv.keys()].sort()).toEqual(['p:custom:z', 'p:words:A1:a', 'p:words:A1:c', 'theory']);
    expect(net.server.reviews.size).toBe(1);
  });
  it('a tab of that version writes its own copies over: a living tab puts its changes back', async () => {
    const A = await tab();
    await A.go(); await A.store.flush();
    const before = new Map(await disk().entries());
    net.up = false;
    words(A, 0, 3); A.store.updateTheory({ grammar: { be: 1 } }); await A.store.flush();
    // The old tab: whole records from its own memory.
    await disk().setMany([['reviews', [{ k: 'words:A1:old', r: 3, t: 5 }]], ['theory', { ...before.get('theory'), grammar: { old: 1 }, updatedAt: Date.now() + 5 }], ['sync', { ...before.get('sync'), pending: ['theory'], reviewQueue: ['words:A1:old|5'] }]]);
    net.up = true;
    await A.go(); await A.store.flush();
    expect(net.server.reviews.size).toBe(4);
    expect(net.server.kv.get('theory').value.grammar).toEqual({ be: 1, old: 1 });
    expect([...net.server.kv.keys()].filter((k) => k.startsWith('p:'))).toHaveLength(3);
    expect(await stored('reviews')).toHaveLength(4);
    expect(await whole()).toEqual([]);
  });
});

it('tabs at rest do not answer each other for ever', async () => {
  disk = kinds.memory(); await disk().set('auth', ACCOUNT);
  const A = await tab(), B = await tab();
  words(A, 0, 2); words(B, 3, 2); answer(A, 'a'); answer(B, 'b');
  A.store.updateTheory({ grammar: { be: 1 } }); B.store.updateTheory({ grammar: { have: 1 } });
  for (let i = 0; i < 3; i++) { await new Promise((r) => setTimeout(r, 30)); await A.go(); await B.go(); await A.store.flush(); await B.store.flush(); }
  const { posts } = net.server, marks = await stored('marks');
  for (let i = 0; i < 3; i++) { await A.go(); await B.go(); }
  await new Promise((r) => setTimeout(r, 700));
  expect(net.server.posts).toBe(posts);
  expect((await stored('marks')).n - marks.n).toBeLessThanOrEqual(6); // only the time of the last sync
  expect(A.store.theory.value.grammar).toEqual(B.store.theory.value.grammar);
  expect(await queued()).toEqual({ pending: [], reviews: [] });
});

const random = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
describe.each([['memory', 2, 30], ['memory', 3, 30], ['IndexedDB', 3, 10]])('random work over %s in %i tabs', (kind, count, runs) => {
  it(`ends with everything on the server (${runs} runs)`, async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2027, 0, 2, 10) });
    for (let run = 0; run < runs; run++) {
      const rnd = random(run * 97 + count);
      net.server = fakeServer(); net.up = true; net.pause = null; disk = kinds[kind](); await disk().set('auth', ACCOUNT);
      const tabs = []; for (let i = 0; i < count; i++) tabs.push(await tab());
      const made = { words: new Map(), reviews: new Set(), grammar: new Set(), notes: new Set(), answers: new Set(), newDone: 0, done: 0 }, running = [];
      net.pause = async () => { for (let i = Math.floor(rnd() * 6); i > 0; i--) await new Promise((r) => setImmediate(r)); };
      for (let step = 0; step < 60; step++) {
        vi.setSystemTime(Date.now() + 20);
        const i = Math.floor(rnd() * count), { store } = tabs[i], id = `s${run}-${step}`, what = rnd();
        if (what < 0.2) { const w = `A1:w${Math.floor(rnd() * 8)}`; store.updateItem('words', w, { by: id }); made.words.set(w, id); }
        else if (what < 0.25) { const w = `A1:w${Math.floor(rnd() * 8)}`; if (store.getItem('words', w)) { store.removeItem('words', w); made.words.set(w, null); } }
        else if (what < 0.38) { store.addReview({ k: `words:${id}`, r: 3 }); made.reviews.add(`words:${id}`); }
        else if (what < 0.48) { store.updateTheory((t) => ({ grammar: { ...t.grammar, [id]: { read: true } } })); made.grammar.add(id); }
        else if (what < 0.53) { store.updateFocus((f) => ({ notes: [{ text: id, created: id }, ...f.notes] })); made.notes.add(id); }
        else if (what < 0.6) { store.recordDaily({ newDone: 1 }); made.newDone += 1; }
        else if (what < 0.68) { answer(tabs[i], id); made.answers.add(id); }
        else if (what < 0.78) await store.flush();
        else if (what < 0.9) running.push(tabs[i].go());
        else if (what < 0.94) { net.up = !net.up; if (rnd() < 0.3) net.loseAnswer = true; }
        else if (what < 0.97) { await tabs[i].close(); tabs[i] = await tab(); }
        else await Promise.all(running.splice(0));
        if (rnd() < 0.3) await new Promise((r) => setImmediate(r));
        expect(await whole(), `run ${run}, step ${step}`).toEqual([]);
      }
      net.up = true; net.loseAnswer = false; net.pause = null;
      await Promise.all(running); await Promise.all(tabs.map((t) => t.close()));
      expect(await whole(), `run ${run}, end`).toEqual([]);
      const last = await tab(), at = `run ${run}`;
      await last.go(); await last.store.flush();
      const { store } = last, kv = net.server.kv, log = answers(kv);
      for (const [w, by] of made.words) { expect(kv.get(`p:words:${w}`)?.value?.by ?? null, `${at} ${w}`).toBe(by); expect(store.getItem('words', w)?.by ?? null, `${at} ${w}`).toBe(by); }
      expect(new Set([...net.server.reviews.values()].map((r) => r.k)), at).toEqual(made.reviews);
      expect(new Set(store.reviews.value.map((r) => r.k)), at).toEqual(made.reviews);
      expect(new Set(Object.keys(kv.get('theory')?.value.grammar ?? {})), at).toEqual(made.grammar);
      expect(new Set((kv.get('focus')?.value.notes ?? []).map((x) => x.text)), at).toEqual(made.notes);
      expect(kv.get('daily')?.value.newDone ?? 0, at).toBe(made.newDone);
      expect(new Set(log), at).toEqual(made.answers);
      expect(await queued(), at).toEqual({ pending: [], reviews: [] });
      await last.close();
      for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); // requests of the closed tabs
    }
  }, 240_000);
});

it('a tab that dies at any moment leaves values and queue that belong together', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2027, 0, 2, 10) });
  for (let run = 0; run < 20; run++) {
    const rnd = random(run * 31 + 5);
    net.server = fakeServer(); net.up = true; net.pause = null; disk = kinds.IndexedDB(); await disk().set('auth', ACCOUNT);
    const tabs = [await tab(), await tab()];
    for (let step = 0; step < 50; step++) {
      vi.setSystemTime(Date.now() + 20);
      const i = Math.floor(rnd() * 2), { store } = tabs[i], what = rnd();
      if (what < 0.3) words(tabs[i], Math.floor(rnd() * 9), 1);
      else if (what < 0.4) store.removeItem('words', `A1:w${Math.floor(rnd() * 9)}`);
      else if (what < 0.5) store.updateTheory((t) => ({ grammar: { ...t.grammar, [step]: 1 } }));
      else if (what < 0.7) void store.flush();
      else if (what < 0.85) void tabs[i].go();
      else if (what < 0.9) net.up = !net.up;
      else { await tabs[i].close({ crash: true }); tabs[i] = await tab(); }
      for (let k = Math.floor(rnd() * 4); k > 0; k--) await new Promise((r) => setImmediate(r));
      expect(await whole(), `run ${run}, step ${step}`).toEqual([]);
    }
    for (const t of tabs) await t.close({ crash: true });
    for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
    net.up = true;
    const last = await tab();
    await last.go(); await last.store.flush();
    expect(await queued(), `run ${run}`).toEqual({ pending: [], reviews: [] });
    for (const [key, v] of await disk().entries()) if (/^(p:|theory$)/.test(key) && v.updatedAt) expect(net.server.kv.get(key).updatedAt, `run ${run} ${key}`).toBe(v.updatedAt);
    await last.close();
  }
}, 240_000);
