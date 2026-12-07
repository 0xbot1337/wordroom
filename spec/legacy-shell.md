# Wordroom (classic): functional spec of the home page and app shell, ready for the Preact rewrite

Root: `C:/Users/PC/Desktop/wordroom/wordroom-main`. Live site: `docs/`. I changed no project files.

- **Files read:** `docs/index.html` (byte-identical to `dashboard.html`, confirmed with `cmp`), `dashboard.js`, `daily-plan.js`, `daily-plan.css`, `home-progress.js`, `study-bridge.js`, `study-loader.js`, `interactions.js/.css`, `music-player.js`, `theme.js`, `sources.html`, `source-dashboard.css`, `memory-method.js`, both check scripts, `README.md`, `AGENTS.md` and `.github/workflows/*`.
- **`app.js`:** I read only the parts the plan and storage depend on.
- **Checks today:** both check scripts pass, run with `C:/Users/PC/tools/node/node.exe` from the root, about 5.6 s. Output: `missingContexts:1`, `queueCases:12`, `translationCases:6`, `retrievalCases:3`, `memoryChecks:24`.

---

## 0. Script load order and globals (shell contract)

`index.html` loads deferred scripts in this order:
1. `dashboard.js`
2. `music-player.js`
3. `home-index.js`
4. `memory-method.js`
5. `daily-plan.js`
6. `home-progress.js`
7. `study-loader.js`
8. `study-bridge.js`
9. `interactions.js`

CSS: inline `<style>`, then `study.css`, `interactions.css`, `daily-plan.css`.

When study is first opened, `study-loader.js` lazy-loads the study code.
- In parallel: `vocabulary.js` (1.07 MB), `phrasal.js`, `lexicon.js` (3.85 MB), `phrase-notes.js`, `image-materials.js` (1.7 MB), `audio-manifest.js` (419 KB).
- Then `speech.js`, then `app.js?v=38`.
- About 7.3 MB of JS in total.
- On failure: "Не удалось загрузить учебные материалы. Проверь соединение и попробуй ещё раз." with a «Попробовать ещё раз» button. A failed script is removed so it can be retried.

Globals:

| Global | Contents |
|---|---|
| `WORDROOM_HOME_INDEX` | `{strings[], rows:{words,phrasal,images}, scopes}` |
| `WORDROOM_MEMORY` | `{intervals:[1,3,7,14,30], day, after, eligible, schedule}` |
| `WORDROOM_PLAN` | `{key, keys, choices, names, titles, date, status, save, configure, batch, summary, candidates, reviewPool, complete, introduce, translationIds, translationSummary, settings(), reload(), render}` |
| `WORDROOM_HOME_PROGRESS` | `{summary(overrides), scopes(name), configureDaily(name,{limit,level,dailyTag}) /*no UI uses it*/}`. Also set as `WORDROOM_STUDY` until `app.js` loads. |
| `WORDROOM_STUDY` (after app.js) | `{openPlan({kind,collection}), closePlan(), summary(), state(), scopes(), open({collection,view,scope,action}), configureDaily()}` |
| `WORDROOM_DASHBOARD_BRIDGE` | `{open(collection='words', view='home', scope, action, push=true), startPlan(kind,collection,push), openReviewPool(collection,push), home()}` |
| `WORDROOM_HOME` | stub `{setWords(){},complete(){}}` (dead) |

Window events:

| Event | Fired when | Who listens |
|---|---|---|
| `wordroom:progress` | any progress write | daily-plan, bridge |
| `wordroom:plan-change` | plan save | daily-plan, bridge |
| `wordroom:study-render` | app render; `detail` = `studyState` | bridge |
| `wordroom:home-render` | collections re-render | bridge repaints card progress |
| `storage` | another tab writes | daily-plan reloads on plan and progress keys; bridge refreshes on progress keys |

### Home index data (`home-index.js`)

| Collection | Rows | Row format | Details |
|---|---|---|---|
| words | 4058 | `[id, levelStrIdx, groupIdxs[], tagIdxs[]]` | Levels A1 1058, A2 900, B1 1100, B2 1000. Ids look like `A1:you`. Order = level, then frequency. Groups are always empty; 168 rows have tags. |
| phrasal | 297 | same | Ids look like `pv-give-up`. Groups are `p:UP`, `v:GIVE` and so on. |
| images | 1771 | same | Ids look like `image:<hash>`. Groups are deck ids such as `photo:45`; tags are categories. |

Scope labels:
- **words:** `A1-A2` «A1–A2», `B1`, `B2`, `all` «Все уровни», `custom` «Мои слова».
- **phrasal:** `all` «Все глаголы», `custom` «Мои глаголы», 13 particle groups and 21 verb groups.
- **images:** `all` «Все материалы», `custom`, 15 `category:*` scopes and 22 `photo:*` decks.

### Hash routing (`study-bridge.js`)

- Routes:
  - `#home`
  - `#study/{words|phrasal|images}/{home|cards|tests|spelling|sentences|library|favorites|difficult}`
  - `#plan/{new|review}/{collection}`
  - `#review-pool/{collection}`
  - Anything else opens home.
- Uses `pushState`/`replaceState`, and listens to `popstate` and `hashchange`.
- `showHome()`:
  - closes any plan and stops speech;
  - closes open dialogs inside `#learning-space`;
  - removes `.app.is-studying`, hides `#learning-space`, shows `#workspace`;
  - marks the rail «Главная» active (`aria-current=page`), refreshes stats, scrolls to top instantly.
- `open()`:
  - hides the workspace and shows `#learning-space` with `.is-studying`;
  - shows «Открываем занятие…» / «Загружаем слова и примеры для практики.» while loading;
  - guards against stale requests with `openRequest`.
- The skip link «К занятиям» focuses `#main` while studying, otherwise `#workspace`.
- These all call `showHome()` with `preventDefault`: the logo link `<a href=dashboard.html>`, `#home-button`, and `[data-nav=home]`.
- `#trainer-link` «Все режимы практики →» has href `#study/{current}/home` and is intercepted to call `open(currentCollection,'home')`.

---

## 1. Layout and visual system (current)

**Grid**
- ≥1101px: columns `128px | 1fr | 350px` (380px at ≥1500×850). Rows: topbar 64, headline 112, content.
- Layout: topbar spans the full width; the headline spans the full width; rail, workspace and side column (focus + notes) share the content row.
- At ≥1101 the side column and rail are sticky (`top:20px`).
- 801–1100:
  - two columns (main + 310 side);
  - rail and back button hidden; a `.mobile-nav` appears in the headline with only Заметки and Настройки;
  - collections and plan grids become horizontal scroll-snap rows.
- ≤800: single flex column; focus and notes sit side by side in a 2-column grid.
- ≤520: everything stacks; the music volume control is hidden; «Моя заметка» becomes an icon-only button.
- ≤360: further shrinking.
- Several height-based breakpoints compress spacing.

**Tokens**

| Token | Light | Dark |
|---|---|---|
| `--bg` | `#edf0f5` | `#08162d` |
| `--ink` | `#101f3d` | `#edf4ff` |
| `--mute` | `#75829a` | `#a5bad8` |
| `--accent` | `#0048BA` | (not overridden) |
| `--accent2` | `#427ade` | — |
| `--tint` | `#d8e7ff` | — |
| `--white` (card) | `#fff` | `#112a50` |
| `--line` | `#d4dce8` | `#28466e` |
| `--dark` | `#061b4a` | `#061127` |

- Focus panel: light blue `#d8e7ff` with radial gradients, in both themes.
- Notes panel: navy `#061b4a`, inner blocks `#0b2a63`.
- Fonts: Manrope 400–800 for body, Outfit for display and numbers. Both come from Google Fonts with the async `media=print` trick.
- Easing: `--out cubic-bezier(.16,1,.3,1)`, `--spring cubic-bezier(.34,1.56,.64,1)`.
- `.enter` rise animations with staggered delays; `prefers-reduced-motion` disables animations.
- Deck cards use a CSS-mask "notch" in the top-right corner, where a round corner button sits.

**Inline SVG sprite icons:** `arrow, back, plus, close, home, book, calendar, chart, settings, bell, sun, moon, search, sort, cards, pen, check, chevron, play, pause, reset, clock, target, lines, link, image, star, save, trash, headphones, prev, next, volume, muted`.

**Meta**
- Title: «Wordroom — моё пространство английского».
- Description: «Wordroom — твоё личное пространство для изучения английского. План, таймер фокуса и заметки в одном месте.»
- `theme-color` is `#edf0f5`, or `#08162d` in dark.
- `<html lang=ru data-theme=light>`.
- noscript: «Включи JavaScript для таймера, заметок и настройки плана.»

---

## 2. Header and topbar

Contents, left to right:
- **Logo:** an SVG ring with a blue core. It rotates 180° on hover and links home.
- **"Schedule" pill:** the music player, dark `#061b4a`, `aria-label` «Музыкальный плеер для фокуса». The label «Мой фокус» is visible only at ≥1500×850.
- **`.top-tools`:**
  - theme toggle `#theme-button`;
  - «Что нового» `#notifications-button` (bell plus a blue `#notification-dot`);
  - avatar `#profile-button`, showing initials or «ME», with a green status dot purely for decoration.

**Headline row**
- Back button `#home-button` «Вернуться к началу». It is hidden at ≤1100.
- Eyebrow `#greeting`: «Твоё пространство английского», or «{name}, это твоё пространство» when a name is set.
- H1 wordmark «W◉RDROOM.» with `aria-label` Wordroom. The O is a spinning vinyl disc `#wordmark-disc` that spins (`.running`) while music plays or the focus timer runs.
- Button `#new-button` «+ Моя заметка» opens the notes dialog.
- Stats strip.
- Mobile nav (notes and settings).

---

## 3. Music player (`music-player.js`)

Tracks come from `<script id="focus-tracks" type="application/json">`. Every wave array has 96 values in 0..1.

| id | title | genre | bpm | duration (s) | src |
|---|---|---|---|---|---|
| quiet | Тихий фокус | Эмбиент | 64 | 120 | music/quiet.mp3 (1.44 MB) |
| steady | Ровный ритм | Мягкий бит | 72 | 106.667 | music/steady.mp3 |
| deep | Глубокая работа | Электроника | 84 | 91.429 | music/deep.mp3 |
| evening | Вечерний поток | Пиано | 68 | 112.941 | music/evening.mp3 |

**Storage:** `wordroom-focus-music-v1` = `{track:id, volume:0..1}`. Default: the first track, volume 0.45.

**UI**
- `<select id=music-select>` holds the titles. Under it, `#music-genre` shows «{genre} · без слов».
- Prev and next buttons wrap around.
- Play/pause: white round button; `aria-label` «Включить музыку» or «Пауза музыки».
- Waveform: SVG `viewBox 0 0 480 32`. Each bar is `x=i*5`, `w=2.6`, `h=max(3, v*29)`, vertically centred. A clipPath rect of width `pct*4.8` paints the played part white.
- Seeking: an invisible `<input type=range 0..100 step .1>` laid over the waveform, with `aria-valuetext` «m:ss из m:ss».
- Time readout: «m:ss / m:ss». At ≤520 only the current time shows.
- Mute button keeps the volume before muting and restores it; label «Выключить звук» / «Включить звук». Volume range 0..1, step .05.
- Live status `#music-status` (sr-only, `role=status`):
  - «Сейчас играет: {title}»
  - «Музыка на паузе»
  - «Включаем музыку…»
  - «Не удалось включить трек. Нажми воспроизведение ещё раз.»
  - «Не удалось прочитать трек. Попробуй следующий.»

**Behaviour**
- `<audio preload=none>`; `src` is set lazily on first play or seek.
- Changing the track (select, prev or next) keeps playing if music was playing.
- `ended` moves to the next track and autoplays, looping the playlist forever.
- Seeking uses the static `duration` from the JSON, not `audio.duration`.
- A request serial number prevents races.
- Toggles `.is-playing` on the player and the disc `data-music-playing`.
- Re-renders on `visibilitychange`.

---

## 4. Theme toggle

- **State:** `wordroom-dashboard-v1.theme`, mirrored to the `wordroom-theme` key on every load and every toggle.
- **First load:** if the dashboard state has no theme, it falls back to `wordroom-theme`, then to `light`.
- **Applying:** sets `html[data-theme]`, swaps the icon (moon in light, sun in dark), sets `aria-label` («Включить тёмную тему» / «Включить светлую тему») and updates `meta theme-color`.
- **Storage failure toast:** «Тема изменена. Браузер не разрешает сохранить настройки.»
- **`sources.html` uses a different script, `theme.js`:**
  - it is synchronous in `<head>`;
  - it reads `wordroom-theme` and **defaults to DARK**;
  - it uses a different theme-color: `#13121b` / `#f7f6f2`;
  - its button reads «☀ Светлая тема» / «☾ Тёмная тема».

---

## 5. «Что нового» dialog

- Opened by the bell. On open it sets `state.seenIntro=true`, hides the dot and saves.
- The dot is hidden whenever `seenIntro` is true. This is a boolean, not versioned, so a new announcement can never re-show the dot.
- Content, in the generic `#info-dialog`:
  - Title «С возвращением».
  - Item 1 (home icon): «Твоё новое пространство английского» / «Главная страница, план, фокус и заметки в одном месте.»
  - Item 2 (book icon): «Всё для твоего английского» / «Карточки, тесты, spelling, предложения и словарь доступны в новом пространстве.»
  - Button «Хорошо».
- Dead "about" info, `data-nav=about`, has no trigger in the markup:
  - title «Твоё место для английского»;
  - text «Wordroom — личное пространство, куда удобно возвращаться каждый день.»;
  - callout «Сначала — пространство» / «Учи слова и фразовые глаголы, проходи тесты, практикуй написание и предложения. Музыка, таймер и заметки всегда рядом.»

---

## 6. Profile and settings dialog (`#settings-dialog`)

- **Opened by:** the avatar, the goal block in the notes panel, rail «Настройки», and mobile-nav settings.
- **Title:** «Мой учебный ритм». Copy: «Небольшой план, к которому легко возвращаться. Настройки относятся к этой главной странице.»
- **Fields:**
  - `name`: «Как к тебе обращаться?»; maxlength 30; placeholder «Твоё имя»; `autocomplete=given-name`.
  - `goal`: textarea «Моя цель»; maxlength 160; placeholder «Например, свободно общаться в путешествиях».
  - `duration`: select «Минут на занятие» with 15 / 25 / 45 «минут».
- **Buttons:** «Закрыть», «Сохранить».
- **On submit:**
  - trims and saves the values;
  - if the duration changed, calls `setDuration`, which stops any running timer and resets it;
  - updates the profile, re-renders the plan, closes the dialog;
  - toast «Твой учебный ритм сохранён.», or «Настройки применены. Браузер не разрешает их сохранить.»
- **`updateProfile()`:**
  - greeting text;
  - avatar = first 2 characters of the name, upper-cased (not first+last initials), or «ME»;
  - `#daily-minutes` = duration;
  - goal text = the saved goal, or the default «Заниматься **регулярно**.\nГоворить **увереннее**.»;
  - saved-note count label.

---

## 7. Stats strip

| id | Value | Label |
|---|---|---|
| `#dashboard-known` | Sum of `summary()[c].known` over the three collections (status `known`, custom words included). Formatted with `ru-RU`. | «слов уже знаешь» |
| `#dashboard-due` | Sum over collections of `WORDROOM_PLAN.candidates('review',c).length`, i.e. learning/review records with `due <= today`. No plan-limit cap. | «к повторению» |
| `#daily-minutes` | `state.duration` from settings, not the timer chip | «минут для себя» |

Stats are refreshed by the bridge on `showHome`, on progress, plan and study-render events, and on storage events.

---

## 8. «Мои разделы» (collections grid)

**Collections are hard-coded in `dashboard.js`:**

| id | Title | Description | Tags | Filter levels | Initial total | Unit |
|---|---|---|---|---|---|---|
| words | Слова | От первых слов до уверенного B2 | A1–A2, B1, B2 | A1-A2, B1, B2 | «4 058» | слов в разделе |
| phrasal | Фразовые глаголы | Больше смысла в каждой связке | Глагол + частица | B1, B2 | «297» | глаголов в разделе |
| images | С картинок | Твои материалы, собранные вместе | 22 подборки, Контекст | personal | «1 771» | слово и выражение |

- Each card has an inline SVG illustration: a blue card with «Aa»; «get»/«up» bubbles; a photo stack.

**Filters** (`#collection-filters`, `role=group`, `aria-pressed`): `all` «Все разделы», `A1-A2`, `B1`, `B2`, `personal` «Мои материалы».
- Matching is `level==='all' || c.levels.includes(level)`.

**Search**
- The magnifier button toggles `.open`, which expands the input from 0 to 155px and sets `aria-expanded`.
- When the input is hidden it has `tabindex=-1`.
- Closing clears the query.
- The query is matched case-insensitively against `title + description + tags`.
- Placeholder «Найти раздел…».

**Sort**
- The button toggles alphabetical order (`localeCompare 'ru'`).
- `aria-label`: «Сортировать по названию» / «Вернуть исходный порядок».
- Toast: «Разделы по алфавиту.» / «Исходный порядок разделов.»

**Count** `#collection-count`: «N раздел / раздела / разделов». The plural rule is wrong beyond 4.

**Empty state:** «Не нашлось разделов. Попробуй другой запрос или фильтр.»

**Card markup**
- Corner arrow button and title button, both with `data-module`, so the same action is reachable twice.
- Description, tags.
- Footer: big total plus unit, and a caption «УЧИТЬ В КОНТЕКСТЕ» with five decorative dots.
- On `wordroom:home-render` the bridge replaces the dots with «{known} выучено» plus `<progress class=deck-progress value=known max=total>`, and replaces the total with the live total (built-in + custom).

**Open:** `bridge.open(id,'home', scope)`. Scope is the current level filter, passed only for words with A1-A2/B1/B2. In `app.js` it sets cards/quiz/library scope; `progress.level` is not persisted.

**Whole-card click:** `interactions.js` makes the whole card click through to `[data-module]`.

---

## 9. «План на сегодня» (`daily-plan.js` plus the plan session in `app.js`)

### 9.1 Storage: `wordroom-classic-plan-v1`

```ts
{ settings:{ new:5|10|20|30|40|50|100 /*def 10*/, review: same /*def 10*/ },
  days:{ 'YYYY-MM-DD':{ new?:{words?:Batch,phrasal?:Batch,images?:Batch}, review?:{...} } } }
// save(): keeps only the last 8 day keys (lexicographic sort), then dispatches 'wordroom:plan-change'
Batch = { date, kind:'new'|'review', collection, entries:Entry[], index:number, step:0..3,
          translation?: { version:1, ids:string[] /*shuffled*/, pairs:{[enId]:ruId}, right:string[][] /*shuffled right column per round*/,
                          round, mistakes, finished:boolean, selected:{side:'en'|'ru',id}|null, feedback:{correct,en,ru}|null } }
Entry = { id, steps:[S0,S1,S2,S3] /*null until done*/, started?:true, skipped?:true, reviewIntroduced?:true,
          choices?:string[] /*frozen test options*/, drafts?:string[] /*typed draft per step*/,
          recall?:{ draft?, revealed?:true, turned?:bool, answer?:{value,correct,hinted} } }
S0 = {value:'again'|'hard'|'master'|'recall', correct, (hinted)} | {skipped:true}
S1..S3 = {value, correct} (quiz answer; a WRONG answer is still truthy, so it counts as done) | {skipped:true}
```

### 9.2 Word selection

- **Status function:**
  ```js
  status(r) = r?.status ?? (r?.mastered ? 'known' : !r ? 'new' : r.stage < 0 ? 'learning' : 'review')
  ```
- **Rows:** `HOME_INDEX.rows[c]` (ids in index order) followed by `progress.custom`.
- **`candidates('new', c)`:** every row with status `new`, in index order.
  - It ignores the user's level (`progress.level`) and `dailyTag`. Words therefore always start at A1 «you, I, the…».
- **`reviewPool(c)`:** rows with status `learning` or `review`, with no date cut-off. This is the «Общий пул повтора».
- **`candidates('review', c)`:** pool records with `due <= today`, sorted by `due` ascending (stable, ties keep index order).
- **`batch(kind, c, create)`:**
  1. Get or create `days[today][kind][c]`.
  2. Any entry that is not started, has no steps, and is no longer a candidate becomes `skipped`.
  3. If there are more entries than the limit, keep the first `max(limit, number of started/stepped/skipped entries)`.
  4. Top up to the limit with unused candidates, adding entries shaped `{id, steps:[null×4]}`.
  5. Clamp the index, call `introduce()`, save.
- **The limit applies per collection and per kind**, so the most new words in one day is 3 × limit.
- **`introduce(newBatch)`:** for entries that are started or stepped, not skipped, not yet `reviewIntroduced`, and whose status is not known/paused, write the progress record:
  ```js
  {...prev, first: prev.first || today, introduced: true,
   status: was 'new' ? 'learning' : prev,
   stage: prev.stage ?? -1,
   due: prev.due || tomorrow,
   reviewReason: prev.reviewReason || 'introduced'}
  ```
  It then sets `reviewIntroduced`, writes the progress key and dispatches `wordroom:progress`.
  - It also runs once on module load for today's new batches; this is the legacy migration.
- **`complete(e)`** = `e.skipped || all 4 steps truthy`.
- **`summary(kind, c)`** returns:
  - `additional` = `min(limit − entries.length, unused candidates)`;
  - `total` = `entries.length + additional`;
  - `done` = entries that are complete, known/paused, or not started and no longer eligible;
  - `remaining` = `total − done`;
  - `available` = number of candidates;
  - `future` (review only) = pool records with `due > today`;
  - `limit`;
  - `translation` = `{total, done, remaining, complete}`;
  - `translationPending` = `!remaining && !translation.complete`.
- **`translationIds`:** entries that are in rows, not skipped, started or stepped, and not known/paused.
- **Translation complete:** there are no ids, or `finished && every id is paired`.

### 9.3 Home render (`#daily-plan-groups`, header «План на сегодня» plus a date such as «7 декабря»)

**1. Guide box** (`.memory-method-guide`)
- Label «Как заниматься», heading «Вспомнить. Применить. Вернуться позже.»
- Numbered list:
  1. «**Начни с повтора.** На сегодня подошло записей: N.» (or «Сегодня обязательных повторов пока нет.») «Вспомни английский ответ до открытия карточки.»
  2. «**Добавляй понемногу.** Начни с 5–10 новых слов или фраз всего за день. Не обязательно проходить все три подборки.»
  3. «**Запоминай в связке.** Прочитай сочетание и контекст, сохрани свой пример, затем пройди упражнения.»
- Footer: «После верного ответа по памяти в другой день: **1 · 3 · 7 · 14 · 30 дней** до следующего повтора. Ошибка возвращает слово на сегодня. Открытый заранее ответ и упражнения сразу после карточки не увеличивают интервал. «Повторить» всегда назначает завтра.»

**2. Two groups**, each with a limit select labelled «В каждой подборке» offering [5,10,20,30,40,50,100]. Changing it calls `configure()`, which saves and re-renders.

| | «Новые» | «Повтор» |
|---|---|---|
| Kicker | «Знакомство и закрепление» | «Вернуться к изученному» |
| Help | «Только ещё не изучавшиеся записи. Лимит N действует отдельно для каждой подборки: до 3N записей, если пройти все три. Без «Знаю» изученное остаётся в общем пуле повтора.» | «Сначала самые ранние назначенные повторы. Правильный английский ответ до открытия карточки увеличивает интервал, если наступил день повторения. «Не знаю» — сегодня. «Повторить» — завтра.» |

**3. Three card buttons per group** (`.daily-plan-card`, `data-plan-kind` / `data-plan-collection`)
- Icon: «Aa», «get up» or «▧».
- Title from `titles[kind][c]`: Новые слова / Новые фразовые глаголы / Новые с картинок / Повтор слов / Повтор фразовых глаголов / Повтор с картинок.
- Amount line: «N к занятию», «Осталась проверка перевода», «N пройдено», or «Нет слов на сегодня».
- Sequence line: «Карточка → тест → spelling → предложение / В конце — сопоставление переводов».
- `<progress value=done max=total>`.
- Footer left: «Пар: x из y», «done из total», «Запланировано позже: N», or «Всё актуально».
- Footer right (action label):
  - «Продолжить» when something remains and the batch was started;
  - «Начать» when something remains and it was not started;
  - «Проверить перевод» when only the translation check is left;
  - «Результат» when everything is finished;
  - «Пока пусто» when there is nothing.
  - It ends with ↗, or ✓ when finished.
- Disabled when `total == 0`. Class `.is-complete` when total > 0, nothing remains, and translation is not pending.

**4. Review group footer: «Общий пул повтора»**
- Copy: «Все изучаемые слова без отметки «Знаю», независимо от даты следующего повторения. Можно открыть весь пул без дневного лимита.»
- Three link buttons «{Name} {size} ↗», disabled when the size is 0.
- Clicking opens `#review-pool/{c}`: free card mode over the whole pool (`action 'review-pool'`: scope `all`, `cardsList` `review`).

**5. Re-render triggers:** `wordroom:progress`, `wordroom:plan-change`, `visibilitychange`, and `storage` (reloads first). Each is throttled with requestAnimationFrame.

### 9.4 Plan session (app.js; must be ported as a pure engine)

**Opening**
- Clicking a card calls `bridge.startPlan(kind,c)`, which runs `open(c,'cards')` and then `api.openPlan({kind,collection})`. The hash becomes `#plan/kind/c`.
- `openPlanSession` calls `batch(kind,c,true)`.
- It jumps to the first entry that is not complete and can still be studied, at that entry's first empty step.
- If every entry is done, the index is set to the entry count, which leads to the translation phase.

**Steps per word** (`planModes`): 0 «Карточка» (cards), 1 «Тест» (tests), 2 «Spelling», 3 «Предложение» (sentences).
- Step 1: the multiple-choice options are frozen in `entry.choices`.
- Step 3: a cloze sentence; the fallback is «The English word for «ru» is “en”.»
- Kicker: «Слово i из n · этап s из 4».
- Step chips are marked done (✓), skipped (—) or active.
- Overall progress = `index*4 + step` out of `entries*4`.
- Buttons «← К плану» and, on step 0, guidance text. Steps 1–3 show nav «← Назад» and a next button:
  - «Далее: тест →» (named after the next step);
  - «Следующее слово →» on step 3;
  - «К проверке перевода →» on the last word.

**Card step, new batch**
- Only a «Знаю» (master) button is shown. There are no rate buttons.
- Guidance: «Сначала вспомни перевод, затем переверни карточку. «Далее: тест» продолжит изучение. «Знаю» исключает слово из занятия.»
- Flipping marks the entry `started` and calls `introduce`: the word gets `due` tomorrow and joins the pool.

**Card step, review batch**
- A recall form «Вспомни по-английски»: the user types the English for the Russian prompt. The card front shows Russian with no pronunciation button.
- Rate buttons «Не знаю» (again) and «Повторить» (hard), plus «Знаю».
- Guidance: «Сначала вспомни английский ответ без подсказки: успешная проверка в другой день увеличивает интервал. «Не знаю» — в конец очереди, «Повторить» — завтра, «Знаю» — исключить.»

**`ratePlan(action)`**
- Calls `saveCard`.
- `master`: the entry becomes skipped and the session moves to the next word.
- `again` in a review batch: step 0 is reset and the entry moves to the end of the queue.
- Otherwise it advances to step 1.

**`movePlan(+1)`**
- Saves the draft and marks the entry started.
- An empty step becomes `{skipped:true}`. On step 0 it becomes the recall answer with `value:'recall'` instead, if one exists.
- Calls `introduce` and advances.

**`movePlan(-1)`**
- Moves to the previous step, or to step 3 of the previous non-skipped word.
- At word 0, step 0, it leaves the plan and goes home.

**Cross-day guard:** if `session.date !== today`, the session is dropped and the user is sent home.

**Translation phase**, after the last word:
- Words are checked in rounds of 5: English on the left in shuffled order, Russian on the right in a different shuffled order.
- Picking:
  - Picking on the same side toggles the selection.
  - Picking on the other side checks the pair. A pair is correct if the ids match, the normalised `ru` matches, or the normalised `en` matches.
  - Correct: `pairs[en]=ru`, `saveCard(en,'correct')`.
  - Wrong: `mistakes++`, `saveCard(en,'again')`, so `due` is today and mistakes go up by 1.
- «Далее» works only when every pair in the round is matched. After the last round it sets `finished`.
- Result screen: «Проверка перевода пройдена»; «Все N пар сопоставлены правильно. Ошибок в процессе: M.»; the skipped-steps count; a `<details>` listing all words.
- Copy:
  - «Сопоставь слова и переводы», «Раунд r из R»
  - «Верно! Пара найдена.»
  - «Эти слова не пара. Попробуй ещё раз.»
  - «Выбери слово и его перевод. Можно начинать с любой колонки.»

### 9.5 `saveCard` and the memory method (progress records)

`saveCard(id, action, fromDaily, {recall, hinted})`:
- Sets `first` (keeps an existing value or uses today), `introduced`, and `stage`; deletes `mastered`.
- `attempts++` on again, hard and correct. `mistakes++` on again.
- `reviewReason` = again or hard; deleted on master.

| Action | Status | Due |
|---|---|---|
| master | known | deleted |
| correct | `new` becomes `learning`, otherwise unchanged | `due ??= tomorrow` |
| again | learning, `stage=-1` | today |
| hard | review, `stage>=0` | tomorrow |

Then `WORDROOM_MEMORY.schedule(prev, action, assessment)` is merged in:

```js
eligible(r, today) = status not in {new, known, paused}   // status: r.status ?? (r.mastered ? 'known' : r ? 'learning' : 'new')
                  && r.due && r.due <= today
                  && (!r.first || r.first < today)
                  && r.memory?.lastReview !== today

again   → {due: today,    memory: {successes: 0, interval: 0, lapses: +1, lastReview: today, outcome: 'again'}}
hard    → {due: today+1,  memory: {successes: 0, interval: 1, lastReview: today, outcome: 'tomorrow'}}
correct → if (!recall || hinted || !eligible) {due: r.due || today+1}
          else interval = [1,3,7,14,30][min(successes, 4)];
               {due: today+interval, memory: {successes: +1, interval, lastReview: today, outcome: 'correct'}}
master  → {}
```

- `memory` always carries `version:1`.
- Recall is counted only for a review-mode card recall, or for spelling outside a plan (`recall: !planSession && view === 'spelling'`).
- A revealed card means `hinted`.

---

## 10. Focus timer (`#focus-panel`)

**Controls**
- Duration chips 15 / 25 / 45 (`aria-pressed`). The initial value is `state.duration`.
- Clicking a different chip: `setDuration`, which stops, resets and clears `sessionDay`, then toasts «Фокус: N минут.». This is not saved to settings.

**Display**
- Title «Только ты и твой английский.»
- Timer «MM:SS» (`role=timer`, `aria-label` «Осталось m минут s секунд»).
- Subtitle «Убери лишнее. Начни с малого.» with a headphones icon.

**Ticking:** deadline-based. `remaining = ceil((deadline − now)/1000)`, checked by `setInterval` every 250 ms and on `visibilitychange`.

**Main button** (`#timer-toggle`), states:
- «Начать фокус» when idle at full time;
- «Пауза» while running; pausing toasts «Таймер на паузе.»;
- «Продолжить» when paused part-way;
- «Ещё один подход» at 0; this resets to the full duration.

**Status label** `#focus-state`:
- «Время для английского» while running;
- «Отличная работа» at 0;
- «Можно выдохнуть» when paused part-way;
- otherwise «Режим фокуса».

**Reset button:** resets to the selected duration and toasts «Таймер сброшен.»

**Progress bar:** `role=progressbar`, width = `(1 − remaining/total) * 100%`. The status dot pulses while running, and the wordmark disc spins.

**Completion**
- `state.days[sessionDay].focusSessions++`, saved to `wordroom-dashboard-v1`.
- `sessionDay` is the day the session started.
- Toast «Время фокуса завершено. Сделай небольшой перерыв.»
- No sound, no notification, nothing persisted across reload, and the session count is never shown.

---

## 11. Notes (`#notes-panel` plus `#notes-dialog`)

**Panel**
- Header «Мои заметки» with an arrow button `#all-notes` that opens the dialog.
- Goal block: «Моя цель» plus `#goal-button`; clicking opens settings.
- Quick note textarea `#quick-note`:
  - label «Мысль на сегодня»; maxlength 2000;
  - placeholder «Что хочется запомнить?\nСлово, ассоциация или маленькая победа…»;
  - counter «n / 2000»;
  - status «Сохраняется на этом устройстве», then «Сохраняем…» while typing, then «Сохранено на этом устройстве» or «Браузер не разрешает сохранить»;
  - saved 350 ms after the last keystroke, and also on `pagehide`.
- Footer «Твоё личное пространство» plus «N заметка/заметки/заметок». The plural rule is the simple 1 / 2–4 / else, so 21 and 22 are wrong.

**Dialog**
- Copy: «Место для своих идей, целей и ассоциаций. Заметки хранятся в этом браузере.»
- Form field «Новая заметка» (required, maxlength 2000, placeholder «Запиши мысль, пока она с тобой…»). Empty input gives the custom validity message «Напиши хотя бы одно слово.»
- «+ Добавить» runs `notes.unshift({text, created: ISO})` (newest first) and toasts «Заметка сохранена.»
- Each saved note has a trash button that deletes it by index, with no confirm or undo, and toasts «Заметка удалена.»
- Empty state: «Пока пусто. Здесь появится твоя первая заметка.»
- On load the list is capped at 500 notes.
- Storage-failure variants: «…Браузер не разрешает её сохранить.» and «…только до закрытия страницы.»

---

## 12. Rail, info dialogs and other shell pieces

**Rail** (≥1101 only), tooltips shown on hover or focus:

| Item | Action |
|---|---|
| Главная | `data-nav=home` |
| Мои разделы | study view home |
| Карточки | study view cards |
| Тесты | study view tests |
| Spelling | study view spelling |
| Предложения | study view sentences |
| Словарь | study view library |
| Мои заметки | `data-nav=notes` |
| Настройки | `data-nav=settings` |

- Study buttons call `open(currentCollection, view)`. The active state follows the study view.

**`[data-nav=home]` and `#home-button`:**
- `dashboard.js` scrolls to the top and toasts «Ты на главной. План на сегодня.»
- The bridge also calls `showHome()`. Both fire, and `showHome` runs twice for the rail button.

**Dialogs**
- All dialogs are native `<dialog>` with `showModal`.
- `[data-close]` buttons close them.
- Clicking the backdrop (outside the dialog's bounding rect) closes them.
- Escape closes them natively.

**Toast:** a single `#toast` (`role=status`), shown for 3 s.

**Dead markup and code**
- `#date-dialog` «Мой учебный день» (date input; buttons «Сегодня» / «Следующий день» / «Открыть план»): no JS, no trigger.
- `#status-menu` and `closeMenu()` no-op.
- `.plan-card` / `.status-button` / `.featured` CSS.
- `plan-calendar` CSS.
- `viewedDate`, `planFilter`, `state.words`.
- `trainerURL`: on `file:` it points to the external `https://wordroom-english-a1-b2.profoundsesame4.chatgpt.site/`; the bridge overrides it.

**Footer:** «Понемногу каждый день — и английский становится своим.» plus «Все режимы практики →».

**Learning-space shell** (same page, hidden on home)
- Toolbar:
  - collection tabs Слова / Фразовые глаголы / С картинок (`aria-pressed`);
  - «Озвучка» button opening the voice dialog;
  - voice dialog contents: voice select with optgroups «Нейроголоса Wordroom» (Heart, Bella) and «Голоса устройства»; rate select 0.75 / 0.85 / 1 / 1.1 / 1.25; sample «I practise English every day…» with its Russian; «Послушать пример» / «Стоп»; note «…сохраняются для всех разделов на этом устройстве».
- Practice nav: Обзор, Карточки, Тесты, Spelling, Предложения, Словарь, Избранное, Трудные.
- Progress strip «N слов выучено».
- `#main`: prev/next section arrows, breadcrumb «Слова / Обзор», date; then `#content`, `#notice`, `#word-dialog`.

---

## 13. Keyboard and `interactions.js` behaviour

- **No global shortcuts on home.** There is no `/` for search and Escape does not close search.
- **Space** flips the card in study view `cards`. This works only when learning space is visible, no word or voice dialog is open, and focus is not on a button, input, select, link or textarea. It lives in `app.js`.
- **Whole-card click-through** (`interactions.js`):

  | Card | Clicks through to |
  |---|---|
  | `.deck-card` | `[data-module]` |
  | `.plan-card` | `[data-start-task]` (dead selectors) |
  | `.image-deck` | `[data-action=open-deck]` |
  | `.word-row` | `[data-action=word-details]` |
  | `.hero` | `[data-action=daily]` or `[data-action=open-library]` |
  | `.notes-panel` | `#all-notes` |

  - The click is ignored when:
    - the target is interactive;
    - the click is not the primary button, or the event is `defaultPrevented`;
    - the pointer moved more than 8 px within 3 s (a drag);
    - text is selected;
    - the target button is disabled.
  - Cards that route get `[data-card-route]`, which sets the pointer cursor.
- **Hover marking**
  - Surfaces (cards, `.music-player`, study hero and rows) and controls get `data-surface-tone` / `data-control-tone` = `blue` or `light`.
  - In CSS the tone value is effectively unused. Hover gives a 1 px outline plus a 10 px glow using `--hover-edge`: `rgba(0,72,186,.58)` in light, white `.6` in dark.
  - A surface does not glow while a child control is hovered (`:has`).
  - Focus-visible ring: 2 px.
- **MutationObserver** on the whole document (`childList`, plus attributes `class`, `aria-pressed`, `aria-current`, `data-theme`) re-scans every selector once per animation frame after any mutation.

---

## 14. Sources page (`sources.html`): every attribution to keep

Page details:
- Title «Источники — Wordroom».
- Back link «← В моё пространство» to `index.html`.
- H1 «Как собран словарь».
- Intro on CEFR and how vocabulary size is counted.

CEFR reference table (cumulative):

| Level | New words | Cumulative |
|---|---|---|
| A1 | 1 200 | 1 200 |
| A2 | 900 | 2 100 |
| B1 | 1 100 | 3 200 |
| B2 | 800 | 4 000 |

1. **British Council Word Family Framework** (rackcdn URL `…/wff/index.html`): reference for the table above.
2. **Milton & Alexiou** paper (`enl.auth.gr/gala/14th/Papers/English papers/Milton&Alexiou.pdf`): reference.
3. **The CEFR-J Wordlist Version 1.5**, Yukio Tono, Tokyo University of Foreign Studies (`github.com/openlanguageprofiles/olp-en-cefrj`, `cefr-j.org/download_eng.html`): source of word levels. The page states no license text; citation is required.
4. **FrequencyWords**, Hermit Dave, OpenSubtitles 2018: CC BY-SA 4.0. Used for ordering.
5. **WikDict** (Wiktionary via DBnary): main translations, adapted under CC BY-SA 4.0. Links to the Wiktionary original. Some translations and examples were written for Wordroom.
6. **ManyThings Anki pairs from Tatoeba**: bilingual examples, CC BY 2.0 France. Sentence links and author names are shown in cards and the CSV (`author`/`authorRu` fields in `vocabulary.js`, e.g. CK, marafon, CM).
7. **`wordroom.csv`**: a download of words and examples (869 KB).
8. **Kokoro-82M v1.0** (hexgrad, Hugging Face): Apache 2.0. Voices `af_heart` and `af_bella`, American English, labelled as synthesized. License file `Kokoro-LICENSE.txt`. Device voices use the Web Speech API. Audio is in `docs/audio/{heart,bella}/` (5363 mp3 per voice, about 100 MB).
9. **«С картинок»**: built from 22 user-provided images (`docs/photos`). The A2–B2–C2 headings in those images are not used as verified levels. Typos were fixed. Translations, examples and exercises were authored; borrowed examples keep their authors.
10. **Cambridge Dictionary** (only the «copacetic» entry) and **Wiktionary** («zealful»): consulted for rare words. Rare and dated words are flagged in cards.
11. **CMU Pronouncing Dictionary** (`github.com/cmusphinx/cmudict`): BSD-style license (`cmudict-LICENSE.txt`, © 1993–2015 Carnegie Mellon University). American transcriptions; ˈ marks primary stress and ˌ secondary.
12. **UniMorph English** (`github.com/unimorph/eng`): CC BY-SA 3.0. Word forms.
13. **Open English WordNet 2025** (`en-word.net/downloads`): CC BY 4.0. Synonyms, antonyms and derivational links, partly adapted; these may belong to different senses.
14. **Tatoeba English corpus plus ManyThings**: additional examples, with author and link shown next to each borrowed example. Part of the examples and collocations were authored.
15. **Phrasal verbs:** collocations and particle explanations were authored. When no fixed collocation exists, short phrases from the examples are shown.

**Not credited anywhere:**
- the 4 music tracks (origin and license unknown);
- Google Fonts Manrope and Outfit (SIL OFL).

**Licensing note for the rewrite**
- Several CC BY-SA sources (WikDict, FrequencyWords, UniMorph) mean the word database is ShareAlike.
- Cambridge Dictionary content is proprietary. "Take all words from Cambridge" cannot be bulk-imported.
- For C1/C2, use open data instead. The olp-en-cefrj repo appears to include an Octanove C1/C2 profile under CC BY-SA 4.0; please verify. Open English WordNet and Wiktionary are other options.
- `AGENTS.md` requires keeping attribution in `sources.html` and the `*-LICENSE.txt` files.

---

## 15. All localStorage keys and shapes

`AGENTS.md` says to preserve the existing browser progress and notes keys, so the new app must import them.

| Key | Owner | Shape |
|---|---|---|
| `wordroom-dashboard-v1` | dashboard.js | `{name:str≤30, goal:str≤160, duration:15\|25\|45, words:10\|20\|30\|40\|50\|100 (unused), theme:'light'\|'dark', quickNote:str≤2000, notes:[{text, created:ISO}] (newest first, ≤500), days:{'YYYY-MM-DD':{focusSessions:n}} (never pruned), seenIntro:bool}`. Validated on load; invalid values fall back to defaults. |
| `wordroom-theme` | dashboard.js (write), theme.js (read/write) | `'light'\|'dark'` (raw string) |
| `wordroom-focus-music-v1` | music-player.js | `{track:'quiet'\|'steady'\|'deep'\|'evening', volume:0..1}` |
| `wordroom-classic-plan-v1` | daily-plan.js plus the app.js plan session | See §9.1 |
| `wordroom-progress-v1` (words), `wordroom-phrasal-progress-v1`, `wordroom-image-progress-v1` | app.js; read by home-progress and daily-plan | See the shape below |
| `wordroom-speech-v1` | speech.js | `{voice:'heart'\|'bella'\|'device:<voiceURI \| name\|lang>', rate:.75\|.85\|1\|1.1\|1.25}` |

Shape of the three progress keys:

```ts
{ cards:{[id]:CardRecord}, details:{[id]:Details}, custom:CustomWord[],
  level:string, limit:10|20|30|40|50|100 (def 10), quizSize:(same set, def 10), dailyTag:string }

// level
//   words:  'A1-A2'|'B1'|'B2'|'all'|'custom'   (default 'A1-A2'; legacy 'A1'/'A2' map to 'A1-A2', 'bridge' maps to 'B1')
//   phrasal: 'all'|'custom'|'p:*'|'v:*'
//   images:  'all'|'custom'|'category:<name>'|'photo:*'

CardRecord = { status?:'new'|'learning'|'review'|'known'|'paused', first?:'YYYY-MM-DD', introduced?:bool,
  stage?:number /* -1 = learning */, due?:'YYYY-MM-DD', attempts?:n, mistakes?:n,
  reviewReason?:'again'|'hard'|'introduced', mastered?:bool /* legacy */,
  memory?:{version:1, successes, interval, lapses, lastReview, outcome:'again'|'tomorrow'|'correct'} }

Details = { favorite?:bool,
  notes?:{association, memory, personalExample /*≤1000*/, source},
  tags?:string[], register?:('formal'|'informal'|'slang'|'BrE'|'AmE')[],
  lexical?:{stress, forms, confusing, structure, particle,
            collocations[], synonyms[], antonyms[], family[] /* ≤8 each */,
            senses[] /* ≤5 */, examples:[{en,ru}]},
  practicePhrase?:str≤160 }

CustomWord = { id:'custom:<uuid>', en, ru, pos, lexical, custom:true, example, level? /* words/images */, groups? /* phrasal */ }
```

No `sessionStorage`, IndexedDB, Cache API or service worker is used anywhere.

---

## 16. What the check scripts test (to port as unit tests)

### `scripts/check-memory-method.cjs` (pure; reported as 24 checks)

1. **Interval ladder.** A record with `first` 12-01 and `due` 12-02 gets a correct blind recall on each due date. Due dates go 12-03, 12-06, 12-13, 12-27, 2027-01-26, 2027-02-25. Intervals go 1, 3, 7, 14, 30, then 30 again (capped).
2. **Same-day repeat.** A second correct recall on the same day leaves `due` unchanged and returns no `memory` patch.
3. **No growth without blind recall.** On the due day, a correct answer without recall, or with a hint, returns no memory and leaves `due` unchanged.
4. **No growth on the introduction day.** If `first` is today, a correct recall does not grow the interval.
5. **No growth before due.** An early correct recall leaves `due` unchanged with no memory.
6. **Ineligible statuses.** `known`, `paused` and `new` are never eligible.
7. **again.**
   - `again` gives `due` today, successes 0, interval 0, lapses 1.
   - A correct recall later the same day does not grow the interval.
   - On the next day a correct recall gives `due` +1 and interval 1.
8. **hard.** `hard` gives `due` tomorrow and successes 0.
9. **Date maths.** `after('2028-02-28',1)` is `'2028-02-29'`; `after('2026-12-31',1)` is `'2027-01-01'`.
10. **No record.** `schedule(undefined,'correct')` without recall gives `due` tomorrow.
11. **No prior memory.** A `review` record that is due today and has no memory gets interval 1 on a correct recall.

### `scripts/check-daily-plan.cjs`

The test runs in a `vm` with a fake DOM, an in-memory `localStorage`, and a `Date` pinned to `currentDay` at 12:00. It loads `memory-method`, `home-index`, `daily-plan`, all the data files, and `app.js` with test hooks injected before the last `render();`. The hooks are: `actions`, `nextCard`, `answerQuiz`, `answerRecall`, `savePersonalPractice`, `saveCard`, `movePlan`, `record`, `cloze`, `startCards`, `moveCard`, `entry`, `session`, `quiz`, `cards`, `words`.

**Seed, per collection:**
- item0 is known (with favorite, notes and tags details);
- item1 is learning, due today, reviewReason again;
- item2 is review, due tomorrow;
- item3 is paused, due today;
- item4 is learning, due today;
- level is B2 for words, otherwise `all`; limit 40; quizSize 30.

**Selection and limits**
1. New candidates exclude known and learning items.
2. There are exactly 2 review candidates (item1, then item4). Paused and future items are excluded. Order is by due date, then index.
3. The review pool has 3 items (item1, item2, item4) and includes the future-due item.
4. After setting new=20 and review=30, `summary('new').total` is 20 and `summary('review').limit` is 30 for each collection, independently.

**New-plan flow, per collection**
5. Opening the new plan gives view `cards` and 20 entries. The page has exactly one «Знаю», one Prev and one Next, and no rate buttons.
6. Flipping the card puts the word in the pool but not among today's due words (due tomorrow).
7. Going back from word 1, step 0, leaves the plan. Reopening resumes the same word.
8. `hard` on the card goes to `tests` for the same word with due tomorrow. The word is in the pool and not due. Prev and Next are each present once.
9. Answering test, then spelling, then the sentence leads to views `spelling`, `sentences`, and the entry is complete. Next goes to `cards` for a different word. Back returns to `sentences` with the correct answer kept.
10. Close and reopen resumes at the next unfinished word, in `cards`.
11. `again` on a new card:
    - `due` becomes today and the word joins today's review candidates;
    - the view moves to `tests` for the same word;
    - there are still 20 entries in the same order, so nothing is requeued in new mode;
    - the done count is unchanged, and the word is no longer a new candidate.
    - Reopening resumes at `tests`.
12. Next without answering marks the step `{skipped}` and leaves the question unanswered. A draft typed in spelling survives going forward and back. A correct spelling answer is recorded as correct, not skipped. Skips never change `mistakes`.
13. Next on a card without rating marks step 0 skipped. The record gets `due` tomorrow and unchanged mistakes, and is in the pool but not due. Going back, the card is unrated. `hard` then records `steps[0].value='hard'`. Back again still shows «Знаю» and no rate buttons.
14. `master`:
    - the record becomes `known`;
    - the entry is skipped and steps 1–3 stay null;
    - the session moves to a new word;
    - the word is excluded from both candidate lists.

**Review-plan flow, per collection**
15. The review plan starts at item1 with 2 rate buttons. `master` removes item1 from the due list.
16. Item0's details, `quizSize` and `level` are preserved byte-for-byte.

**Full batch and free mode**
17. Running the whole words batch (card `hard`, then correct answers) ends in phase `translation`, not finished, with `remaining 0` and the batch still at 20, so there is no refill. Close and reopen is still not finished. Back from translation goes to the last `sentences` step with its answer kept.
18. Free cards mode (words 6–18): the page has 2 page buttons and 2 rate buttons. `again` moves the current card to the end of the queue unrated, keeping the order of the rest, and can repeat without a cap (12 cases).
19. `cloze()` is computed for every built-in word. Missing contexts are counted, not asserted (currently 1).

**Day change and persistence**
20. On the next day the item due tomorrow becomes due, and the new total is again 20.
21. Reloading `daily-plan.js` restores settings 20/30.

**Translation matching** (6 batches: three collections × new and review, on 2026-12-01 with limits 10/10)
22. Contents of the matching set:
    - The word marked known is excluded; the word that was only studied (card skipped) is included.
    - All ids come from the session's entries.
    - The count equals the number of non-skipped entries.
    - The batch is not finished and `translationPending` is true.
23. Picking rules:
    - «Далее» with an unmatched round does nothing.
    - Picking a word from outside the set is ignored.
    - A wrong pair gives mistakes 1, records no pair, increments the word's `mistakes`, sets `due` today and makes it due.
    - The selection is kept across close and reopen. The id order and the right-column order are kept too.
    - A correct pair is recorded. Re-picking a matched word does nothing and clears the selection.
    - Reloading the plan module keeps the session date and the pairs.
    - Completing all rounds gives `finished` and shows «Проверка перевода пройдена». Reopening still shows it finished. Details are still preserved.
24. Two words with identical Russian are interchangeable (a↔b), with 0 mistakes.

**Pool, migration and retrieval**
25. A review word rated `hard` keeps `due` = tomorrow after the new plan is reopened. It stays in the pool and is not due. The review-pool view opens with exactly the pool, and only learning/review words.
26. **Legacy migration.** If an entry lost its `reviewIntroduced` flag, reloading re-introduces it and puts the word in the pool.
27. **Pool rules.** Marking a pool word known removes it. The pool persists across days (2026-12-20) with no date cut-off.
28. **Retrieval**, per collection on 2027-01-10 with review limit 5:
    - **Recall form and draft:** the recall form is shown; the card front has `lang="ru">{ru}` and no pronunciation button. The recall draft persists across a module reload, and the card stays unturned.
    - **Correct blind recall:** gives interval 3 and `due` 01-13, and turns the card.
    - **Saving a personal example** keeps favorite, tags, association and source, stores `personalExample`, and shows «Запоминаем в связке».
    - **Later steps:** step 0 is recorded as `recall`. The following correct exercises do not change the interval or due date. Going back keeps the recall result. A second recall is ignored (successes 2).
    - **Hinted recall:** a revealed card, then a correct recall, is marked hinted. Successes stay at 1 and `due` stays 01-10. Then `hard` gives `due` 01-11 and successes 0.
    - **Wrong recall:** `due` today, successes 0.
    - **Early recall:** a correct recall from the review pool on a word due 01-20 leaves `due` 01-20 and successes 1.
    - **Cloze and known:** the cloze sample uses the personal example. Marking the word known removes it from the pool.
29. **Context rotation.** For a word with 2 authored examples, the sentence-step context matches `cloze()` within a day. Over 7 days more than one context is used.

The output lists 28 named checks:

> `new-only-unseen`, `new-cards-known-only`, `known-skips-all-exercises-including-legacy-ratings`, `review-and-free-ratings-preserved`, `new-without-known-in-general-review`, `general-pool-includes-future-and-correct-words`, `general-pool-persists-across-days`, `known-removes-from-general-pool`, `repeat-tomorrow-preserved`, `known-paused-excluded`, `independent-shared-limits`, `same-word-four-stages`, `unrestricted-next-and-back`, `first-back-returns-plan`, `skips-without-grading`, `drafts-and-feedback-preserved`, `unknown-to-end-in-free`, `unknown-repeats-without-cap`, `resume-mid-word`, `complete-full-batch-without-refill`, `tomorrow-calendar`, `notes-and-settings-preserved`, `final-matching-all-six-batches`, `wrong-pairs-must-be-corrected`, `matching-persistence-and-reload`, `known-excluded-from-matching`, `duplicate-translations-interchangeable`, `legacy-new-review-migration`

CI: `.github/workflows/pages.yml` runs `node scripts/check-daily-plan.cjs` and then deploys `docs/` to GitHub Pages. `import-site.yml` is an old one-time importer.

---

## 17. UX problems and bugs

**Data and logic**
- **Plan ignores the chosen level.** New words ignore the user's level and tag, so a B2 learner starts with «you / I / the». The study app's `progress.limit`/`level`/`dailyTag` "daily" settings are a second, separate daily system. `home-progress.summary().fresh/due` respects level but is not shown on home.
- **Three different limit sets:** plan [5..100], progress [10..100], and the unused `dashboard.words`.
- **Cross-tab data loss.**
  - `wordroom-dashboard-v1` is one object, last write wins; `pagehide` always saves, so a stale tab overwrites notes and the quick note.
  - `app.js` holds `progress` in memory and has no `storage` listener, so it overwrites progress written by another tab.
- **Lowering the limit mid-day can drop work.** `batch()` truncates by position, so entries that were started and then requeued to the end (review «Не знаю») are dropped. The card total also doesn't shrink until the batch is opened.
- **Wrong answers count as done.** A wrong quiz answer is a truthy step, so the entry counts as complete. That is fine for flow but misleading in «done».
- **Unbounded history.** `dashboard.days` is never pruned. `focusSessions` is collected but never shown.
- **No midnight refresh.** Home updates only on visibility or progress events.

**Shell and UI**
- **No study navigation on tablet/phone.** At ≤1100 the rail is hidden. The mobile nav has only notes and settings, so Карточки, Тесты and Словарь are reachable only through a collection.
- **Repeated home toast.** «Ты на главной…» appears on every home click, even when returning from study, and `showHome` runs twice.
- **Notes panel click surprise.** Clicking empty space in the notes panel opens the notes dialog.
- **Duplicate card buttons.** Each deck card has two buttons for the same action, so there are duplicate tab stops.
- **Misleading filter labels.** «Мои материалы» shows only «С картинок». Phrasal verbs are labelled B1/B2 arbitrarily.
- **Timer issues.**
  - Duration chips don't persist.
  - Changing settings stops a running timer silently.
  - There is no end sound or notification.
  - State is lost on reload.
- **No undo, no export.** No confirm or undo when deleting a note. No export.
- **Avatar initials.** The first two letters of the name, not the initials.
- **Russian plurals** are wrong for 11–14 and 21+.
- **Stale announcement.** «Что нового» is not versioned, so the dot can never reappear.
- **Dead UI:** the date dialog, status menu, `.plan-card` selectors, and the about dialog.
- **External URL.** `trainerURL` points to a third-party chatgpt.site domain.
- **Theme issues.**
  - The HTML ships as light with a deferred script, so dark users see a light flash.
  - The theme is stored twice.
  - `sources.html` defaults to dark and uses a different theme-color.
  - Google Fonts load asynchronously, causing a font swap; offline falls back to system fonts.
- **Stale copy.** `app.js` copy refers to a page «Сегодня» that no longer exists.
- **Legibility.** Many 8–10px labels (stat labels, chips, plan help, note footer), and `--mute #75829a` on `#edf0f5` is about 3.4:1, which fails WCAG AA.
  - The timer `aria-label` changes every second.
  - The hidden search input stays in the accessibility tree.

**Performance and offline**
- **Global DOM re-scan.** The `interactions.js` MutationObserver re-scans the whole DOM:
  - about 4×/s while music plays (`timeupdate` text);
  - every second for the timer (`innerHTML`);
  - on every study render.
- **Heavy home and study loads.**
  - Home eagerly loads `home-index.js` (180 KB) and `study.css` (40 KB).
  - The first study visit pulls about 7.3 MB of JS at once.
- **Offline gaps.**
  - Cache-busting is a manual `?v=`, duplicated between `index.html` and `dashboard.html`, plus `study-loader.js`.
  - There is no service worker, so no offline support.
  - Audio (about 100 MB), music (5 MB) and photos (3.8 MB) are fetched on demand with no caching.
- **Daily-plan re-render.** `render()` rebuilds all its HTML on every progress event, so focus on the limit select is lost.

**Content and attribution**
- **Credits.** The music tracks and fonts are uncredited.
- **CEFR table vs data.** The `sources.html` table (A1 1 200 / B2 800 / total 4 000) is the British Council reference, not the real data split. The data has A1 1058, A2 900, B1 1100 and B2 1000, 4058 in total.
- **No teacher-report feature** exists in the current code, so nothing needs removing.
- **AGENTS.md conflict.** It says not to claim cloud sync. The new account- and PostgreSQL-based version will change that, so the copy and AGENTS.md need updating.
