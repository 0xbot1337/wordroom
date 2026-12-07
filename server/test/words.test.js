import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before, describe, test } from 'node:test';
import { seedWordsFromFile } from '../src/seed.js';
import { makeApp, setupTestDb } from './helpers.js';

const db = await setupTestDb();
const fixture = fileURLToPath(new URL('./fixtures/words.ndjson', import.meta.url));
const seedScript = fileURLToPath(new URL('../scripts/seed-words.js', import.meta.url));

describe('words', { skip: db.skip }, () => {
  let app;
  let tmp;
  before(async () => {
    app = await makeApp(db);
    tmp = mkdtempSync(join(tmpdir(), 'wordroom-seed-'));
  });
  after(async () => {
    await app?.close();
    rmSync(tmp, { recursive: true, force: true });
    await db.teardown();
  });

  const search = async (q, extra = '') => {
    const res = await app.inject({ method: 'GET', url: `/api/words/search?q=${encodeURIComponent(q)}${extra}` });
    assert.equal(res.statusCode, 200, res.body);
    return res.json().rows;
  };

  test('seed upserts in batches and is idempotent', async () => {
    const first = await seedWordsFromFile(db.pool, fixture, { batchSize: 4 });
    assert.equal(first.inserted, 11);
    assert.equal(first.skipped, 2);
    assert.equal(first.total, 11);

    const second = await seedWordsFromFile(db.pool, fixture, { batchSize: 1000 });
    assert.deepEqual({ ...second }, { ...second, inserted: 0, updated: 0, unchanged: 11, total: 11 });

    const changed = join(tmp, 'words.ndjson');
    const text = readFileSync(fixture, 'utf8').replace('"ru":"дом"', '"ru":"дом; здание"');
    writeFileSync(changed, text);
    const third = await seedWordsFromFile(db.pool, changed);
    assert.equal(third.updated, 1);
    assert.equal(third.unchanged, 10);
    await seedWordsFromFile(db.pool, fixture);
  });

  test('seed script: prints counts; a missing file is not an error', () => {
    copyFileSync(fixture, join(tmp, 'cli.ndjson'));
    const env = { ...process.env, DATABASE_URL: db.databaseUrl };
    let res = spawnSync(process.execPath, [seedScript, join(tmp, 'cli.ndjson')], { env, encoding: 'utf8' });
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /добавлено 0, обновлено 0, без изменений 11/);
    res = spawnSync(process.execPath, [seedScript, join(tmp, 'missing.ndjson')], { env, encoding: 'utf8' });
    assert.equal(res.status, 0);
    assert.match(res.stdout, /не найден/);
  });

  test('extra top-level fields are kept inside details', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/words/B1:improve' });
    assert.equal(res.statusCode, 200);
    const w = res.json();
    assert.equal(w.id, 'B1:improve');
    assert.equal(w.en, 'improve');
    assert.equal(w.ru, 'улучшать; улучшаться');
    assert.equal(w.rank, 812);
    assert.equal(w.topic, 'Работа и учёба');
    assert.equal(w.details.lsrc, 'cefrj');
    assert.equal(w.details.exRu, 'Нам нужно улучшить наш сервис.');
    assert.deepEqual(w.details.synonyms, ['better', 'enhance']);
  });

  test('GET /api/words/:id handles spaces, case-distinct ids and 404', async () => {
    let res = await app.inject({ method: 'GET', url: `/api/words/${encodeURIComponent('B2:give up')}` });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().en, 'give up');
    res = await app.inject({ method: 'GET', url: '/api/words/A1:May' });
    assert.equal(res.json().ru, 'май');
    res = await app.inject({ method: 'GET', url: '/api/words/A1:may' });
    assert.equal(res.json().ru, 'мочь (возможность)');
    res = await app.inject({ method: 'GET', url: '/api/words/Z9:nothing' });
    assert.equal(res.statusCode, 404);
    assert.deepEqual(res.json(), { error: { code: 'not_found', message: 'Слово не найдено.' } });
  });

  test('search: prefix beats similarity, Russian works, typos are tolerated', async () => {
    let rows = await search('impr');
    assert.deepEqual(rows.slice(0, 3).map((r) => r.id), ['B1:improve', 'A2:improvement', 'B1:impress']);
    assert.deepEqual(Object.keys(rows[0]).sort(), ['en', 'id', 'level', 'pos', 'ru']);

    rows = await search('Improve');
    assert.equal(rows[0].id, 'B1:improve', 'exact match first, case-insensitive');

    rows = await search('улучш');
    assert.deepEqual(rows.map((r) => r.id).sort(), ['A2:improvement', 'B1:improve']);

    rows = await search('улучшаться');
    assert.equal(rows[0].id, 'B1:improve', 'a later Russian alternative matches');

    rows = await search('дом');
    assert.equal(rows[0].id, 'A1:house', 'an exact Russian translation beats a longer word that starts with it');

    rows = await search('повсеместный');
    assert.equal(rows[0].id, 'C1:ubiquitous');

    rows = await search('вездесуший');
    assert.equal(rows[0]?.id, 'C1:ubiquitous', 'Russian typos are tolerated too (needs a UTF-8 LC_CTYPE)');

    rows = await search('ubiquitus');
    assert.equal(rows[0].id, 'C1:ubiquitous', 'trigram similarity catches typos');

    rows = await search('house');
    assert.deepEqual(rows.slice(0, 2).map((r) => r.id), ['A1:house', 'B2:house-proud']);

    rows = await search('100%');
    assert.deepEqual(rows.map((r) => r.id), ['C2:100%_sure'], 'LIKE wildcards in the query are literal');

    assert.deepEqual(await search('   '), []);
    rows = await search('i', '&limit=1');
    assert.equal(rows.length, 1);
  });

  test('search validates its parameters', async () => {
    let res = await app.inject({ method: 'GET', url: '/api/words/search?q=a&limit=51' });
    assert.equal(res.statusCode, 400);
    res = await app.inject({ method: 'GET', url: '/api/words/search' });
    assert.equal(res.statusCode, 400);
    res = await app.inject({ method: 'GET', url: `/api/words/search?q=${'a'.repeat(101)}` });
    assert.equal(res.statusCode, 400);
  });
});
