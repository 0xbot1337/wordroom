// Cloud sync (lib/sync.js) against a small in-memory server with the same semantics as
// server/src/routes/sync.js: per-key last-writer-wins, rev cursor, won keys left out of the answer.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { signal } from '@preact/signals';

const net = vi.hoisted(() => ({ up: true, server: null }));

vi.mock('../src/lib/api.js', () => {
  class ApiError extends Error {
    constructor(code, message, status = 0) { super(message || code); this.code = code; this.status = status; }
  }
  const serverAvailable = signal(null);
  const detectServer = vi.fn(async ({ force = false } = {}) => {
    if (!force && serverAvailable.value !== null) return serverAvailable.value;
    serverAvailable.value = net.up;
    return net.up;
  });
  const call = async (fn) => {
    if (!net.up) throw new ApiError('network');
    return fn();
  };
  return {
    ApiError,
    serverAvailable,
    detectServer,
    api: {
      get: vi.fn((path) => call(() => net.server.get(Number(new URL(path, 'http://x').searchParams.get('since')) || 0))),
      post: vi.fn((path, body) => call(() => net.server.post(body))),
    },
  };
});
vi.mock('../src/lib/toast.js', () => ({ toast: vi.fn(), toastError: vi.fn() }));

const store = await import('../src/lib/store.js');
const { createStorage } = await import('../src/lib/storage.js');
const { syncNow, stopSync, resetSyncCursor, valueBytes, MAX_VALUE_BYTES } = await import('../src/lib/sync.js');
const { serverAvailable, detectServer } = await import('../src/lib/api.js');
const { toast } = await import('../src/lib/toast.js');

function fakeServer() {
  let rev = 0;
  const kv = new Map(); // key → { value, updatedAt, deleted, rev }
  const reviews = new Map(); // 'k|t' → review
  const changesSince = (since, except = new Set()) => [...kv.entries()]
    .filter(([k, v]) => v.rev > since && !except.has(k))
    .map(([key, v]) => ({ key, value: v.value, updatedAt: v.updatedAt, deleted: v.deleted }));
  return {
    kv,
    reviews,
    get(since) {
      return { rev, items: changesSince(since), reviews: [...reviews.values()], more: false };
    },
    post({ since, items, reviews: rv }) {
      const won = new Set();
      for (const it of items) {
        const prev = kv.get(it.key);
        if (!prev || prev.updatedAt < it.updatedAt) {
          kv.set(it.key, { value: it.value, updatedAt: it.updatedAt, deleted: Boolean(it.deleted), rev: ++rev });
          won.add(it.key);
        }
      }
      for (const r of rv) reviews.set(`${r.k}|${r.t}`, r);
      return { rev, items: changesSince(since, won), reviews: [], more: false };
    },
    seed(key, value, updatedAt) { kv.set(key, { value, updatedAt, deleted: false, rev: ++rev }); },
  };
}

beforeEach(async () => {
  stopSync();
  store.__resetStore({ storage: createStorage({ memory: true }) });
  await store.load();
  net.up = true;
  net.server = fakeServer();
  serverAvailable.value = null;
  toast.mockClear();
  store.setAuth({ token: 't', user: { id: 7, email: 'a@b.c' } });
});

describe('first sync of an account', () => {
  it('keeps the server settings instead of the fresh device defaults (pull before push)', async () => {
    net.server.seed('settings', { ...store.DEFAULT_SETTINGS, theme: 'dark', level: 'B2', dailyNew: 20, onboardingDone: true, name: 'Мира' }, 1000);
    // Fresh device: onboarding skipped a moment ago → settings stamped now and pending.
    store.updateSettings({ onboardingDone: true });
    expect(store.settings.value.updatedAt).toBeGreaterThan(1000);
    expect(await syncNow()).toBe(true);
    expect(store.settings.value).toMatchObject({ theme: 'dark', level: 'B2', dailyNew: 20, name: 'Мира', onboardingDone: true });
    expect(net.server.kv.get('settings').value.level).toBe('B2');
    expect(store.syncMeta.value.pending).not.toContain('settings');
    expect(store.syncMeta.value.syncedUser).toBe(7);
    // Later changes are ordinary last-writer-wins pushes.
    store.updateSettings({ theme: 'light' });
    await syncNow();
    expect(net.server.kv.get('settings').value.theme).toBe('light');
  });

  it('pushes local settings when the account has none yet', async () => {
    store.updateSettings({ level: 'A2', onboardingDone: true });
    await syncNow();
    expect(net.server.kv.get('settings').value).toMatchObject({ level: 'A2', onboardingDone: true });
  });
});

describe('progress of a guest', () => {
  const asGuest = async () => {
    store.setAuth(null);
    store.updateItem('words', 'A1:cat', { status: 'learning' });
    store.addReview({ k: 'words:A1:cat', r: 3, t: 1000 });
    store.updateSettings({ onboardingDone: true, level: 'B1' });
    store.updateDaily({ newDone: 1, streak: 4, lastActiveDate: store.daily.value.date });
    await store.flush();
  };

  it('moves into a new account once and is synced', async () => {
    await asGuest();
    await store.switchProfile({ user: { id: 8 } });
    expect(store.progress.value.size).toBe(0);
    await syncNow();
    expect(store.getItem('words', 'A1:cat').status).toBe('learning');
    expect(store.settings.value).toMatchObject({ onboardingDone: true, level: 'B1' });
    expect(store.daily.value.streak).toBe(4);
    expect(net.server.kv.has('p:words:A1:cat')).toBe(true);
    expect(net.server.reviews.size).toBe(1);
    await store.switchProfile(null);
    expect(store.progress.value.size).toBe(0);
    net.server = fakeServer();
    await store.switchProfile({ user: { id: 9 } });
    await syncNow();
    expect(store.progress.value.size).toBe(0);
    await store.switchProfile({ user: { id: 8 } });
    expect(store.progress.value.size).toBe(1);
  });

  it('stays in the browser when the account already has progress', async () => {
    await asGuest();
    net.server.seed('p:words:A1:dog', { status: 'known' }, 1000);
    await store.switchProfile({ user: { id: 8 } });
    await syncNow();
    expect([...store.progress.value.keys()]).toEqual(['words:A1:dog']);
    await store.switchProfile(null);
    expect(store.getItem('words', 'A1:cat')).toBeTruthy();
  });
});

describe('reviews', () => {
  it('pushes every local review even after pulling reviews with later timestamps', async () => {
    store.addReview({ k: 'words:A1:a', r: 3, t: 1000 });
    await syncNow();
    expect(net.server.reviews.size).toBe(1);
    // Another device whose clock is an hour ahead.
    net.server.reviews.set('words:A1:b|999999', { k: 'words:A1:b', r: 3, t: 999_999 });
    await syncNow();
    expect(store.reviews.value.map((r) => r.k)).toContain('words:A1:b');
    // A later local review with an earlier own-clock timestamp still reaches the server.
    store.addReview({ k: 'words:A1:c', r: 1, t: 5000 });
    await syncNow();
    expect(net.server.reviews.has('words:A1:c|5000')).toBe(true);
    expect(store.syncMeta.value.reviewQueue).toEqual([]);
  });

  it('never uploads the previous account log to another account', async () => {
    store.addReview({ k: 'words:A1:a', r: 3, t: 1000 });
    await syncNow();
    const first = net.server;
    // Sign out (cursor and pushed reviews kept), sign in as somebody else.
    store.setAuth(null);
    net.server = fakeServer();
    resetSyncCursor();
    store.setAuth({ token: 't2', user: { id: 8 } });
    await syncNow();
    expect(net.server.reviews.size).toBe(0);
    expect(first.reviews.size).toBe(1);
  });

  it('turns the old timestamp cursor into a queue on load', async () => {
    const storage = createStorage({ memory: true });
    await storage.setMany([
      ['reviews', [{ k: 'words:A1:a', r: 3, t: 10 }, { k: 'words:A1:b', r: 3, t: 20 }]],
      ['sync', { cursor: 5, lastSync: 1, pending: [], tombstones: {}, reviewsPushed: 10 }],
    ]);
    store.__resetStore({ storage });
    await store.load();
    expect(store.syncMeta.value.reviewQueue).toEqual(['words:A1:b|20']);
    expect(store.syncMeta.value.reviewsPushed).toBeUndefined();
  });
});

describe('robustness', () => {
  it('skips a value over the server limit, names it once and syncs the rest', async () => {
    const big = 'я'.repeat(40_000);
    store.updateFocus({ quickNote: big });
    store.updateItem('words', 'A1:you', { status: 'learning' });
    expect(valueBytes(store.focus.value)).toBeGreaterThan(MAX_VALUE_BYTES);
    expect(await syncNow()).toBe(true);
    expect(net.server.kv.has('p:words:A1:you')).toBe(true);
    expect(net.server.kv.has('focus')).toBe(false);
    expect(store.syncMeta.value.pending).toContain('focus');
    expect(toast).toHaveBeenCalledTimes(1);
    await syncNow();
    expect(toast).toHaveBeenCalledTimes(1);
  });

  it('re-checks the server after a failed first check and syncs once it answers', async () => {
    net.up = false;
    expect(await detectServer()).toBe(false);
    store.updateItem('words', 'A1:you', { status: 'learning' });
    net.up = true;
    expect(await syncNow()).toBe(true);
    expect(net.server.kv.has('p:words:A1:you')).toBe(true);
  });
});
