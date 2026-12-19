import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { bearer, login, makeApp, register, setupTestDb } from './helpers.js';

const db = await setupTestDb();

describe('sync', { skip: db.skip }, () => {
  let app;
  before(async () => {
    app = await makeApp(db);
  });
  after(async () => {
    await app?.close();
    await db.teardown();
  });

  const pull = async (token, since = 0) => {
    const res = await app.inject({ method: 'GET', url: `/api/sync?since=${since}`, headers: bearer(token) });
    assert.equal(res.statusCode, 200, res.body);
    return res.json();
  };
  const push = async (token, body) => {
    const res = await app.inject({ method: 'POST', url: '/api/sync', headers: bearer(token), payload: body });
    assert.equal(res.statusCode, 200, res.body);
    return res.json();
  };
  const progress = (status, extra = {}) => ({ c: 'words', status, card: null, fav: false, ...extra });

  test('offline grammar on two devices converges when older answer arrives last',async()=>{
    const u=await register(app),other=await login(app,u.email,u.password);
    const submission=(topic,at)=>({since:0,items:[{key:'theory',updatedAt:at,value:{grammar:{one:{practice:{[topic]:{total:2,ok:1,at}}}}}}]});
    await push(u.token,submission('verbs',2000));
    const reply=await push(other,submission('adjectives',1000));
    const result=await pull(u.token);
    for(const response of [reply,result])assert.deepEqual(Object.keys(response.items.find(i=>i.key==='theory').value.grammar.one.practice).sort(),['adjectives','verbs']);
    const denied=await app.inject({method:'GET',url:'/api/sync',headers:{...bearer(u.token),'x-wordroom-user':'-1'}});
    assert.equal(denied.statusCode,401);
  });
  test('keeps German cards separate across devices and languages',async()=>{
    const u=await register(app);
    const laptop=await login(app,u.email,u.password);
    const items=[
      { key:'de:Tür:noun',value:{saved:true,tries:2},updatedAt:1000 },
      { key:'p:words:A1:door',value:progress('known'),updatedAt:1000 },
    ];
    await push(u.token,{since:0,items});
    const result=await pull(laptop);
    assert.equal(result.items.find(x=>x.key===items[0].key)?.value.tries,2);
    assert.equal(result.items.find(x=>x.key===items[1].key)?.value.status,'known');
  });

  test('requires a session', async () => {
    assert.equal((await app.inject({ method: 'GET', url: '/api/sync' })).statusCode, 401);
    assert.equal((await app.inject({ method: 'POST', url: '/api/sync', payload: {} })).statusCode, 401);
  });

  test('last writer wins per key; since cursor; deletes; changes from other devices', async () => {
    const u = await register(app);
    const phone = u.token;
    const laptop = await login(app, u.email, u.password);

    assert.deepEqual(await pull(phone), { rev: 0, more: false, items: [], reviews: [] });

    // Phone writes two keys.
    const r1 = await push(phone, {
      since: 0,
      items: [
        { key: 'p:words:A1:you', value: progress('learning'), updatedAt: 1000 },
        { key: 'settings', value: { level: 'A2', dailyNew: 10 }, updatedAt: 1000 },
      ],
    });
    assert.ok(r1.rev > 0);
    assert.deepEqual(r1.items, [], 'nothing new for the phone: its own winning writes are not echoed');
    assert.deepEqual(r1.accepted, { items: 2, reviews: 0 });

    // Laptop pulls everything.
    const l1 = await pull(laptop, 0);
    assert.equal(l1.rev, r1.rev);
    assert.deepEqual(
      l1.items.sort((a, b) => a.key.localeCompare(b.key)),
      [
        { key: 'p:words:A1:you', value: progress('learning'), updatedAt: 1000, deleted: false },
        { key: 'settings', value: { level: 'A2', dailyNew: 10 }, updatedAt: 1000, deleted: false },
      ],
    );
    assert.deepEqual(await pull(laptop, l1.rev), { rev: l1.rev, more: false, items: [], reviews: [] });

    // An older update loses; the response carries the server's winning value back.
    const lost = await push(laptop, {
      since: l1.rev,
      items: [{ key: 'p:words:A1:you', value: progress('new'), updatedAt: 999 }],
    });
    assert.deepEqual(lost.accepted, { items: 0, reviews: 0 });
    assert.deepEqual(lost.items, [{ key: 'p:words:A1:you', value: progress('learning'), updatedAt: 1000, deleted: false }]);
    assert.equal(lost.rev, l1.rev, 'a losing write does not move the cursor');

    // A tie keeps the stored value too.
    const tie = await push(laptop, { since: l1.rev, items: [{ key: 'p:words:A1:you', value: progress('paused'), updatedAt: 1000 }] });
    assert.equal(tie.accepted.items, 0);

    // A newer update wins.
    const won = await push(laptop, {
      since: l1.rev,
      items: [{ key: 'p:words:A1:you', value: progress('known'), updatedAt: 2000 }],
    });
    assert.equal(won.accepted.items, 1);
    assert.deepEqual(won.items, []);
    assert.ok(won.rev > l1.rev);

    // The phone, syncing from its cursor, gets only the change.
    const p2 = await pull(phone, r1.rev);
    assert.equal(p2.rev, won.rev);
    assert.deepEqual(p2.items, [{ key: 'p:words:A1:you', value: progress('known'), updatedAt: 2000, deleted: false }]);

    // Phone pushes a new key while the laptop's change is pending for it: it gets the laptop's change,
    // but not its own key back.
    const laptopChange = await push(laptop, { since: won.rev, items: [{ key: 'daily', value: { date: '2026-12-07', reviewsDone: 3 }, updatedAt: 3000 }] });
    const p3 = await push(phone, {
      since: p2.rev,
      items: [{ key: 'p:phrasal:pv-give-up', value: { c: 'phrasal', status: 'learning' }, updatedAt: 3100 }],
    });
    assert.deepEqual(p3.items.map((i) => i.key), ['daily']);
    assert.ok(p3.rev > laptopChange.rev);

    // Deletes propagate as tombstones.
    const del = await push(phone, { since: p3.rev, items: [{ key: 'settings', deleted: true, value: { ignored: true }, updatedAt: 4000 }] });
    const l2 = await pull(laptop, laptopChange.rev);
    assert.deepEqual(
      l2.items.sort((a, b) => a.key.localeCompare(b.key)),
      [
        { key: 'p:phrasal:pv-give-up', value: { c: 'phrasal', status: 'learning' }, updatedAt: 3100, deleted: false },
        { key: 'settings', value: null, updatedAt: 4000, deleted: true },
      ],
    );
    assert.equal(l2.rev, del.rev);
    // A stale write cannot resurrect a deleted key; a newer one can.
    const stale = await push(laptop, { since: l2.rev, items: [{ key: 'settings', value: { level: 'C1' }, updatedAt: 3500 }] });
    assert.deepEqual(stale.items, [{ key: 'settings', value: null, updatedAt: 4000, deleted: true }]);
    const revived = await push(laptop, { since: l2.rev, items: [{ key: 'settings', value: { level: 'C1' }, updatedAt: 5000 }] });
    assert.equal(revived.accepted.items, 1);

    // Duplicate keys in one request: the newest updatedAt wins.
    await push(phone, {
      since: 0,
      items: [
        { key: 'focus', value: { v: 2 }, updatedAt: 7000 },
        { key: 'focus', value: { v: 1 }, updatedAt: 6000 },
      ],
    });
    const all = await pull(laptop, 0);
    assert.deepEqual(all.items.find((i) => i.key === 'focus').value, { v: 2 });
  });

  test('users never see each other’s data', async () => {
    const a = await register(app);
    const b = await register(app);
    await push(a.token, { items: [{ key: 'p:custom:1234', value: { en: 'secret' }, updatedAt: 1 }], reviews: [{ k: 'custom:1234', r: 3, t: 1 }] });
    const other = await pull(b.token, 0);
    assert.deepEqual(other.items, []);
    assert.deepEqual(other.reviews, []);
  });

  test('reviews are append-only and deduplicated by (user, k, t)', async () => {
    const u = await register(app);
    const second = await login(app, u.email, u.password);
    const r1 = await push(u.token, {
      reviews: [
        { k: 'words:A1:you', r: 3, t: 1_700_000_000_000, mode: 'choice', ms: 1234.6 },
        { k: 'words:A1:you', r: 1, t: 1_700_000_100_000, mode: 'type', ms: 5000 },
        { k: 'words:A1:you', r: 3, t: 1_700_000_000_000, mode: 'choice', ms: 1234.6 },
        { k: 'phrasal:pv-give-up', r: 4, t: 1_700_000_000_000 },
      ],
    });
    assert.equal(r1.accepted.reviews, 3);
    assert.deepEqual(r1.reviews, []);
    const again = await push(second, { reviews: [{ k: 'words:A1:you', r: 2, t: 1_700_000_000_000, mode: 'card' }] });
    assert.equal(again.accepted.reviews, 0, 'same (k, t) from another device is a duplicate');
    assert.equal(again.reviews.length, 2, 'the other device receives the reviews it did not send');
    const all = await pull(second, 0);
    assert.equal(all.reviews.length, 3);
    const first = all.reviews.find((r) => r.k === 'words:A1:you' && r.t === 1_700_000_000_000);
    assert.deepEqual(first, { k: 'words:A1:you', r: 3, t: 1_700_000_000_000, mode: 'choice', ms: 1235 });
    assert.deepEqual(all.reviews.find((r) => r.k === 'phrasal:pv-give-up'), { k: 'phrasal:pv-give-up', r: 4, t: 1_700_000_000_000, mode: null, ms: null });
    const after = await pull(second, all.rev);
    assert.deepEqual(after.reviews, []);
  });

  test('validates keys, sizes and counts', async () => {
    const u = await register(app);
    const send = (payload) => app.inject({ method: 'POST', url: '/api/sync', headers: bearer(u.token), payload });

    for (const key of ['p:unknown:x', 'p:words:', 'other', 'settings2', `p:words:${'x'.repeat(201)}`, 'reviews', 'sync', 'auth']) {
      const res = await send({ items: [{ key, value: 1, updatedAt: 1 }] });
      assert.equal(res.statusCode, 400, `key ${key.slice(0, 20)} is rejected`);
      assert.equal(res.json().error.code, 'invalid_request');
    }
    for (const key of ['p:words:A1:you', 'p:phrasal:pv-give-up', 'p:images:image:0123456789abcdef', 'p:custom:2f1c', 'settings', 'daily', 'focus', `p:words:${'x'.repeat(200)}`]) {
      const res = await send({ items: [{ key, value: 1, updatedAt: 1 }] });
      assert.equal(res.statusCode, 200, `key ${key.slice(0, 20)} is accepted`);
    }
    let res = await send({ items: [{ key: 'settings', value: 1 }] });
    assert.equal(res.statusCode, 400, 'updatedAt is required');
    res = await send({ items: [{ key: 'settings', value: 1, updatedAt: -5 }] });
    assert.equal(res.statusCode, 400);
    res = await send({ reviews: [{ k: 'words:A1:you', r: 5, t: 1 }] });
    assert.equal(res.statusCode, 400, 'rating is 1..4');
    res = await send({ reviews: [{ k: 'bogus', r: 3, t: 1 }] });
    assert.equal(res.statusCode, 400);

    // Values up to 64 KB are fine, larger ones are refused.
    const fits = { blob: 'x'.repeat(64 * 1024 - 20) };
    res = await send({ items: [{ key: 'focus', value: fits, updatedAt: 10 }] });
    assert.equal(res.statusCode, 200);
    res = await send({ items: [{ key: 'focus', value: { blob: 'x'.repeat(64 * 1024) }, updatedAt: 11 }] });
    assert.equal(res.statusCode, 413);
    assert.equal(res.json().error.code, 'value_too_large');

    // At most 5000 items and 20000 reviews per call.
    const items = Array.from({ length: 5001 }, (_, i) => ({ key: `p:words:w${i}`, value: 1, updatedAt: 1 }));
    res = await send({ items });
    assert.equal(res.statusCode, 400);
    const reviews = Array.from({ length: 20001 }, (_, i) => ({ k: 'words:A1:you', r: 3, t: i }));
    res = await send({ reviews });
    assert.equal(res.statusCode, 400);
    res = await send({ reviews: reviews.slice(0, 20000) });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().accepted.reviews, 20000);

    // Body limit: 8 MB for sync.
    const huge = Array.from({ length: 200 }, (_, i) => ({ key: `p:custom:${i}`, value: { blob: 'y'.repeat(60_000) }, updatedAt: 1 }));
    res = await send({ items: huge });
    assert.equal(res.statusCode, 413);
    assert.equal(res.json().error.code, 'payload_too_large');
  });

  test('large histories are paged with `more`; storing `rev` never skips data', async () => {
    const u = await register(app);
    const items = Array.from({ length: 5000 }, (_, i) => ({ key: `p:words:k${i}`, value: { i }, updatedAt: 1 }));
    await push(u.token, { items });
    await push(u.token, { items: Array.from({ length: 7 }, (_, i) => ({ key: `p:words:z${i}`, value: { i }, updatedAt: 1 })) });
    const other = await login(app, u.email, u.password);
    const page1 = await pull(other, 0);
    assert.equal(page1.more, true);
    assert.equal(page1.items.length, 5000);
    const page2 = await pull(other, page1.rev);
    assert.equal(page2.more, false);
    assert.equal(page2.items.length, 7);
    const keys = new Set([...page1.items, ...page2.items].map((i) => i.key));
    assert.equal(keys.size, 5007);
  });
});
