// How the decisions of the editor reach the learner: a slow server, no connection, a failure.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const net = vi.hoisted(() => ({ up: true, delay: 0, fail: false, items: [], checks: [], asked: 0 }));
vi.mock('../src/lib/api.js', () => ({
  detectServer: async ({ force = false } = {}) => { net.checks.push(force); if (force || net.known == null) net.known = net.up; return net.known; },
  request: () => { net.asked++; return new Promise((ok, no) => setTimeout(() => (net.fail ? no(new Error('500')) : ok({ items: JSON.parse(JSON.stringify(net.items)) })), net.delay)); },
}));
const OUT = [{ g: 'a5', i: 'x1', a: 'exclude', v: 'v1' }], KEY = 'wr_exam_edits:ct';
let editsOf;
const get = async (ms = 0) => { const p = editsOf('ct'); await vi.advanceTimersByTimeAsync(ms); return p; };

beforeEach(async () => {
  vi.useFakeTimers(); vi.resetModules(); localStorage.clear();
  Object.assign(net, { up: true, known: null, delay: 0, fail: false, items: OUT, checks: [], asked: 0 });
  ({ editsOf } = await import('../src/lib/exam-edits.js'));
});
afterEach(() => { vi.useRealTimers(); });

it('asks once a session and gives the same list', async () => {
  const first = await get(10);
  expect(first).toEqual(OUT);
  expect(await get(10)).toBe(first);
  expect(net.asked).toBe(1);
});
it('a late answer replaces the saved copy', async () => {
  net.delay = 3000;
  expect(await get(2000)).toEqual([]);
  await vi.advanceTimersByTimeAsync(1000);
  expect(JSON.parse(localStorage.getItem(KEY))).toEqual(OUT);
  expect(await get(0)).toEqual(OUT);
  expect(net.asked).toBe(1);
});
it('after a failure the next opening asks again', async () => {
  net.fail = true;
  const old = await get(10);
  expect(old).toEqual([]);
  expect(await get(10)).toBe(old); // the same list, so the laid files are not built again
  net.fail = false;
  expect(await get(10)).toEqual(OUT);
});
it('a start without a connection ends with the connection', async () => {
  localStorage.setItem(KEY, JSON.stringify([{ g: 'a5', i: 'x9', a: 'exclude' }])); net.up = false;
  expect((await get(10))[0].i).toBe('x9');
  net.up = true;
  window.dispatchEvent(new Event('online'));
  expect(await get(10)).toEqual(OUT);
});
it('a site without a server is checked again at most once a minute', async () => {
  net.up = false;
  for (let i = 0; i < 5; i++) await get(10);
  expect(net.checks.filter(Boolean)).toHaveLength(0);
  net.up = true;
  await vi.advanceTimersByTimeAsync(61_000);
  expect(await get(10)).toEqual(OUT);
});
