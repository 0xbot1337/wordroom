import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { cacheControlFor } from '../src/static.js';
import { makeApp, setupTestDb } from './helpers.js';

const db = await setupTestDb();
const INLINE = "if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js')";

describe('static web build', { skip: db.skip }, () => {
  let app;
  let dist;
  before(async () => {
    dist = mkdtempSync(join(tmpdir(), 'wordroom-dist-'));
    const files = {
      'index.html': `<!doctype html><html><head><script type="module" src="/assets/index-AbC123.js"></script><script>${INLINE}</script></head><body><div id="app"></div></body></html>`,
      'assets/index-AbC123.js': `console.log(${JSON.stringify('x'.repeat(5000))});`,
      'data/manifest.json': '{"version":"1"}',
      'data/levels/A1.3f9a1c2b.json': JSON.stringify({ level: 'A1', words: Array.from({ length: 200 }, (_, i) => ({ id: `A1:w${i}` })) }),
      'data/details/A1-0.3f9a1c2b77.json': '{}',
      'sw.js': 'self.addEventListener("fetch", () => {});',
      'workbox-1a2b3c4d.js': '// workbox',
      'manifest.webmanifest': '{}',
      'audio/heart/abc.mp3': 'ID3',
      'photos/cat.jpg': 'JPEG',
      'music/track.mp3': 'ID3',
      'icons/icon-192.png': 'PNG',
    };
    for (const [name, content] of Object.entries(files)) {
      mkdirSync(dirname(join(dist, name)), { recursive: true });
      writeFileSync(join(dist, name), content);
    }
    app = await makeApp(db, { env: { WEB_DIST: dist } });
  });
  after(async () => {
    await app?.close();
    rmSync(dist, { recursive: true, force: true });
    await db.teardown();
  });

  const get = (url, headers = {}) => app.inject({ method: 'GET', url, headers });

  test('cache headers per file kind', async () => {
    const cases = {
      '/': 'no-cache',
      '/index.html': 'no-cache',
      '/sw.js': 'no-cache',
      '/manifest.webmanifest': 'no-cache',
      '/data/manifest.json': 'no-cache',
      '/assets/index-AbC123.js': 'public, max-age=31536000, immutable',
      '/data/levels/A1.3f9a1c2b.json': 'public, max-age=31536000, immutable',
      '/data/details/A1-0.3f9a1c2b77.json': 'public, max-age=31536000, immutable',
      '/workbox-1a2b3c4d.js': 'public, max-age=31536000, immutable',
      '/audio/heart/abc.mp3': 'public, max-age=2592000',
      '/photos/cat.jpg': 'public, max-age=2592000',
      '/music/track.mp3': 'public, max-age=2592000',
      '/icons/icon-192.png': 'no-cache',
    };
    for (const [url, expected] of Object.entries(cases)) {
      const res = await get(url);
      assert.equal(res.statusCode, 200, url);
      assert.equal(res.headers['cache-control'], expected, url);
    }
    assert.equal(cacheControlFor('data/levels/A1.json'), 'no-cache', 'unhashed data is revalidated');
  });

  test('SPA fallback for client routes, real 404 for missing files and unknown API paths', async () => {
    let res = await get('/learn/session', { accept: 'text/html' });
    assert.equal(res.statusCode, 200);
    assert.match(res.headers['content-type'], /text\/html/);
    assert.equal(res.headers['cache-control'], 'no-cache');
    assert.match(res.body, /<div id="app">/);
    res = await get('/word/A1:you');
    assert.equal(res.statusCode, 200);
    res = await get('/assets/missing-123.js');
    assert.equal(res.statusCode, 404);
    res = await get('/api/nothing-here', { accept: 'text/html' });
    assert.equal(res.statusCode, 404);
    assert.equal(res.json().error.code, 'not_found');
    res = await app.inject({ method: 'POST', url: '/somewhere', payload: {} });
    assert.equal(res.statusCode, 404);
  });

  test('CSP allows exactly the inline scripts of index.html', async () => {
    const res = await get('/');
    const hash = createHash('sha256').update(INLINE).digest('base64');
    assert.ok(res.headers['content-security-policy'].includes(`'sha256-${hash}'`));
    assert.doesNotMatch(res.headers['content-security-policy'], /'unsafe-inline'[^;]*;?\s*script/);
  });

  test('compresses text responses; static files are not rate limited', async () => {
    const res = await get('/assets/index-AbC123.js', { 'accept-encoding': 'br, gzip' });
    assert.equal(res.statusCode, 200);
    assert.equal(res.headers['content-encoding'], 'br');
    const limited = await makeApp(db, { env: { WEB_DIST: dist }, config: { rateLimit: { global: 3, auth: 3 } } });
    try {
      for (let i = 0; i < 10; i++) assert.equal((await limited.inject({ method: 'GET', url: '/audio/heart/abc.mp3' })).statusCode, 200);
      const codes = [];
      for (let i = 0; i < 4; i++) codes.push((await limited.inject({ method: 'GET', url: '/api/words/search?q=a' })).statusCode);
      assert.deepEqual(codes, [200, 200, 200, 429]);
    } finally {
      await limited.close();
    }
  });
});
