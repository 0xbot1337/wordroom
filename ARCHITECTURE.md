# Wordroom 2 — architecture and contracts

This file is the single source of truth for how the parts fit together. Every agent and
contributor reads it before changing code. If a contract here must change, change it here first.

## 0. Goals

- Public, free English vocabulary trainer for Russian speakers (teens and adults), A1–C2.
- Works **offline-first** in the browser with no account (progress in IndexedDB), and syncs to the
  server when the person signs in (email+password or Telegram).
- Same frontend runs on GitHub Pages (static, no server), on our own host (Node + PostgreSQL), and
  inside a Telegram Mini App.
- Open data only (Wiktionary, Open English WordNet, CEFR-J/Octanove, Tatoeba, CMUdict, existing
  hand-made Wordroom data). Attribution kept on the Sources page and in `web/public/licenses/`.

## 1. Repository layout (npm workspaces)

```
package.json              root: workspaces ["web","server","pipeline"], top-level scripts
ARCHITECTURE.md           this file
DESIGN.md                 design system (tokens, type, components, motion, a11y rules)
README.md                 Russian user/dev guide
.env.example              server env template (copy to server/.env)
docker-compose.yml        postgres + server (production-like local run)
Dockerfile                multi-stage: build web, run server serving web/dist + /api
tools/                    local dev helpers (PowerShell): start-db.ps1, stop-db.ps1, dev.ps1
web/                      Vite + Preact frontend (PWA)
server/                   Fastify + PostgreSQL API
pipeline/                 builds the dictionary from open sources into web/public/data + server seed
.github/workflows/        pages.yml (build web → GitHub Pages), ci.yml (tests)
docs/                     REMOVED (old site lives in git history, commit "Baseline")
```

Local toolchain on the dev machine (not on PATH): Node `C:/Users/PC/tools/node/node.exe`
(npm: `C:/Users/PC/tools/node/npm.cmd`), PostgreSQL 18 `C:/Users/PC/tools/pgsql/bin`, data dir
`C:/Users/PC/tools/pgdata`, port 5432, db `wordroom`, role `wordroom` (password in
`C:/Users/PC/tools/pg-wordroom-password.txt`, superuser `postgres` password in
`C:/Users/PC/tools/pg-postgres-password.txt`). Python (stdlib only) `C:/Users/PC/tools/python/python.exe`.
When running npm in bash, prepend `PATH=/c/Users/PC/tools/node:$PATH`.

## 2. Data contract (pipeline → web/public/data → web & server)

All generated files live in `web/public/data/`. They are **generated** — never hand-edit; change
the pipeline instead. File names carry a content hash; `manifest.json` (not hashed) maps logical
names to physical files so the service worker and browser caches stay correct.

### 2.1 `manifest.json`
```json
{
  "version": "<build id, e.g. 2026-12-07T12:00:00Z>",
  "levels": ["A1","A2","B1","B2","C1","C2"],
  "levelNames": {"A1":"Начальный","A2":"Элементарный","B1":"Средний","B2":"Выше среднего","C1":"Продвинутый","C2":"Профессиональный"},
  "counts": {"A1": 0, "...": 0, "total": 0, "listed": 0, "estimated": 0, "phrasal": 0, "images": 0, "graphNodes": 0, "graphEdges": 0, "colloc": 0, "fine": {"A1": 0, "A1+": 0, "...": 0, "C2+": 0}},
  "chunkSize": 200,
  "files": {
    "levels": {"A1": "levels/A1.<hash>.json", "...": "..."},
    "details": {"A1": ["details/A1-0.<hash>.json", "details/A1-1.<hash>.json", "..."], "...": []},
    "search": "search.<hash>.json",
    "graph": "graph.<hash>.json",
    "phrasal": "phrasal.<hash>.json",
    "images": "images.<hash>.json",
    "audio": "audio.<hash>.json",
    "placement": "placement.<hash>.json",
    "colloc": "colloc.<hash>.json", "rel": "rel.<hash>.json", "forms": "forms.<hash>.json", "gloss": "gloss.<hash>.json",
    "lessons": "lessons/index.<hash>.json"
  },
  "sources": [{"id":"wiktionary","name":"...","url":"...","license":"CC BY-SA 4.0","usedFor":"..."}]
}
```

### 2.2 Word ids (STABLE — user progress is keyed by them)
- Existing 4 058 words keep their ids exactly as in the old `docs/vocabulary.js`: `"<LEVEL>:<headword>"`,
  e.g. `"A1:you"` (byte for byte; note `may`/`May` and `march`/`March` are distinct ids).
- New words: `"<LEVEL>:<lemma>"` with the level they got at their first build. If a later build changes a
  word's level, the id does NOT change (the pipeline keeps `pipeline/ids.lock.json`, lemma → id, committed).
- One entry per lemma (all parts of speech merged as senses). Multi-word entries (phrasal verbs, idioms) allowed.
- Phrasal-verb ids (`pv-give-up`) and image-material ids (`image:<hash16>`): exactly as in the old data.

### 2.3 Levels and honesty about them
- Levels are A1–C2 only. `lsrc` says where a level comes from: `"wordroom"` (the original hand-made
  list), `"cefrj"` (CEFR-J 1.5), `"octanove"` (Octanove C1/C2), `"freq"` (estimated from frequency —
  the UI shows it as «≈B2» with the tooltip «уровень оценён по частоте»).
- Inside a level file words are ordered: listed words first (by frequency), then estimated ones (by frequency).

### 2.4 `levels/<L>.json` — the study list for one level (loaded on demand)
```json
{ "level": "B1", "words": [
  {"id":"B1:improve","en":"improve","pos":"verb","ru":"улучшать; улучшаться","ipa":"ɪmˈpruːv",
   "rank": 812, "lsrc": "cefrj", "topic": "Работа и учёба", "audio": "e39dffe83877ee05d0b0",
   "ex": "We need to improve our service.", "exRu": "Нам нужно улучшить наш сервис.", "variants": ["..."]}
]}
```
- `pos` codes: `noun verb adj adv pron prep conj det num interj phrase phrasal modal particle`
  (Russian labels in `web/src/lib/labels.js`). For legacy words map the Russian POS to these codes.
- `ru`: short learner translation(s) separated by `; ` (first = main). Never empty. Legacy words keep their hand-made `ru`.
- `ipa`: one main IPA without slashes/brackets, may be `""`.
- `rank`: frequency rank among all entries (1 = most frequent), `null` if unknown.
- `topic` (optional), `audio` (optional neural-voice clip hash; files `audio/heart/<hash>.mp3`, `audio/bella/<hash>.mp3`),
  `ex`/`exRu` (optional one short example), `variants` (optional alternative spellings accepted in answers).
- The index of a word inside `words` is its position `ix`; its details are in chunk `floor(ix / chunkSize)`.

### 2.5 `details/<L>-<chunk>.json` — rich entries for 200 words, loaded on demand
```json
{ "A1:you": {
  "ipa": {"us":"ju","uk":"juː"},
  "senses": [
    {"pos":"pron","ru":"ты; вы","def":"the person or people being spoken to","ex":[{"en":"Do you live here?","ru":"Ты здесь живёшь?"}]}
  ],
  "examples": [{"en":"...","ru":"...","src":"tatoeba","sid":3030976,"author":"sharptoothed","ruSid":3030977,"ruAuthor":"sharptoothed"}],
  "synonyms": ["thou"], "antonyms": [], "family": ["your","yours","yourself"], "related": [],
  "collocations": [], "confusing": "…", "register": ["informal"],
  "forms": {"plural":"...","past":"...","pp":"...","ing":"...","third":"...","comparative":"...","superlative":"..."},
  "srcs": ["wordroom","wiktionary","wordnet","tatoeba"]
}}
```
- Senses: at most 5 per part of speech, ranked; `def` is a learner-friendly English definition
  (Simple Wiktionary → WordNet → Wiktionary, ≤ 160 chars); `ru` per sense when known.
- Examples: 2–6, short and readable for the level; strong violence/sex/drug sentences are excluded unless
  the headword itself is about that; legacy lexicon examples are kept first.
- All relation lists are plain lemma strings, max 6 synonyms, 4 antonyms, 8 family; the UI links a lemma
  when `search.json` knows it. Fields are absent when empty.

### 2.6 `search.json` — every headword for lookup (lazy-loaded by Library, Graph, word links)
```json
{ "fields": ["id","en","ru","level","pos","ix","lsrc","fine","d"], "rows": [["A1:you","you","ты; вы","A1","pron",0,"wordroom"]] }
```

### 2.7 `graph.json` — precomputed word map
```json
{ "nodes": [[ "A1:you", x, y, size, levelIndex, clusterIndex ]],
  "edges": [[ sourceIndex, targetIndex, typeIndex ]],
  "edgeTypes": ["synonym","antonym","family","hypernym","related"],
  "clusters": ["<Russian label per cluster, e.g. «Еда», «Движение» from WordNet lexfiles>"] }
```
Coordinates are precomputed (ForceAtlas2 in the pipeline); x/y rounded to 1 decimal; size from frequency.

### 2.8 Other files
- `phrasal.json` — old `WORDROOM_PHRASAL` + `WORDROOM_PHRASE_NOTES` merged as `{groups, entries, notes:{grammar, senses, usage}, lexicon:{<pv id>: <old lexicon entry>}}`, ids unchanged.
- `images.json` — old `WORDROOM_IMAGE_MATERIALS` unchanged in shape, ids unchanged; photos at `photos/<file>`.
- `audio.json` — old `WORDROOM_AUDIO` unchanged: `{voices, byId, byText, sample}` (byText key = normalized headword).
- `placement.json` — `{ "items": [{"id","en","level","rank","ru","distractors":["..","..",".."]}], "pseudo": ["blick","frumple", ...] }` —
  ≥ 40 real list words per level (A1–C2, only `lsrc` wordroom/cefrj/octanove) with 3 Russian distractors each (same POS, same level band),
  and ≥ 60 English-looking non-words (generated, checked to be absent from every word list and from Wiktionary).

### 2.10 Wordroom 3 additions (spec/v3-plan.md §1; every new key is optional for the UI)
- **Fine levels.** Every row of `levels/<L>.json` and `search.json` (fields appended: `"fine","d"`), every phrasal
  entry, collocation and placement item has `fine` (`A1 A1+ … C2 C2+`) and `d` (difficulty 0–12, one decimal; band
  `i` of the 12 fine levels covers `d` ∈ [i, i+1)). `level` stays the group (`fine[0..1]`). Wordroom 1 words keep their
  group, `d` is clamped into it. `manifest.counts.fine` counts words per fine level (formula: pipeline/README.md).
- **`colloc.json`** `{ fields:["id","en","ru","head","level","fine","pattern","ex","exRu","n"], rows:[[…]], patterns:{<pattern>: <Russian label>} }`.
  `id` = `c:<slug>` (stable, `ids.lock.json` section `@colloc`), `head` = word id, `pattern` ∈ adj+noun verb+noun noun+noun verb+prep
  adv+adj verb+adv noun+prep prep+noun phrase idiom, `ex`/`exRu` may be `""` (both or none), `n` = Tatoeba count. Rows are ordered by difficulty.
  `manifest.counts.colloc` = number of rows. Progress key `p:colloc:<id>`.
- **Word details `coll`**: `[{ "en","ru","id"? }]` (id only for entries of `colloc.json`); replaces the old `collocations` strings,
  which stay for words whose strings have no Russian yet.
- **`rel.json`** `{ types:["hyper","hypo","part","whole","assoc","syn","ant","colloc","family"], adj:{<wordId>:[[typeIndex,<wordId>,weight 0..1],…]} }`
  — only headwords as targets, ≤ 24 edges per word, strongest first (WordNet, Datamuse rel_trg, collocations, syn/ant/family).
- **`forms.json`** `{ "<lowercase form>": "<headword id>" }` (inflections and spelling variants); **`gloss.json`** `{ "<id>": "short English definition ≤ 90 chars" }`
  for words, `c:` collocations and `pv-` phrasal verbs.
- **Stats after stage B (2026-12-11)**: 23 412 entries (A1 1 067, A2 1 281, B1 3 116, B2 3 770, C1 5 063, C2 9 115), `phrasal.json` 1 117 entries, `colloc.json` 8 000 rows (1.76 MB; at most 7 per head word, `caps.collocRows`), `rel.json` 2.44 MB, `gloss.json` 26k, `forms.json` 37k; data 51 MB in about 230 files. Relation targets skip function words and ordinals; WordNet hyper/part/whole targets must share the part of speech of the source word.
- **`phrasal.json`**: more entries (existing 297 first, ids and content unchanged), every entry has `level`, `fine`, `d`; new ones come from
  LLM annotation (`senses`, `separable`, `particleMeaning` optional) and are placed in `groups`.
- **`placement.json`**: items have `fine`, `d` (≥ 40 per fine level, 3 distractors), `pseudo` ≥ 200, optional `colloc` and `phrasal`
  arrays of `{id,en,ru,level,fine,d,distractors}`.
- **`lessons/index.<hash>.json`** `{ grammar:[{id,n,title,subtitle,levels,group,summary,file,practice,exercises}], speaking:[{id,n,title,subtitle,levels,file}], order }`
  plus one file per lesson (`lessons/grammar-<id>`, `practice-<id>`, `speaking-<id>`), written by `pipeline/src/lessons.js` from `content/**`.
- **`ids.lock.json`**: flat `lemma → id` (sorted) followed by the sections `"@colloc"` and `"@phrasal"` (`text → id`).
- **LLM data.** Work lists `pipeline/agent-data/requests/<kind>-<NNN>.json` (`{kind, instructions, items}`), answers in
  `pipeline/agent-data/results/<same name>` (checked by `pipeline/src/agent-check.js`); builds work with none, some or all answers.

### 2.9 Server seed
`pipeline/out/words.ndjson` — one JSON per line: level-list fields + details merged
(`{id,en,level,pos,ru,ipa,rank,topic,audio,ex,details:{...}}`). `server/scripts/seed-words.js` loads it.

## 3. Client state contract (web)

Storage: IndexedDB database `wordroom` (via `idb-keyval` custom store), object store `kv`.
In-memory signals mirror it; writes are debounced (300 ms) and flushed on `visibilitychange`.

### 3.1 Progress item (key `p:<collection>:<itemId>`; collection ∈ `words | phrasal | images | custom`)
```js
{
  c: 'words', id: 'A1:you',
  status: 'new' | 'learning' | 'review' | 'known' | 'paused',
  card: null | {            // FSRS card state (ts-fsrs Card, dates as ISO strings)
    due, stability, difficulty, elapsed_days, scheduled_days, learning_steps, reps, lapses, state, last_review
  },
  fav: false, hard: false,  // favourite / marked difficult
  notes: { association:'', memory:'', personalExample:'', source:'' },
  lists: { collocations:[], synonyms:[], antonyms:[], family:[] },  // learner's own additions
  registers: [], tags: [],
  firstSeen: 'YYYY-MM-DD' | null,
  updatedAt: 1733560000000  // ms, client clock; used for last-writer-wins sync
}
```
Custom words (`p:custom:<uuid>`) additionally carry `{ en, ru, pos, example, kind: 'word'|'phrasal' }`.

### 3.2 Other keys
- `settings` — `{ name, theme:'system'|'light'|'dark', look?:{style,color,layout,size,width,motion}, level:'A1'.., dailyNew:10, dailyReviews:50, deCount?,
  retention:0.9, direction:'en-ru'|'ru-en'|'mixed', voice:'heart'|'bella'|'device:<name>', rate:1,
  autoplay:true, music:{track,volume}, onboardingDone:false, placement:null|{level,vocab,date,scores},
  exam:null|{id,date:'YYYY-MM-DD'|null}, guestNote?:true,
  updatedAt }`
- `reviews` — append-only array of `{ k: '<collection>:<id>', r: 1..4, t: ms, mode:'card'|'choice'|'type'|'listen'|'sentence', ms: elapsedMs }`, kept to the last 20 000 locally; synced to server.
- `daily` — `{ date:'YYYY-MM-DD', newDone, reviewsDone, minutes, goalMet, lessonDone, streak, lastActiveDate }`. `goalMet`: the day counts for the streak (10 reviews, a lesson, a grammar step, an exam set). `lessonDone`: the daily lesson was finished, only this ends the plan of the day. `grammar`, `exam`: steps and sets finished today («После слов» on «Сегодня»).
- `theory.exams` — see `web/src/views/exams/progress.js`: mistakes of full tests are kept as `test:<test>:<item>`; a corrected mistake is asked once more after three days.
- A wrong answer in practice on a card that is not due yet is rated «Again» once a day; right answers there never move the schedule.
- `focus` — dashboard notes and timer prefs (from old `wordroom-dashboard-v1`).
- `sync` — `{ cursor: <server rev>, lastSync: ms, pending: [...keys] }`.
- `auth` — `{ token, user:{id,email,name,telegram} }` (token only used as Bearer when cookies are unavailable, e.g. Telegram).

### 3.3 Migration from the old site (runs once, idempotent)
Reads old localStorage keys (`wordroom-progress-v1`, `wordroom-phrasal-progress-v1`,
`wordroom-image-progress-v1`, `wordroom-classic-plan-v1`, `wordroom-dashboard-v1`,
`wordroom-speech-v1`, `wordroom-focus-music-v1`, `wordroom-theme`) and converts them into the new
keys. Old keys are **left untouched** (never deleted). Old memory `{successes, interval, lapses,
lastReview}` + `due` → FSRS card with `stability≈interval`, `reps=successes`, `lapses`, `due`,
`state=Review` (or `Learning` if successes==0). `mastered`/status known → status `known`.
Sets `migratedFromV1: true` in settings.

## 4. Learning method (web/src/lib/srs.js, web/src/lib/session.js)

- Scheduler: **FSRS** via `ts-fsrs`, desired retention from settings (default 0.90), maximum interval 365 days, fuzz on.
- Ratings: 1 Снова, 2 Трудно, 3 Хорошо, 4 Легко. Exercises map automatically: wrong → 1; right with a hint or after a retry → 2; right → 3; right and fast on a mature card (stability > 21 d, answer < 4 s) → 4. Flashcards let the learner pick 1–4 themselves.
- A **daily session** = due reviews (most overdue / lowest retrievability first, up to `dailyReviews`, 1000 = no limit) + new words up to `dailyNew`. There is no time setting: the minutes on the page are an estimate from the learner's own pace, they never change the numbers (`limitsOf`, `planDay` in `lib/daily-plan.js`; old profiles: `dailyReviewMax`). New words come from the learner's level, in level order, skipping known.
- New word flow (in-session): introduce (card with audio, translation, example, definition) → "Уже знаю" (status known, no scheduling) or learn → recognition (choose translation, 4 options) → listening (hear, choose word) → recall (type the English word from Russian). A failed step re-queues the word 3–5 cards later. When all steps pass, first FSRS review = Good.
- Review exercise choice by card stability: < 3 d recognition or listening; 3–21 d recall typing or sentence gap; > 21 d mixed incl. listening dictation.
- Leeches: lapses ≥ 6 → auto-flag `hard` (+ `hardAuto`), shown in "Трудные"; the automatic flag goes away at stability > 21 d. A mistake leaves "Трудные" after two confident answers in a row (`openMistakes`, web/src/lib/training.js).
- Wrong options: for a word met before, up to two sound-alikes of its entry (`soundalike`) come first; no homophones by ear, no shared translation.
- «Разбор ошибок» in the daily practice takes the due checks of the grammar route (`path/RouteChecks.jsx`); without a route it uses the short drills.
- Interleaving: never two consecutive cards of the same word; mix exercise types.
- Streak: a day counts when the learner finishes the daily goal (or at least 10 reviews).
- All answer checking uses `normalize()` (NFC, lowercase, ё→е, curly quotes → straight, collapse spaces, trim, strip trailing punctuation) and accepts any `;`/`,`-separated alternative, and for EN answers also British/American spelling variants when the data has them.

## 5. Server API (server/) — base path `/api`

Auth: session token (32 random bytes, base64url). Stored hashed (sha256) in `sessions`.
Accepted from cookie `wr_session` (httpOnly, Secure in prod, SameSite=Lax) **or** `Authorization: Bearer <token>`.
All bodies JSON. Errors: `{ error: { code, message } }` with proper HTTP status; messages in Russian.

| Method | Path | Body / query | Result |
|---|---|---|---|
| GET | /api/health | – | `{ok:true, db:true, version}` |
| POST | /api/auth/register | `{email,password,name}` | `{user, token}` + cookie |
| POST | /api/auth/login | `{email,password}` | `{user, token}` + cookie |
| POST | /api/auth/logout | – | `{ok:true}` |
| GET | /api/auth/me | – | `{user}` or 401 |
| POST | /api/auth/telegram | `{initData}` | `{user, token}` (validates Telegram WebApp initData HMAC with BOT_TOKEN, auth_date ≤ 24 h) |
| POST | /api/auth/password | `{currentPassword,newPassword}` | `{ok:true}` |
| POST | /api/auth/reset/request | `{email}` | `{ok:true}` (always; logs reset link in dev, mails if SMTP set) |
| POST | /api/auth/reset/confirm | `{token,newPassword}` | `{ok:true}` |
| PATCH | /api/me | `{name?}` | `{user}` |
| DELETE | /api/me | `{password?}` | `{ok:true}` (deletes user and all data) |
| GET | /api/sync | `?since=<rev>` | `{rev, items:[{key,value,updatedAt,deleted}], reviews:[...]}` |
| POST | /api/sync | `{since, items:[{key,value,updatedAt,deleted}], reviews:[{k,r,t,mode,ms}]}` | `{rev, items:[changed on server since 'since' excluding the ones just sent and won], reviews:[...since]}` |
| GET | /api/words/search | `?q=&limit=20` | `{rows:[{id,en,ru,level,pos}]}` (pg_trgm, en + ru) |
| GET | /api/words/:id | – | full word incl. details |
| GET | /api/stats | – | `{streak, reviewsByDay:[...], known, learning}` for the signed-in user |

Sync semantics: per key last-writer-wins on `updatedAt` (client ms); server assigns a monotonically
increasing `rev` (bigserial) on every accepted write; `since` is the last rev the client saw.
Keys synced: `p:*`, `settings`, `daily`, `focus`. Reviews are append-only (dedupe by `(user, k, t)`).

## 6. Database (PostgreSQL 18) — `server/migrations/*.sql`, applied in order by `server/scripts/migrate.js`

- `users(id bigserial pk, email citext unique null, password_hash text null, name text, telegram_id bigint unique null, telegram_username text, created_at, updated_at)`
- `sessions(id bigserial pk, user_id fk cascade, token_hash bytea unique, created_at, expires_at, user_agent text, last_seen_at)`
- `password_resets(token_hash bytea pk, user_id fk cascade, expires_at, used_at)`
- `kv(user_id fk cascade, key text, value jsonb, updated_at bigint /*client ms*/, deleted bool, rev bigint, primary key(user_id,key))` + index `(user_id, rev)`; global sequence `kv_rev_seq`
- `reviews(user_id fk cascade, k text, r smallint, t bigint, mode text, ms int, primary key(user_id,k,t))`
- `words(id text pk, en text, level text, pos text, ru text, ipa text, rank int, topic text, audio text, ex text, details jsonb)` + GIN trigram indexes on `en` and `ru`
- `schema_migrations(version text pk, applied_at)`

## 7. Telegram Mini App

- The same web build. `web/src/lib/telegram.js` activates when `window.Telegram?.WebApp?.initData`
  is non-empty (the page includes `https://telegram.org/js/telegram-web-app.js` lazily only when the
  URL has `tgWebAppData`/`tgWebAppVersion` in the hash or `?tg=1`).
- On activation: `ready()`, `expand()`, apply `themeParams` to CSS tokens, use Telegram `BackButton`
  for in-app back navigation, haptic feedback on answers, then `POST /api/auth/telegram` with
  `initData` and keep the returned token (Bearer).
- `server/src/bot.js` (optional, runs when `TELEGRAM_BOT_TOKEN` is set): long-polling bot answering
  `/start` with a "Открыть Wordroom" WebApp button and setting the chat menu button to `PUBLIC_URL`.

## 8. Offline / PWA

- `vite-plugin-pwa` (injectManifest or generateSW): precache app shell (JS/CSS/fonts/icons, `data/manifest.json`, `data/levels/A1*.json`, `data/levels/A2*.json`, `data/placement*.json`).
- Runtime caching: `data/**` CacheFirst (hashed names), `audio/**` CacheFirst with expiration (max 3 000 entries), `photos/**` CacheFirst, `music/**` CacheFirst (only after first play), `/api/**` NetworkOnly.
- Settings → "Офлайн-режим": download a level (its level file + its detail chunks + audio clips) with a progress bar; show storage used (`navigator.storage.estimate()`), request `navigator.storage.persist()`.
- App shows an offline badge and queues sync until online.
- Update flow: when a new service worker is waiting, show a non-blocking "Доступно обновление — Обновить" toast.

## 9. Performance budgets

- First load (home, cold cache, gz): JS ≤ 120 KB, CSS ≤ 30 KB, fonts ≤ 120 KB, data ≤ 150 KB.
- Opening a study session for one level: ≤ 400 KB transferred.
- Graph: loaded only on the Map page; renders ≥ 30 fps with 20k nodes (WebGL, precomputed layout).
- Library search over all words: lazy `search.json`, search in a Web Worker or with a prebuilt prefix index; results ≤ 50 ms per keystroke.
- Routes are code-split (dynamic `import()` per view).

## 10. Testing

- `web`: Vitest unit tests for `normalize`, `srs`, `session` builder, migration, placement scoring, details chunk lookup.
- `server`: `node --test` integration tests against database `wordroom_test` (created by the test setup with the superuser password file; skipped with a clear message if Postgres is not reachable).
- `pipeline`: validation step (`npm run validate -w pipeline`) asserting every contract above (ids stable for all 4 058 legacy words, no empty `ru`, every search row resolves to a level row and a detail chunk, manifest files exist, sizes within budget).
- CI (`.github/workflows/ci.yml`): web tests + build, pipeline validate (on committed data), server tests with a Postgres service container.

## 11. Implementation notes (deltas found while building)

- Sync (§3.2/§5): local `sync` key is `{ cursor, lastSync, pending, tombstones, reviewQueue: ['<k>|<t>'], syncedUser, newAccount }`.
  The first sync of an account pulls before it pushes and keeps the server's `settings`/`daily`/`focus`
  (`onboardingDone` is OR-ed, daily counters take the max). Equal `updatedAt` → the server wins.
  Responses carry `more` (keep pulling) and `accepted`; stats take a `tz` offset; register returns 201.
- Practice (§4): practice answers never enrol never-studied words (both successes and mistakes are logged for retention and recovery); "Снова" on a
  not-due card moves it to due now without a lapse.
- Offline (§8): downloads live in caches `wr-offline-data` / `wr-offline-audio` (no expiry), fetched with
  `?dl=1`; a downloaded level records `{version, data:[urls]}` and offers an update after a data rebuild;
  `search.json` and `audio.json` come with the first level; music is cached after the first play; the
  Telegram SDK is cached StaleWhileRevalidate (`wr-telegram`). The inline theme boot script lives in
  `public/theme-boot.js` so CSP `script-src 'self'` covers it.
- Telegram theme (DESIGN §2): `--bg` ← secondary_bg_color, `--surface` ← section_bg_color, `--ink` ← text_color;
  hint/button colours are used only when they keep 4.5:1 (text) / 3:1 (controls) contrast.
- Graph (§2.7): layout is two-level — Louvain communities laid out as islands, islands placed by
  ForceAtlas2 on the community graph, isolated words on an outer ring by topic (`pipeline/src/lib/graph.js`).
- Reading library: `content/reading/README.md`, `node pipeline/src/reading.js check | blind | compare` (without arguments
  it publishes `reading/<level>.json` + an index, manifest key `reading`). The page keeps the last result of a text in
  `theory.reading` (`views/reading/results.js`), joined between devices like the exam results.
- Exam tasks: `content/exams/README.md`. The CT bank is written in parts (`pipeline/agent-data/ct-bank`), checked and
  solved blind (`pipeline/src/exam-bank.js check | blind | compare`); `build` makes the full variants 4–11 out of
  parts 5–6 and puts only the unused tasks into the training. IELTS diagrams are data (`chart`), drawn by
  `views/exams/ExamChart.jsx`; `node pipeline/src/exams.js check` validates them.
- Open follow-ups: `search.json` lacks `rank`/`ipa`; levels over ~2 000 words (C2) could be split into parts
  to keep a C2 session under the 400 KB budget; a "merge or start clean" prompt when a different account
  signs in on a device that holds another account's data.
- Identities (server/src/routes/identity.js, google.js, migration 004): an account is created only with a
  proven address — sign-up is `register/start` (6-digit code by mail, 15 min, 5 attempts, 1/min and 5/h per
  address) then `register` with the code. Telegram on the site works through the bot: the site makes a request
  (`t.me/<bot>?start=login_<id>` or `link_<id>`), the bot answers with a code bound to that Telegram user, the
  learner types it on the site. Linking proves both identities, so a Telegram-only account (Mini App) is merged
  into the email account (kv last-writer-wins with fresh revs, reviews deduplicated); adding an email that has
  its own account merges the other way. Google: OIDC code flow + PKCE, cookie session, back to
  `#/account?google=…`; a Google-verified address takes over an account whose email was never verified.
