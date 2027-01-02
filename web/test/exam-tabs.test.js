// Two open tabs of one browser write the same piece of the exam log: no answer may get lost.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createStorage } from '../src/lib/storage.js';
import * as A from '../src/lib/store.js?tab=a';
import * as B from '../src/lib/store.js?tab=b';
import { answerRow, appendRows, eventsOf, joinRows } from '../src/views/exams/prep/log.js';

const AT = Date.UTC(2027, 0, 2, 10), KEY = 'ct:log:samedev1:1';
const row = (id, s) => answerRow({ at: AT + s * 1000, topic: 'a5', id, right: true, skills: ['g.article'] });
const put = (tab, id, s) => { const r = appendRows(tab.prep.peek(), 'ct', 'samedev1', [row(id, s)]); tab.savePrep(r.set, r.drop); };
const count = (tab) => eventsOf(tab.prep.peek(), 'ct').length;
const until = async (fn) => { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > 3000) throw new Error(`not met: ${fn}`); await new Promise((r) => setTimeout(r, 5)); } };
let disk;
beforeEach(async () => {
  disk = createStorage({ memory: true });
  for (const tab of [A, B]) { tab.__resetStore({ storage: disk }); await tab.load(); }
});
afterEach(() => { A.__resetStore(); B.__resetStore(); });
const stored = async () => { await A.flush(); await B.flush(); return eventsOf(new Map((await disk.entries()).filter(([k]) => k.startsWith('prep:')).map(([k, v]) => [k.slice(5), v])), 'ct').length; };

describe('two tabs of one browser', () => {
  it('keep all answers when they write in turn', async () => {
    for (let i = 0; i < 30; i++) put(A, `a${i}`, i);
    await until(() => count(B) === 30);
    put(B, 'b0', 100);
    await until(() => count(A) === 31);
    put(A, 'a30', 101);
    await until(() => count(B) === 32);
    expect(await stored()).toBe(32);
    expect(B.pendingEntries().map((e) => e.key)).toEqual([`prep:${KEY}`]); // either tab can send it to the server
  });
  it('join the answers written at the same moment', async () => {
    put(A, 'a0', 1); put(B, 'b0', 2);
    await until(() => count(A) === 2 && count(B) === 2);
    expect(await stored()).toBe(2);
  });
  it('see a removal and do not bring the old answers back', async () => {
    put(A, 'a0', 1);
    await until(() => count(B) === 1);
    A.savePrep([], [KEY]);
    await until(() => count(B) === 0);
    put(B, 'b0', 2);
    await until(() => count(A) === 1);
    expect(await stored()).toBe(1);
  });
  it('an answer in one tab leaves the unsent changes of that tab in the queue', async () => {
    for (let i = 0; i < 5; i++) { A.updateItem('words', `A1:w${i}`, {}); A.addReview({ k: `words:A1:w${i}`, r: 3, t: AT + i }); }
    A.updateTheory({ seen: 1 });
    await A.flush();
    put(A, 'a0', 1);
    await until(() => count(B) === 1);
    await A.flush(); await B.flush();
    B.__resetStore({ storage: disk }); await B.load();
    expect(B.pendingEntries().map((e) => e.key).sort()).toEqual([...Array.from({ length: 5 }, (_, i) => `p:words:A1:w${i}`), `prep:${KEY}`, 'theory']);
    expect(B.pendingReviews()).toHaveLength(5);
  });
  it('do not mix the profiles', async () => {
    await B.load({ user: { id: 7 } });
    put(A, 'a0', 1);
    await new Promise((r) => setTimeout(r, 60));
    expect(count(B)).toBe(0);
  });
  it('take what was saved while the storage was being read', async () => {
    let open; const gate = new Promise((r) => { open = r; });
    B.__resetStore({ storage: { ...disk, entries: async () => { const all = await disk.entries(); await gate; return all; } } });
    const reading = B.load();
    await new Promise((r) => setTimeout(r, 20));
    put(A, 'a0', 1);
    await new Promise((r) => setTimeout(r, 40));
    open(); await reading;
    expect(count(B)).toBe(1);
  });
  it('joins rows once', () => {
    expect(joinRows([row('x', 1)], [row('x', 1), row('y', 2)])).toHaveLength(2);
    expect(joinRows(undefined, [row('y', 2)])).toHaveLength(1);
  });
});
