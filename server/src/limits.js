// Abuse limits that @fastify/rate-limit does not cover: the client key for per-IP limits (IPv6 by /64),
// a per-account brake on failed sign-ins, and a per-user concurrency gate for heavy routes (sync, stats).
// All state is in this process's memory (like the rate-limit counters).
import { ApiError } from './errors.js';

/**
 * Key for per-IP rate limits. IPv4 as is; IPv4-mapped IPv6 as IPv4; other IPv6 addresses by their /64
 * network, because one subscriber usually gets a whole /64 and could otherwise rotate addresses freely.
 * @param {string} ip
 */
export function rateLimitKey(ip) {
  const addr = String(ip ?? '').split('%')[0];
  if (!addr.includes(':')) return addr;
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(addr);
  if (mapped) return mapped[1];
  const parts = (s) => (s ? s.split(':') : []);
  const width = (groups) => groups.reduce((n, g) => n + (g.includes('.') ? 2 : 1), 0);
  let groups;
  if (addr.includes('::')) {
    const [head, tail] = addr.split('::');
    const h = parts(head);
    const t = parts(tail);
    groups = [...h, ...Array(Math.max(0, 8 - width(h) - width(t))).fill('0'), ...t];
  } else {
    groups = parts(addr);
  }
  const prefix = groups.slice(0, 4).map((g) => {
    const n = Number.parseInt(g, 16);
    return Number.isNaN(n) ? g.toLowerCase() : n.toString(16);
  });
  return `${prefix.join(':')}::/64`;
}

/**
 * Failed sign-ins per account (normalized email), so a password cannot be guessed from many IPs at once.
 * After `max` failures within `windowMs` the account is refused (even with the right password) until the
 * window ends. A successful sign-in or password reset clears the counter.
 */
export function createLoginThrottle({ max = 20, windowMs = 15 * 60_000, maxEntries = 100_000 } = {}) {
  const failures = new Map(); // key -> { count, first }
  const live = (entry, now) => entry && now - entry.first < windowMs;
  return {
    /** @returns {number} seconds until the account may try again, 0 when not blocked */
    blockedFor(key, now = Date.now()) {
      const entry = failures.get(key);
      if (!live(entry, now)) {
        if (entry) failures.delete(key);
        return 0;
      }
      return entry.count >= max ? Math.ceil((entry.first + windowMs - now) / 1000) : 0;
    },
    fail(key, now = Date.now()) {
      const entry = failures.get(key);
      if (live(entry, now)) {
        entry.count++;
        return;
      }
      failures.delete(key);
      if (failures.size >= maxEntries) {
        for (const [k, e] of failures) if (!live(e, now)) failures.delete(k);
        // Still full: drop the oldest entries (Map keeps insertion order).
        for (const k of failures.keys()) {
          if (failures.size < maxEntries) break;
          failures.delete(k);
        }
      }
      failures.set(key, { count: 1, first: now });
    },
    reset(key) {
      failures.delete(key);
    },
  };
}

export const syncBusy = () =>
  new ApiError(429, 'sync_busy', 'Синхронизация этого аккаунта уже идёт. Попробуй ещё раз через несколько секунд.');

/**
 * Per-key (per-user) concurrency gate: at most `concurrency` calls run at once, at most `queue` more wait in
 * memory (holding no database connection); anything beyond is refused with `busy()` (default 429 `sync_busy`).
 * Without it one account could park every pool connection on its own sync lock and stall the whole server.
 */
export function createKeyedLimiter({ concurrency = 1, queue = 3, busy = syncBusy } = {}) {
  const lanes = new Map(); // key -> { running, waiting: [resolve] }
  return {
    async run(key, fn) {
      let lane = lanes.get(key);
      if (!lane) {
        lane = { running: 0, waiting: [] };
        lanes.set(key, lane);
      }
      if (lane.running < concurrency) {
        lane.running++;
      } else {
        if (lane.waiting.length >= queue) throw busy();
        await new Promise((resolve) => lane.waiting.push(resolve)); // the finishing call hands its slot over
      }
      try {
        return await fn();
      } finally {
        const next = lane.waiting.shift();
        if (next) next();
        else if (--lane.running === 0) lanes.delete(key);
      }
    },
    get size() {
      return lanes.size;
    },
  };
}
