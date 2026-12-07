# Wordroom (classic, docs/) — functional specification for the Preact rewrite

Sources read in full: `docs/app.js` (1687 lines), `docs/speech.js`, `docs/memory-method.js`. Read for integration: `daily-plan.js`, `study-bridge.js`, `study-loader.js`, `home-progress.js`, `dashboard.js`, `interactions.js`, `theme.js`, `index.html`, `scripts/check-*.cjs`. I checked data shapes by loading the data files in Node. I confirmed 2 bugs by running app.js in the repo's own vm harness. Scratch scripts are in `C:/Users/PC/tools/scratch/` (inspect*.cjs, probe*.cjs, p3.cjs). I did not modify any project files.

---

## 0. Architecture and load order

`index.html` and `dashboard.html` are byte-identical. Scripts are deferred and run in this order: `dashboard.js` → `music-player.js` → `home-index.js` → `memory-method.js` → `daily-plan.js` → `home-progress.js` → `study-loader.js` → `study-bridge.js` → `interactions.js`.

- The dashboard (`#workspace`) is the default screen. The study area (`#learning-space`, hidden at first) is lazy-loaded by `WORDROOM_LOAD_STUDY()` (study-loader.js):
  - In parallel: `vocabulary.js` (1.07 MB), `phrasal.js?v=1` (116 KB), `lexicon.js?v=2` (3.85 MB), `phrase-notes.js?v=2` (121 KB), `image-materials.js?v=1` (1.7 MB), `audio-manifest.js?v=1` (419 KB).
  - Then `speech.js?v=1`, then `app.js?v=38`.
  - About 7.3 MB of JS is parsed before any study view opens, and all 3 collections load even if only one is used.
  - On error, the bridge shows "Не удалось открыть занятие" with the message and a "Попробовать ещё раз" button. The loader error text is "Не удалось загрузить учебные материалы. Проверь соединение и попробуй ещё раз."
  - While loading it shows "Открываем занятие… / Загружаем слова и примеры для практики."
- Before app.js loads, `window.WORDROOM_STUDY` is a stub: `WORDROOM_HOME_PROGRESS` = {summary, scopes, configureDaily}. app.js replaces it with the full API (§9).
- Rendering is string templates written to `#content.innerHTML` on every state change. There is one delegated click handler (`data-action` / `data-view` / `data-collection`) plus `submit`, `input` and `change` handlers on `#content` and `#word-dialog`.
- There is no service worker, manifest or offline support. Google Fonts (Manrope, Outfit) load from the network without blocking render.
  - Media on disk: `audio/` about 100 MB (2 voices × 5,363 mp3), `photos/` 3.8 MB (22 jpg), `music/` 5 MB (4 tracks).
  - `wordroom.csv` (870 KB) is a downloadable export.

## 1. Constants (app.js top)

```js
basicScope="A1-A2"
levels = {"A1-A2":["Базовый","Слова уровней A1 и A2"], B1:["Средний","Работа, поездки, общение"], B2:["Выше среднего","Мнения, работа, общество"]}
exerciseScopes = {"A1-A2":"A1–A2", B1:"B1", B2:"B2", all:"Все уровни"}
scopes = {...exerciseScopes, "only-A1":"Только A1", "only-A2":"Только A2"}   // only-* used only in the library level select
scopeLevels = {"A1-A2":["A1","A2"], "only-A1":["A1"], "only-A2":["A2"]}
previousScopes = {A1:"A1-A2", A2:"A1-A2", bridge:"B1"}   // legacy migration of saved.level
names = {home:"Сегодня", cards:"Карточки", tests:"Тесты", spelling:"Spelling", sentences:"Предложения", library:"Словарь", favorites:"Избранное", difficult:"Трудные"}  // order = section arrows order
labels(level colors) = {A1-A2/A1/A2: violet, B1: green, B2: peach}
statuses = {new:"Новое", learning:"Учу", review:"Повторяю", known:"Знаю", paused:"Отложено"}
ratings = {again:"Не знаю", hard:"Повторить"}     // + "master" = «Знаю»
lists = {all:"Все", review:"Пул повтора", favorites:"Избранное", difficult:"Трудные"}
noteFields = {association:"Моя ассоциация", memory:"Как запомнить", personalExample:"Мой пример из жизни", source:"Где встретил"}
lexicalLists = {collocations:"Коллокации", synonyms:"Синонимы", antonyms:"Антонимы", family:"Однокоренные слова"}
grammarChoices = {"":"Выбери вариант","Разделяемый","Неразделяемый","Без прямого дополнения","Зависит от значения"}
libraryViews = {library:"all", favorites:"favorites", difficult:"difficult"}
searchFields = {all:"Везде", word:"Слово", translation:"Перевод", example:"Пример", note:"Заметка", tag:"Тег"}
registers = ["formal","informal","slang","BrE","AmE"]
wordCounts = {10,20,30,40,50,100}   // quiz size and legacy daily limit
pageSize = 40                        // library
collectionNames = {words:"Слова", phrasal:"Фразовые глаголы", images:"С картинок"}
```

Normalization is used for all comparisons and searches:

```js
const norm = v => String(v).normalize("NFC").trim().toLowerCase()
  .replaceAll("ё","е").replace(/[’‘]/g,"'").replace(/\s+/g," ");
```

Dates are local `YYYY-MM-DD` strings (`dateKey()`). `after(n)` is today + n days.

## 2. Content data (globals) and shapes

**`WORDROOM_WORDS`** (vocabulary.js), 4,058 entries: A1 1058, A2 900, B1 1100, B2 1000. There is no C1/C2.
- `{id:"A1:you", en, level:"A1"|"A2"|"B1"|"B2", pos (Russian POS), ru:"ты; вы" (meanings separated by ";"), example?, exampleRu?, exampleId?, author?, exampleRuId?, authorRu? (Tatoeba), variants?:["okay"] (61), topic? (168, e.g. "Работа и учёба")}`
- Array order is level, then subtitle frequency.
- POS values: существительное 2348, прилагательное 805, глагол 491, наречие 228, предлог 49, местоимение 39, определитель 34, числительное 29, союз 18, модальный глагол 11, междометие 5, частица 1.

**`WORDROOM_LEXICON`** (lexicon.js), 4,355 keys: word ids plus 297 `pv-*` phrasal ids.
- `{ipa:["ˈju"], examples:[{en, ru?, id?, ruId?, author?, authorRu?}] (usually 4), forms?:[["Базовая","go"],["Past simple","went"],…], synonyms?, antonyms?, collocations?, family? (string[]), confusing? (string), register? (subset of registers, 60 entries), editorial? {en,pos,ru}}`
- `editorial` (13 entries) overrides the base word at `rebuildCollection`.
- No lexicon entry has `stress`.

**`WORDROOM_PHRASAL`**: `{groups:{particles:{id:[label,description]}, verbs:{id:[label,""]}}, entries:[297]}`.
- Entry: `{id:"pv-give-up", en, ru, pos:"фразовый глагол", groups:["p:UP","v:GIVE"], example, exampleRu, sentenceHint, sentenceAnswer, sentenceParts? (5 split verbs, e.g. ["I'll "," you "," the setup process."])}`.
- Particles (12): UP, DOWN, OFF, ON, OUT, IN, OVER, AWAY, BACK, THROUGH, ABOUT ("ABOUT / AROUND"), OTHER ("Другие частицы"). Each has a Russian description of the particle meaning.
- Verbs (22): COME, GET, GO, PUT, TAKE, TURN, BREAK, BRING, CALL, CUT, GIVE, HOLD, KEEP, LET, LOOK, MAKE, PICK, RUN, SET, SHOW, WORK, OTHER ("Другие глаголы").

**`WORDROOM_PHRASE_NOTES`**: `{grammar:{[en]:[structureText, particleMeaning]} (297), senses:{[en]:[[meaningRu, exampleEn, exampleRu],…]} (52, keyed by verb, e.g. "go"), usage:{[en]:[collocation,…]} (297)}`.

**`WORDROOM_IMAGE_MATERIALS`**:
- `entries` (1,771): `{id:"image:<hash16>", en, ru, pos (20 free-form values, e.g. "идиома", "название символа", "речевая связка"), lexical:{ipa, examples[], forms?, synonyms?, antonyms?, family?, collocations?, confusing?, register?} (inline, same shape as lexicon), groups:["photo:45",…], tags:["Синонимы и оттенки"] (category title), sources:["45"], comparisons:[indexes into comparisons], example, exampleRu, studyNote? (95), structure? (26), particleNote? (26), practiceForms? (18 inflected forms for cloze), symbol? (27, e.g. "+")}`.
  - 45 entries are templates containing `...` (e.g. "I prefer ... to ...").
  - 46 examples carry an authored `cloze:{parts,answer,split}`.
- `decks` (22): `{id:"photo:28"|"photo:05-23", title, category, image:"photo_….jpg", groups:[comparison indexes]}`. The deck's `groups` field is unused by app.js.
- `categories`: slug → title (15).
- `comparisons` (785): `{source:"45", kind:"synonyms"|"antonyms"|"differences", members:[entryIds]}`.
- `corrections`: `{ "13":[noteText,…] }` (15 decks), keyed by deck id without the `photo:` prefix.

**`WORDROOM_AUDIO`** (audio-manifest.js): `{version, voices:{heart:"Heart — мягкий, США", bella:"Bella — выразительный, США"}, byId:{[entryId]:clipHash} (6,126 = every built-in entry), byText:{[normalizedEn]:clipHash} (5,357), sample:clipHash}`.

**`WORDROOM_HOME_INDEX`** (home-index.js, 180 KB, loaded on the dashboard): `{strings:[], rows:{words|phrasal|images:[[id, levelStrIdx, [groupStrIdx], [tagStrIdx]]]}, scopes:{collection:{scopeId:label}}}`. It is a lightweight index for the dashboard and plan, without loading the full data.

## 3. Collections: behavior differences

| aspect | words | phrasal | images |
|---|---|---|---|
| source | `WORDROOM_WORDS` + lexicon editorial override | `WORDROOM_PHRASAL.entries` + editorial | `WORDROOM_IMAGE_MATERIALS.entries` |
| storage key | `wordroom-progress-v1` | `wordroom-phrasal-progress-v1` | `wordroom-image-progress-v1` |
| default `progress.level` | `A1-A2` | `all` | `all` |
| scope label (`levelLabel`) | Уровень | Группа | Подборка |
| scope options | A1–A2, B1, B2, Все уровни, Мои слова (+Только A1/A2 in library) | Все глаголы, Мои фразовые глаголы, optgroup "По частице" (12), optgroup "По главному глаголу" (22) | Все материалы, Мои слова, optgroup "По теме" (`category:<title>`), optgroup "По исходной картинке" (deck ids) |
| matchesScope | `scopeLevels[scope]?.includes(level) ?? level===scope` | `groups.includes(scope)` | `category:X` → `tags.includes(X)`, else `groups.includes(scope)` |
| entry badge (`entryTag`) | colored level tag | label of first group | first tag, or "Моя карточка" |
| wordData (lexical) | `word.lexical ?? lexicon[id]` | same | inline `word.lexical` |
| study-home decks | 3 level cards | toggle "По частице"/"По главному глаголу" (`deckView`), one card per group | `imageHome()` (below) |
| typed-test hint | cloze sentence with `___` + first letter | first letter only (no sentence) | cloze + first letter |
| answer normalization in tests | `norm` | `norm` | `norm` + `…`/`...` → `...` + strip trailing `.!?` |
| add form | en, ru, pos, level, stress, tags, register, lexical | en (must contain a space), ru, stress, tags, register, lexical + structure select + particle | same as words (pos/level shown, level meaningless) |
| lexical panel extras | comparisonPanel for verbs | "Порядок слов и значение частицы" + comparisonPanel | imageComparisons, symbol panel, studyNote |
| own deck label | "Мои слова" | "Мои фразовые глаголы" | "Мои слова" |
| mastered label | "слов отмечено выученными" | "глаголов отмечено выученными" | "слов…" |

Progress is separate per collection. 684 image entries share an `en` with words but have separate ids, so their progress is not linked. Inside images, one entry can belong to several decks (`groups` has several items), and its progress is shared across those decks.

**imageHome()** has:
- A header "Твои подборки с картинок": "22 картинки · N уникальных слов и выражений" (the 22 is hard-coded).
- An intro panel with advice text and a `#image-topic` select (Все темы + the categories). This is local UI state `imageTopic`, not persisted.
- One card per deck: category kicker, title, "N слов и выражений · выучено K", progress bar, and buttons:
  - **Карточки** → `open-deck` (cards setup with scope = deck)
  - **Тест** → `image-quiz` (tests view, scope = deck, tag/list/pool reset)
  - **Список** → `image-library` (library, scope = deck)
- Per deck, a `<details>` "Что важно учесть" with `corrections[deck.id.slice(6)]`, and a `<details>` "Оригинальная картинка" (link to `photos/<image>`, lazy `<img>`).

**phrasal/words homeDecks**:
- Each deck card (`open-deck` with the scope id) shows: level tag (words only), ↗, title, description, progress learnt/total, "K из N".
- Header: "Колоды по уровням"/"Колоды глаголов" + "N слов и выражений"/"N глаголов".

## 4. Persistence (localStorage)

| key | owner | content |
|---|---|---|
| `wordroom-progress-v1` | app.js | words progress object (below) |
| `wordroom-phrasal-progress-v1` | app.js | phrasal progress |
| `wordroom-image-progress-v1` | app.js | images progress |
| `wordroom-classic-plan-v1` | daily-plan.js | `{settings:{new:10, review:10}, days:{"YYYY-MM-DD":{new:{words|phrasal|images: Batch}, review:{…}}}}`, last 8 days kept |
| `wordroom-speech-v1` | speech.js | `{voice:"heart"|"bella"|"device:<voiceURI or name|lang>", rate:.75|.85|1|1.1|1.25}` |
| `wordroom-dashboard-v1` | dashboard.js | `{name, goal, duration:15|25|45, words:10…100 (unused), theme:"light"|"dark", quickNote (≤2000), notes:[{text, created ISO}] (≤500), days:{date:{focusSessions:n}}, seenIntro:bool}` |
| `wordroom-theme` | dashboard.js/theme.js | "light"/"dark" |
| `wordroom-focus-music-v1` | music-player.js | `{track:id, volume:0..1}` |

### 4.1 Progress object (one per collection)

```js
// readProgress()
const defaults = { cards:{}, details:{}, custom:[], level: isImage()||isPhrasal() ? "all" : "A1-A2", limit:10, quizSize:10, dailyTag:"" };
const saved = JSON.parse(localStorage.getItem(storageKey()));
if (saved?.cards && typeof saved.cards === "object") {
  level = saved.level==="custom" ? "custom" : isImage() ? (valid deck/category ? saved.level : "all")
        : isPhrasal() ? (phraseGroups has it ? saved.level : "all")
        : exerciseScope(previousScopes[saved.level] ?? saved.level);   // only A1-A2|B1|B2|all
  limit/quizSize validated against wordCounts else 10;
  return {...defaults, ...saved, level, limit, quizSize, details: saved.details ?? {}, custom: Array.isArray(saved.custom)?saved.custom:[]};
}
// on JSON parse failure: storageProblem=true → toast suffix " Прогресс не сохраняется в этом браузере."
```

If `saved.cards` is missing, everything else in the stored object is ignored. Writes go through `store()`: `localStorage.setItem(storageKey(), JSON.stringify(progress))`, then it dispatches `wordroom:progress`.

Top-level fields:
- `cards: {[id]: CardRecord}`
- `details: {[id]: Details}`
- `custom: CustomWord[]`
- `level: string`. Legacy daily scope. It now only seeds the default `cardsScope`/`quizScope` and the summary's `fresh` count.
- `limit: number`. Legacy daily new-word limit, used only in the summary.
- `quizSize: number`. The quiz length, persisted on change.
- `dailyTag: string`. Legacy daily tag filter, used only in the summary.

### 4.2 CardRecord: `progress.cards[id]`

| field | type | meaning / writer |
|---|---|---|
| `status` | `"new"\|"learning"\|"review"\|"known"\|"paused"` | Explicit status. If absent, it is derived: `card?.status ?? (card?.mastered ? "known" : !card ? "new" : card.stage<0 ? "learning" : "review")` |
| `mastered` | bool (legacy) | Read only; deleted on every write |
| `stage` | number | -1 = learning, ≥0 = review (legacy SM stage); kept for derivation |
| `first` | `YYYY-MM-DD` | Date first studied (`previous?.first || today`) |
| `introduced` | bool | Set when the word was new and touched from a daily plan (`fromDaily`) or by `WORDROOM_PLAN.introduce` |
| `due` | `YYYY-MM-DD` | Next review date; deleted for known/paused |
| `attempts` | number | +1 on again/hard/correct |
| `mistakes` | number | +1 on again. Drives the "Трудные" list and difficulty sort |
| `reviewReason` | `"again"\|"hard"\|"introduced"` | Last reason the word entered review; deleted on master |
| `memory` | `{version:1, successes:int, interval:int (days), lapses:int, lastReview:date, outcome:"again"\|"tomorrow"\|"correct"}` | Written by `WORDROOM_MEMORY.schedule` |

```js
function saveCard(id, action, fromDaily=false, assessment={}) {   // action: again|hard|master|correct
  const previous = record(id), first = previous?.first || dateKey(), stage = previous?.stage ?? -1;
  const next = {...previous, first, introduced: Boolean(previous?.introduced || (wordStatus(id)==="new" && fromDaily)), stage};
  delete next.mastered;
  if (action in ratings || action==="correct") next.attempts = (previous?.attempts ?? 0) + 1;
  if (action==="again") next.mistakes = mistakeCount(id) + 1;
  if (action==="again"||action==="hard") next.reviewReason = action;
  if (action==="master") delete next.reviewReason;
  if (action==="master") { next.status="known"; delete next.due; }
  else if (action==="correct") { next.status = wordStatus(id)==="new" ? "learning" : wordStatus(id); next.due ??= after(1); }
  else if (action==="again") { next.status="learning"; next.stage=-1; next.due=dateKey(); }
  else if (action==="hard")  { next.status="review"; next.stage=Math.max(0,stage); next.due=after(1); }
  Object.assign(next, WORDROOM_MEMORY.schedule(previous, action, assessment));   // may override due/memory
  progress.cards[id] = next; store();
}
```

`setWordStatus(id, status)` is used by the status select, the notes form and "Вернуть в повторение". It returns early if the status is unchanged.
- `new`: delete first, introduced and due; stage = -1. Attempts, mistakes and memory are kept.
- `known` / `paused`: delete due.
- `learning` / `review`: `first ??= today`; stage = -1 for learning, `max(0, stage)` for review; due = today.

Derived helpers:
- `canStudy(id)` = status not known/paused.
- `active(deck)` keeps only studyable words.
- `isDue` = status ≠ new && due ≤ today.
- `difficultyOrder` sorts by: mistakes desc, then mistakes/attempts desc, then `en` asc.

### 4.3 Details: `progress.details[id]` (user annotations; present for built-in and custom words)

| field | type | source |
|---|---|---|
| `favorite` | bool | ☆/★ toggle |
| `notes` | `{association, memory, personalExample, source}` strings ≤1000 | notes form; `personalExample` also from "Запоминаем в связке" |
| `tags` | string[] ≤12, each ≤35 chars | `parseTags`: split on `,;`, trim, collapse spaces, dedupe by norm |
| `register` | string[] ⊂ registers | checkboxes. Overrides lexicon `register` entirely once saved |
| `lexical` | `{stress?, forms? (string), confusing?, structure? (grammarChoices value), particle?, collocations?, synonyms?, antonyms?, family? (string[] ≤8, `;`-separated input), senses? (string[] ≤5, one per line), examples? ([{en, ru}] ≤5, lines "en — ru")}` | "Дополнить словарные поля" |
| `practicePhrase` | string ≤160 | "Запоминаем в связке" form |

Personal lexical values are merged in front of built-in data in display (§7.9). `stress` must match `/ˈ[\p{L}]/u`.

### 4.4 Custom words: `progress.custom[]` (§7.11)

`{id:"custom:<crypto.randomUUID()>", en, ru, pos, lexical: inheritedWordDataOfSameEnAndPos | {}, custom:true, example: firstPersonalExample.en | undefined, level?: "A1".."B2" (words/images), groups?: sourceGroups|[] (phrasal)}`.

They are appended to `words` in `rebuildCollection()`. They match the scope `custom`, or `all`.

### 4.5 Plan Batch (inside `wordroom-classic-plan-v1`)

```
Batch = {date, kind:"new"|"review", collection, index, step (0..3), entries: Entry[], translation?: TranslationState}
Entry = {id, steps:[Answer|null ×4], started?, skipped?, reviewIntroduced?, choices?:[ids] (step-1 choices, frozen),
         drafts?:[ , str, str, str], recall?:{draft?, revealed?, turned?, answer?:{value, correct, hinted}}}
Answer = {value, correct} | {skipped:true} | step0: {value:"again"|"hard"|"master", correct} | {...recall.answer, value:"recall"}
TranslationState = {version:1, ids:[shuffled], pairs:{enId:ruId}, right:[[ids per round]], round, mistakes, finished, selected:{side,id}|null, feedback:{correct,en,ru}|null}
```

## 5. Spaced repetition (memory-method.js → `window.WORDROOM_MEMORY`)

```js
const intervals=[1,3,7,14,30];
eligible(record,today) = status ∉ {new,known,paused} && record.due && record.due<=today
                         && (!record.first || record.first<today) && record.memory?.lastReview!==today;
schedule(record, action, {today, recall=false, hinted=false}) {
  const previous = record?.memory?.version===1 ? record.memory : {version:1,successes:0,interval:1,lapses:0};
  master  → {}
  again   → {due:today, memory:{...previous, successes:0, interval:0, lapses:+1, lastReview:today, outcome:'again'}}
  hard    → {due:today+1, memory:{...previous, successes:0, interval:1, lastReview:today, outcome:'tomorrow'}}
  correct → if (!recall || hinted || !eligible(record,today)) return {due: record?.due || today+1};   // no interval growth
            interval = intervals[min(successes,4)];  → {due: today+interval, memory:{...previous, successes:+1, interval, lastReview:today, outcome:'correct'}}
}
```

- So the interval only grows for an unhinted recall on or after the due date, on a later day than `first`, and at most once per day.
- The sequence after successive successful recalls is +1, +3, +7, +14, +30, +30 …
- "hard" (Повторить) resets `successes` to 0.
- `after()` uses `T12:00:00` (DST-safe).
- `scripts/check-memory-method.cjs` asserts these rules.

Which calls pass `recall:true`:
- `answerRecall` (the "Вспомни по-английски" form in retrieval mode): `{recall:true, hinted: revealed-before-answer}`.
- `answerQuiz` when **not** in a plan and `view==='spelling'`: `{recall:true, hinted:reveal}`. So free Spelling can grow intervals, while free Tests (typed) and Sentences cannot.
- Every other path (cards ratings, choice and typed tests, sentences, plan steps 1–3, translation matching) passes `recall:false`.

## 6. Daily plan (daily-plan.js `window.WORDROOM_PLAN`) and plan sessions (app.js)

### 6.1 Plan model

- Settings `{new, review}` take values from `choices=[5,10,20,30,40,50,100]` (default 10). Each limit applies separately to each of the 3 collections.
- `data(collection)`: rows are `HOME_INDEX.rows[collection]` ids plus `saved.custom`. Records are `saved.cards`. The result is cached by raw string.
- `candidates('new')`: all rows with status `new`, in **collection order**. It ignores `progress.level`, `dailyTag` and the chosen scope, so new words always start from A1 "you, I, the…".
- `candidates('review')`: `reviewPool` (status learning|review) with due ≤ today, sorted by due ascending.
- `reviewPool(collection)`: every learning/review id, whatever its due date.
- `batch(kind, collection, create)`:
  - Gets or creates today's batch.
  - Marks unstarted entries that are no longer eligible as `skipped`.
  - Trims to the limit but never drops started, answered or skipped entries.
  - Tops up from candidates to the limit, then runs `introduce()` and `save()`.
- `introduce(batch)`, new kind only: for entries that were started or answered, are not skipped, and are not known/paused, it writes directly into the collection's localStorage record:
  `{first: first||today, introduced:true, status: new→"learning" else unchanged, stage: ??-1, due: due||tomorrow, reviewReason: reviewReason||"introduced"}`.
  It then sets `entry.reviewIntroduced=true` and dispatches `wordroom:progress`. It also runs on page load for all of today's new batches.
  **A new word enters the review pool as soon as the user flips its card or moves past it.**
- `complete(entry)` = `skipped || all 4 steps truthy`.
- `translationIds(batch)`: entries that still exist, are not skipped, were started or answered, and are not known/paused.
- `translationSummary` → `{total, done, remaining, complete}`.
- `summary(kind, collection)` → `{total (entries + possible additional up to the limit), done (complete, known/paused, or unstarted and no longer eligible), remaining, available, future (review: pool items with due > today), limit, translation, translationPending: !remaining && !translation.complete}`.
- `save()` keeps the last 8 days and dispatches `wordroom:plan-change`.
- `reload()`, `configure(kind, limit)`, `settings()`, `render()`.

**Dashboard plan UI** (`#daily-plan-groups`):
- An aside "Как заниматься" with 3 steps. It shows today's due count (sum of review candidates across collections) and the method text "1 · 3 · 7 · 14 · 30 дней…".
- Groups "Новые" (kicker "Знакомство и закрепление") and "Повтор" ("Вернуться к изученному"). Each group has:
  - A limit select ("В каждой подборке", `data-plan-limit`).
  - A help text.
  - 3 cards (`data-plan-kind`, `data-plan-collection`). Each card shows an icon ("Aa" / "get up" / "▧"), the title from `titles[kind][collection]`, an amount ("N к занятию" / "Осталась проверка перевода" / "N пройдено" / "Нет слов на сегодня"), the sequence text "Карточка → тест → spelling → предложение / В конце — сопоставление переводов", a progress bar, a footer, and a label ("Начать" / "Продолжить" / "Проверить перевод" / "Результат" / "Пока пусто"). Cards are disabled when total is 0, and get `is-complete` when finished.
- The review group also has "Общий пул повтора": one button per collection (`data-review-pool`) with the pool size → `bridge.openReviewPool`.

### 6.2 Plan session in app.js (`planSession` = Batch object reference)

- `openPlanSession(kind, coll)`:
  - Calls openCollection and `batch(kind, coll, true)`.
  - Jumps to the first unfinished studyable entry, at its first unanswered step.
  - Resets `cardsDirection='en'` and `quizType='choice'`.
  - Then `preparePlan()` and `render()`.
- `preparePlan()` runs at the start of every render:
  - If the date changed, it drops the session and sets view=home. This happens silently.
  - It skips (marks `skipped`) entries that are missing or not studyable.
  - It sets `view = ['cards','tests','spelling','sentences'][step]`. With no entry left it moves to the translation phase.
  - **Step 0**: `cards = {entries:[{id, rated}], mode:'daily', total:1, …, turned: entry.recall?.turned}`. `rated` is true if `steps[0]` exists, is not skipped, and `value !== 'recall'`.
  - **Steps 1–3**: `question = makeQuestion(word, words)` (distractors come from the whole collection).
    - Step 1 freezes `entry.choices`.
    - Step 3 has a fallback when no cloze exists: `{parts:["The English word for «${ru}» is “", "”."], answer:en, sample:{en:…, ru:"По-английски «ru» — «en»."}}`.
    - The saved answer (`steps[step]`, if not skipped) and the draft (`entry.drafts[step]`) are restored.
- `planPage()`:
  - Header: title (`titles[kind][collection]`, e.g. "Новые слова", "Повтор фразовых глаголов"), a "← К плану" button (`plan-home`), and the kicker "Слово i из n · этап s из 4".
  - Step chips "1. Карточка 2. Тест 3. Spelling 4. Предложение" with ✓ (done), — (skipped) and the active state.
  - Progress `index*4+step / entries*4`.
  - Body: cardsPage or testsPage with heading, pager, session-head and session-bar **removed by regex**.
  - Step 0 shows a guidance paragraph. Its text depends on the kind (new: "Сначала вспомни перевод… «Знаю» исключает слово"; review: "…«Не знаю» — в конец очереди, «Повторить» — завтра, «Знаю» — исключить").
  - Steps 1–3 show the nav "← Назад" (`plan-prev`) and next (`plan-next`). The next label is "Далее: <next step> →", "Следующее слово →", or "К проверке перевода →".
- Step 0, **kind=new**:
  - The card is en→ru. The only rating button is "Знаю" (`master-card`).
  - The card navigation is "← Назад" and "Далее: тест →".
  - Flipping sets `started` and calls `introduce()`, which makes the word learning with due tomorrow.
- Step 0, **kind=review**:
  - Retrieval mode: the card is ru-first and shows the recall panel (§7.2).
  - Buttons are "Не знаю", "Повторить", "Знаю" (`ratePlan`).
- `ratePlan(action)`:
  - Ignored if step 0 is already rated (unless the action is master).
  - Calls `saveCard(id, action, kind==='new')` and sets `steps[0]={value:action, correct:action!=='again'}`.
  - `master`: entry skipped, go to the next entry.
  - `again` in review: `steps[0]=null`, the entry moves to the end of the queue, and the step stays 0.
  - Otherwise step = 1.
- `movePlan(delta)`:
  - Saves the draft.
  - Forward: sets `started`. An unanswered step becomes `{skipped:true}`; for step 0 with a recall answer it becomes `{...recall.answer, value:'recall'}`. Then `introduce()`.
  - Back from step 0: goes to the previous entry's step 3, skipping skipped entries. Back at (0,0) calls `leavePlan()`.
- `knowPlanWord()` (the "✓ Знаю" button in steps 1–3): `saveCard(master)`, entry skipped, next entry.
- `answerQuiz` in a plan stores the answer in `steps[step]` and calls `saveCard(correct?'correct':'again', false, {recall:false})`.
- **Translation phase** (after the last entry, if `translationIds` is not empty):
  - Pairs are shown 5 per round: an English column (in order) and a Russian column (shuffled, guaranteed not to be in identical order).
  - The user picks in either order, and picking the same item again unselects it.
  - A pair is correct if `en===ru || norm(ru1)===norm(ru2) || norm(en1)===norm(en2)`.
  - Correct: `pairs[en]=ru`. Wrong: `mistakes++`. In both cases it calls `saveCard(enId, correct?'correct':'again', kind==='new')`, so a wrong pair penalizes the English word.
  - Feedback: "Верно! Пара найдена." / "Эти слова не пара. Попробуй ещё раз."
  - Buttons: "← Назад" (previous round, or back into the steps) and "Следующие пары →" / "Завершить проверку ✓" (enabled when the round is done).
  - Result screen "Проверка перевода пройдена": pair count, mistakes, exercises done/total, skipped steps, and a `<details>` listing all pairs. Nav: Назад / "К плану →".
  - When there is nothing to match: the empty states "Подборка на сегодня пройдена" or "На сегодня пока пусто".
- `leavePlan()` → `WORDROOM_DASHBOARD_BRIDGE.home()` (shows the dashboard).
- The tests in `scripts/check-daily-plan.cjs` cover these flows (AGENTS.md: run it after flow or scheduling changes).

## 7. Study views

The study shell (index.html `#learning-space`) contains:
- Collection tabs (`data-collection`).
- An "Озвучка" button that opens the voice dialog.
- Practice nav buttons (`data-view`): Обзор, Карточки, Тесты, Spelling, Предложения, Словарь, Избранное, Трудные.
- Global progress: `#mastered-count`, "из N", label, `<progress>`.
- Section arrows ‹ › (`section-prev`/`next`, following the `names` order) and a breadcrumb "Collection / names[view]". The study home is named "Сегодня" in app.js but "Обзор" in the nav.
- The date label (weekday, day, month), `#notice` (toast for 4 s), and two dialogs (`#word-dialog`, `#voice-dialog`).

Navigation: `openSection(dest)` resets `cards=null` for cards, `quiz=null` for tests/spelling/sentences, and the library filters for library views. It then calls `go(dest)`, which sets `planSession=null`, updates `libraryList` from the view, renders, and focuses `#main`.

### 7.1 Study home (`homePage`)

- Hero: kicker "Твоя ежедневная практика", h1 = collection name, and the text "Карточка → тест → spelling → предложение…".
- Buttons:
  - `plan-new` "Новые · N" / "· проверить перевод" / "· результат" (disabled if total 0).
  - `plan-review` "Повтор · …".
  - `add-word` "＋ Добавить слово".
- `plan-mini`: "План на сегодня", "Новые: d из t пройдено. Повтор: d из t", an explanation, and "← К общему плану" (`plan-home`).
- Then `homeDecks()` (§3).

### 7.2 Cards

**Setup** (when `cards==null`):
- Heading "Карточки — Вспомни ответ и нажми на карточку…".
- Selects:
  - `#cards-level` (scope options)
  - `#cards-direction` (en "Английский → русский" / ru "Русский → английский")
  - `#cards-list` (lists)
  - `#cards-tag` (all tags across words: `topic` + `tags` + details tags, sorted ru)
- "Доступно карточек: N".
- Buttons: `free-cards` "Открыть карточки →" (or `open-library` "Открыть словарь" if N=0) and `free-shuffled` "Перемешать и начать" (if N>1).
- Deck: `active(inScope(cardsScope)).filter(list && tag)`, sorted by `difficultyOrder` when list=difficult. Filter state is not persisted.

**Session state**: `cards = {entries:[{id, rated, recall?}], index, mode:'free'|'daily'|'mistakes', total, assessed:Set, known, attempts:Map, turned}`.
- Title: "Общий пул повтора" (free + list review), "Карточки" (free), "Работа над ошибками" (mistakes), or "Занятие на сегодня" (daily).
- `ruFirst = retrievalMode() || (cardsDirection==='ru' && mode==='free')`. `retrievalMode() = planSession?.kind==='review' || (mode==='free' && cardsList==='review')`.

**Card markup**:
- A 3D flip of two faces: the front shows en (or ru when `ruFirst`), the back shows the other side.
- An English face has a 🔊 "Прослушать" button (`say`).
- The back, when Russian (normal en→ru), also shows the English word with 🔊.
- Pronunciation and word labels appear on English faces and the back.
- Hints: "Нажми на карточку, чтобы увидеть перевод / английский вариант / вернуться".
- Session head: entry badge, status label, "i / n", and "Перемешать" (enabled if the current card is unrated and ≥2 unrated cards remain).
- Progress = `assessed.size / total`.

**Actions**:
- Plan new: "Знаю" only. Already rated: "Оценка сохранена". Otherwise: "Не знаю" (again), "Повторить" (hard, primary), "Знаю" (master).
- Pager "← Назад" / "Далее →". Forward is always enabled; index = length shows the end screen.
- Word controls:
  - Favorite toggle "☆ В избранное" / "★ В избранном".
  - "Заметки и теги" (hidden until English is visible).
  - Status select (`data-status-word`) → setWordStatus + reopenAfterChange.
  - "Повторение dd.mm.yyyy · интервал N дн." if due is set.
- `#card-explanation` (hidden until flipped): `memoryPractice` + `lexicalPanel` + `notePreview`.

**`flip()`**:
- Toggles `cards.turned` and updates the DOM in place.
- In retrieval mode it records `recall.turned`, and sets `recall.revealed=true` if the card is turned before an answer.
- In plan new it sets `started`, calls `introduce()`, and syncs the status select.
- The Space key flips when view=cards, no dialog is open, focus is not on a control, and the study area is visible.

**`nextCard(action)`**: in a plan it calls `ratePlan`. Otherwise:
- `saveCard(id, action, mode==='daily')`, `assessed.add`, `rated=true`.
- `again`: `attempts` +1 and the card is re-queued at the end as unrated.
- `master`: `known++`, all entries with that id are removed, index adjusted, toast "«en» отмечено выученным".
- Otherwise move to the next card.

**Shuffle**: only upcoming unrated entries are permuted (rated positions stay fixed). `shuffledQueue` guarantees the first item changes. Toast "Оставшиеся карточки перемешаны".

**End screen**: "Занятие завершено — Оценено: a. Отмечено выученными: k. Без оценки: s." with buttons ← Назад, "На сегодня" (study home) and "Перейти к тестам".

**Recall panel** ("Вспомни по-английски", retrieval mode only): an input `#recall-answer` (draft saved on input) and "Проверить". `answerRecall(value)`:

```js
const normalize=v=>norm(v).replace(/\.{3}|…/g,'...').replace(/[.!?]+$/,'').trim();
correct=[word.en,...(word.variants||[])].some(t=>normalize(t)===normalize(value));
hinted=Boolean(entry.recall.revealed);
entry.recall.answer={value,correct,hinted}; turned=true;
saveCard(id, correct?'correct':'again', false, {recall:true, hinted});
```

Feedback: "Верно / Нужно повторить: <en>". If hinted: "· Ответ был открыт до проверки; это тренировочная попытка." Only one answer is allowed per entry. The help text varies with `revealed`.

### 7.3 Tests (choice / typed), Spelling, Sentences

All three share `testsPage()` and differ by `view`.

**Setup**:
- Headings:
  - Tests: "Проверь, что можешь вспомнить без карточки. Ошибки попадут в повторение на сегодня."
  - Spelling: "По русскому переводу напиши английское слово… Подсказок по буквам нет."
  - Sentences: "Вставляй пропущенные…"
- Selects:
  - `#quiz-level` (scope)
  - `#quiz-type`, tests only: choice "Выбор перевода" / typed "Ввод английского слова" ("Ввод фразового глагола")
  - `#quiz-pool`: all "Вся колода" / studied "Уже встречались в занятиях" (= status ≠ new)
  - `#quiz-list`, `#quiz-tag`
  - `#quiz-size` (10–100, persisted to `progress.quizSize`)
- Availability text: "Вопросов/Заданий будет X из N доступных" or the empty text.
- Button "Начать тест →" / "Начать практику →".
- `testDeck() = active(inScope(quizScope)).filter(pool, sentences ⇒ cloze(word)!=null, list, tag)`.
- `startQuiz`: `shuffle(deck).slice(0, quizSize).map(w => makeQuestion(w, deck))`.

**makeQuestion**:

```js
if (view==="sentences") return {id, choices:[], typed:true, exercise: cloze(word)};
if (view==="spelling" || quizType==="typed") return {id, choices:[], typed:true};
const answers=new Set(glosses(word));               // glosses = ru.split(";").map(norm)
const different=shuffle(deck).filter(c=>c.id!==word.id), comparable=different.filter(c=>c.pos===word.pos);
for (const c of [...comparable, ...different]) {     // same-POS first
  if (glosses(c).some(m=>answers.has(m))) continue;  // no overlapping meanings among options
  glosses(c).forEach(m=>answers.add(m)); distractors.push(c.id); if (distractors.length===3) break;
}
return {id, choices: shuffle([word.id,...distractors]), typed: distractors.length<2};  // small deck ⇒ falls back to typed
```

Distractors come from the filtered test deck (free mode) or the whole collection (plan).

**Question UI**:
- Choice:
  - The prompt shows POS + **English**, and the 4 buttons show **Russian** translations.
  - Correct iff `value===word.id`.
  - After answering, buttons get the classes `correct`/`wrong`.
  - There is no ru→en choice mode and no audio-only mode.
- Typed (tests typed or fallback):
  - The prompt shows POS + Russian.
  - Hint line for non-phrasal, non-spelling questions: the cloze sentence joined by `___` · "Первая буква X".
  - If `en` contains "...": "Напиши английский шаблон; на месте переменных частей оставь многоточие (...)".
- Spelling: Russian prompt, no hints.
- Sentences:
  - The prompt is the sentence with a `···` gap.
  - Hint: "Подсказка · <sentenceHint||ru> · первая буква <answer[0]>", plus "Введи пропущенные части по порядку через пробел." for split exercises.
- Typed form: `#write-answer` (draft saved to `question.draft`), "Проверить", and "Не знаю" (`reveal-answer`; labelled "Показать ответ" in Sentences). Reveal is always recorded as incorrect.

**answerQuiz**:

```js
const acceptable = view==="sentences" ? [question.exercise.answer] : [word.en, ...(word.variants||[])];
const normalizeAnswer = a => isImage() ? norm(a).replace(/\.{3}|…/g,"...").replace(/[.!?]+$/,"").trim() : norm(a);
correct = !reveal && (question.typed ? acceptable.some(a=>normalizeAnswer(a)===normalizeAnswer(value)) : value===word.id);
saveCard(id, correct?"correct":"again", false, {recall: !planSession && view==="spelling", hinted: reveal});
```

- Matching is exact after normalization. There is no typo tolerance and no synonym acceptance.
- In Sentences only the exact inflected form from the sentence is accepted (e.g. "decided"). Variants are not accepted there.

**After answering**:
- Feedback "Верно" / "Правильный ответ" · en — ru (or sentenceHint), then the example (the sentence sample for Sentences, otherwise `word.example` + `exampleRu` + a ↗ credit link to `sources.html#examples`), and a Tatoeba credit line.
- Buttons: "✓ Знаю" (`master-quiz`: saveCard master, then `removeUnavailableFromQuiz`, which also regenerates choice questions that used the id as a distractor), favorite, and "Заметки и теги".
- Sentences also show the `memoryPractice` block.
- Pager: ← Назад / "Вперёд →" / "Показать результат →". Questions can be skipped.

**Result screen**:
- "Результат теста/практики — Здесь учитываются ответы с первой попытки", "R из T", the mistakes count, and "Без ответа: s".
- Buttons: ← Назад, "Повторить ошибки" (`startCards(mistakes, 'mistakes')`, where mistakes = incorrect answers that are still studyable) and "Новый тест" / "Новая практика" (`quiz-reset`).

### 7.4 Cloze generation (`cloze(word)`, `sentenceForms(word)`)

```js
sentenceForms(word): forms=wordData(word).forms; base=forms["Базовая"];
  inflections = (!base || norm(base)===norm(word.en)) ? all form values with "(...)" stripped, split on " / " : [];
  return unique([word.en, word.sentenceAnswer, ...variants, ...practiceForms, ...inflections]);
cloze(word):
  rotating = planSession?.kind==='review';               // review plan rotates samples daily; otherwise memoized in clozeCache
  samples = [own notes.personalExample, ...details.lexical.examples, original{word.example…}, ...examplesOf(word)]
            .filter(en).dedupeByExactEn();
  if rotating: rotate by (dayNumber(planSession.date) + sum(charCodes(word.id))) % samples.length;
  regex = longest-first forms, escaped, ['’] interchangeable,
          /(?<![\p{L}\p{N}'’-])(?:forms)(?![\p{L}\p{N}'’-])/iu
  for sample: if (sample===original && word.sentenceParts) → {parts:sentenceParts, answer:sentenceAnswer, sample, split:true}
              else if (sample.cloze) → {...sample.cloze, sample}
              else if regex matches → {parts:[before, after], answer:matchedText, sample}
```

`clozeCache` is cleared for a word when its details or personal practice are saved.

Coverage: words 4058/4058, phrasal 297/297, images 1770/1771 (`kick out` has none; see bugs).

### 7.5 Library / Избранное / Трудные (`libraryView` + `renderLibrary`)

Header: h1 = `names[view]`, plus "＋ Добавить слово" / "＋ Добавить глагол".

List toggle buttons (`library-list`): Все / Пул повтора / Избранное / Трудные. For Трудные the text "Сначала слова с наибольшим числом ошибок…" is shown.

Toolbar:
- `#library-query`: search on every input. Placeholders: "Например, opportunity или возможность" / "Например, give up или сдаваться".
- `#library-field` (searchFields).
- `#library-level`: full scopes, including Только A1/A2.
- `#library-status`: all + statuses.
- `#library-tag`.
- `#library-register` (Все пометки + registers).

Filter:
- list, then tag, then status, then register (`registerOf = details.register ?? wordData.register ?? []`).
- Query: normalized substring over the chosen field texts:
  - word: en + variants
  - translation: ru
  - example: examplesOf en/ru + personalExample
  - note: all note values
  - tag: wordTags

Sort:
- difficult → `difficultyOrder`.
- A query in field all/word → exact match (0), then prefix (1), then the rest (2). The sort is stable, so ties keep data order.
- Otherwise data order.

Page: 40 per page. Status line "Страница p из P · a–b из N" (or "Найдено: 0"). "Учить этот список" (`study-library` → `startCards(allResults, 'free')`) appears if any result is studyable. Pager.

Row: POS, en, badge, status label, ru, first example (en), and for Трудные "Ошибки: m из attempts". Then labels (register + tags). Actions: favorite, "Подробнее" (`word-details`), and "Вернуть в повторение" for known/paused words (sets status review, due today, toast "Возвращено в повторение").

Empty messages:
- favorites: "Отметь слово звёздочкой…"
- difficult: "Сюда попадут слова после ошибки…"
- otherwise: "По этим фильтрам ничего не нашлось."

Footer `<details>` per collection:
- words: CEFR-J and subtitle frequency, a "весь список слов с переводами (CSV)" link (`wordroom.csv`), and sources.
- phrasal: the source "Фразовые глаголы.txt".
- images: notes about the 22 pictures.

All of them link to `sources.html`.

### 7.6 Word dialog (`openWordDetails(id, openNotes)`)

- Header: POS, en, 🔊, "Закрыть".
- `pronunciation()`: personal or data `stress`, otherwise IPA as "/x/ · /y/", with `ˈ` highlighted in `<b class="stress-mark">` and the caption "ˈ перед ударным слогом". If there is none, a "Указать ударение" button (`word-stress`) opens notes mode, expands the lexical editor and focuses the stress input.
- Favorite button, ru, and labels.
- Body order: `openNotes` gives notes form + lexicalPanel. Otherwise: notePreview + lexicalPanel + notes form.
- **Notes form** (`#word-details-form`):
  - 4 textareas (noteFields, max 1000).
  - "Теги через запятую" (max 180).
  - Status select.
  - Register checkboxes.
  - `lexicalEditor`: `<details>` "Дополнить словарные поля" containing:
    - Stress input + "Вставить ˈ" (inserts at the caret).
    - "Формы слова".
    - Collocations / synonyms / antonyms / family inputs, each labelled "… через точку с запятой" (max 300).
    - "Не путать с", "Разные значения, по одному на строку", "Примеры, по одному на строку" (format "en — ru"; textareas max 950).
    - For phrasal POS: a "Разделяемость" select (grammarChoices) and "Что даёт частица".
  - Error line, "Сохранить".
- `saveWordDetails`:
  - Validates stress ("Поставь ˈ перед ударным слогом, например deˈcide.").
  - Saves `details = {...prev, notes, tags, register, lexical}` (the lexical block is replaced wholesale).
  - Clears the cloze cache, calls setWordStatus and store, closes the dialog.
  - `reopenAfterChange`: removes the word from the active card queue or quiz if it is no longer studyable.
  - Toast "Карточка сохранена".

### 7.7 notePreview

"Мои заметки" lists the filled fields as a `<dl>`, with a button "Редактировать" / "Добавить заметку" (`word-notes`).

### 7.8 memoryPractice ("Запоминаем в связке")

- Combinations: the first 3 unique values of `personal.collocations + phraseNotes.usage[en] + data.collocations`. If there are none, `contextChunks` from the examples (the matched form ±2 tokens).
- One bilingual example: the one containing `practicePhrase`, else the first.
- Form `#personal-practice-form`:
  - `#memory-phrase` (default `practicePhrase || combinations[0] || en`, max 160).
  - `#memory-example` textarea ("Мой пример из жизни", max 1000, `lang=en`).
  - "Сохранить мой пример" saves `details.practicePhrase` and `notes.personalExample` and shows the status "Пример сохранён".
- The personal example then becomes the first cloze candidate.
- Shown on the card back and after answering in Sentences.

### 7.9 lexicalPanel (dialog and card back)

In order:
1. Symbol panel (`word.symbol` large + ru).
2. "Как употреблять" (`studyNote`).
3. "Примеры": `examplesOf(word)` = (wordData.examples or the base example) + personal examples, deduped by `norm(en)`, personal first, max 5. Each shows en, ru, and Tatoeba links ("Tatoeba · author" / "перевод").
4. For POS "фразовый глагол": "Порядок слов и значение частицы" with Разделяемость (`personal.structure || word.structure || grammar[0]`) and Что даёт частица (`personal.particle || word.particleNote || grammar[1]`). The fallback text is "Можно указать в своей карточке."
5. "Коллокации и сочетания": personal + `phraseNotes.usage[en]` + data collocations (max 8), else "Сочетания из примеров" (context chunks).
6. `comparisonPanel`, only for POS глагол / фразовый глагол:
   - senses = `personal.senses`, else `phraseNotes.senses[en]` ([meaning, en, ru]), else `ru.split(";")`.
   - family = phrasal entries starting with "<firstWord> " (4 shown + `<details>` "Ещё N в этой группе").
   - Hidden if there is fewer than 2 senses and no family.
7. `imageComparisons` (images only): for each `word.comparisons` index, the source deck title + the members (en with a link, ru). 3 are shown, the rest in `<details>`.
8. Grid:
   - "Формы слова" (`personal.forms` as [["Мои формы", text]], else data forms, else "Словарная форма указана на карточке.").
   - Синонимы / Антонимы / Однокоренные слова (personal + data, max 8). `linkedWord` makes an item a clickable `lex-link` (`word-details`) if the headword exists in the **current collection** (`byHead` = first word per norm(en)).
   - "Не путать с" (`confusing`).

### 7.10 Favorites / Трудные views

These are the same library view with `libraryList` preset. Favorite = `details.favorite`. Difficult = `mistakes > 0`. The `toggleFavorite` button keeps focus, and in the dialog it updates in place.

### 7.11 Add word (`openAddWord` / `saveNewWord`)

Dialog "Добавить слово" / "Добавить фразовый глагол".

Fields:
- "На английском" (max 100, required).
- "Перевод" (max 240).
- Not phrasal: "Часть речи" (select of all POS present in WORDROOM_WORDS, default существительное) and "Уровень" (A1–B2, default A2).
- "Ударение для нового слова" + "Вставить ˈ".
- Tags, register.
- Lexical editor without stress.
- Tip: "Знак ˈ ставится перед ударным слогом. Для знакомого словарю слова ударение подставится автоматически."

Validation, in order:
- en and ru present, en contains a Latin letter, and phrasal needs a space → "Введи слово/фразовый глагол латиницей и его перевод."
- Duplicate (same norm en, norm ru and pos) → "Такая карточка уже есть в словаре."
- Stress required, unless an existing word with the same en and pos has ipa or stress → "Укажи ударение…"

On save:
- The word inherits `lexical` from that existing word.
- `details[id]={tags, lexical, register}`.
- Push, store, rebuild.
- Open the library with scope=custom and filters reset. Toast "«en» добавлено".

There is no edit or delete for custom words.

## 8. Speech (speech.js → `window.WORDROOM_SPEECH = {play, stop, available}`)

- Settings: `{voice:"heart", rate:1}` loaded from `wordroom-speech-v1`. The voice must be a string, and the rate must be in `[.75,.85,1,1.1,1.25]`.
- `play(word, onError, clipOverride)`:
  - `stop()`, then `clip = clipOverride ?? catalog.byId[word.id] ?? catalog.byText[normalize(word.en)]`. Here `normalize` means curly→straight quotes, trim, lowercase, collapse spaces.
  - If the voice is a neural id and a clip and `Audio` exist: `new Audio("audio/<voice>/<clip>.mp3")`, `playbackRate = rate`, `preservesPitch`, status "Загружаю озвучку…" → "Воспроизводится: <voice label>" → "Готово".
  - On `onerror` or a `play()` rejection (except AbortError): "Нейроголос не загрузился. Используется голос устройства." is passed to `onError` (app passes `toast`), then it falls back to the device voice.
  - Otherwise it uses `deviceSpeak`.
  - So custom words still get neural audio when their `en` matches an existing headword.
- `deviceSpeak(text)`:
  - English device voices (`lang` matches `^en([-_]|$)`) are ranked: name contains natural/neural 100, enhanced/premium 80, google 60; +10 if not localService; +5 if default.
  - Uses the selected `device:<voiceURI || name|lang>` or the top-ranked voice.
  - "..." and "…" are replaced with ", ". pitch = 1, rate from settings.
  - Errors other than canceled/interrupted → "Голос устройства недоступен…"
  - With no speechSynthesis → "Озвучка сейчас недоступна…"
- A `serial` token cancels stale callbacks. `stop()` pauses and unloads the audio and cancels synth. Stop is triggered by dialog close, `pagehide`, collection switch, and plan step change.
- Voice dialog (`#voice-dialog`):
  - Select with optgroups "Нейроголоса Wordroom" (catalog.voices) and "Голоса устройства". A placeholder option "(загрузка…)" covers a saved device voice whose voices are not loaded yet.
  - Rate select. A description explains neural vs device voices.
  - A sample phrase (preview uses `catalog.sample`), "Послушать пример", "Стоп", and a status line.
  - `voiceschanged` re-renders while the dialog is open. Changes are saved immediately.
- `app.say(id)` uses `WORDROOM_SPEECH.play(word, toast)`. A legacy fallback (no WORDROOM_SPEECH) uses SpeechSynthesis with `en-GB` if the register includes BrE, else `en-US`, at rate .85.
- `speechButton` renders only if `WORDROOM_SPEECH.available || 'speechSynthesis' in window`.

## 9. Routing, public API, events

**Hash routes** (study-bridge.js `route()` on load, `hashchange` and `popstate`):
- `#home` → dashboard.
- `#study/(words|phrasal|images)/<view>` (view ∈ names) → `open(collection, view)`.
- `#plan/(new|review)/(words|phrasal|images)` → `startPlan`.
- `#review-pool/(words|phrasal|images)` → `openReviewPool` (cards, scope all, list review, shuffled, retrieval mode).
- Anything else → dashboard.

On each `wordroom:study-render` the bridge rewrites the hash with pushState: plan → `#plan/…`, `reviewPool` → `#review-pool/…`, else `#study/c/view`. It also highlights the rail.

**`window.WORDROOM_STUDY`** (app.js):
- `openPlan({kind, collection})`, `closePlan()`.
- `summary()`: per-collection `{total, known, due, fresh, level, limit, dailyTag, favorite, difficult}`. It delegates to `WORDROOM_HOME_PROGRESS.summary({[collection]: progress})`; there is a fallback implementation in `dashboardSummary`.
- `state()`: `{collection, view, scope, finished, sessionMode: cards?.mode, reviewPool}`. In a plan: `{…, scope:"all", sessionMode:"plan", finished, plan:{kind, index, step, id, total, phase:"practice"|"translation"}}`.
- `scopes(collection)`: label maps.
- `open({collection, view="home", scope, action})`: openCollection, then set cards/quiz/library scope, then openSection. Actions: `"daily"` (→ bridge.startPlan new), `"add-word"`, `"review-pool"`.
- `configureDaily(collection, {limit, level, dailyTag})`: legacy; writes into the progress key.

**Other globals**:
- `WORDROOM_DASHBOARD_BRIDGE = {open(collection, view, scope, action, push), startPlan(kind, collection, push), openReviewPool(collection, push), home(push)}`
- `WORDROOM_LOAD_STUDY()`
- `WORDROOM_PLAN` (§6.1)
- `WORDROOM_MEMORY`
- `WORDROOM_SPEECH`
- `WORDROOM_HOME_PROGRESS = {summary, scopes, configureDaily}`
- `WORDROOM_HOME = {setWords(){}, complete(){}}` (no-op)

**Events**:
- `wordroom:progress`: after any progress write and after `introduce`. Causes the dashboard and plan to refresh.
- `wordroom:plan-change`: after plan save.
- `wordroom:study-render`: detail = `state()`.
- `wordroom:home-render`: dashboard grid repainted.
- `storage`: plan and dashboard reload on other-tab changes. **app.js does not listen.**

**Keyboard**: Space flips the card (§7.2). Focus is managed after every action: input, next button, or `#main`.

**interactions.js**:
- Clicking empty space on `.deck-card`, `.image-deck`, `.word-row` or `.hero` triggers the card's primary button (`.image-deck` → Карточки, `.word-row` → Подробнее). This is skipped on drag (>8 px) or text selection.
- Adds `data-surface-tone` / `data-control-tone` for styling through a document-wide MutationObserver.

## 10. Dashboard shell features (not in app.js, but they must survive)

- Top bar: logo, a focus music player (4 local tracks with waveform seek, prev/next/play, mute/volume, track select with genre), theme toggle, "Что нового" dialog (red dot until `seenIntro`), and an avatar (initials from `name`) that opens settings.
- Headline: greeting ("<name>, это твоё пространство"), WORDROOM wordmark (a disc that spins while the timer or music runs), "Моя заметка" (notes dialog).
- Stats: known total, review due total (sum of `candidates('review')`), minutes per session.
- Rail: Главная, Мои разделы, Карточки, Тесты, Spelling, Предложения, Словарь, Мои заметки, Настройки.
- "Мои разделы":
  - 3 collection cards (hard-coded titles, totals and SVGs, with known/total progress painted from `summary`).
  - Chip filters: Все разделы / A1–A2 / B1 / B2 / Мои материалы.
  - Search toggle and sort A–Z.
  - Opening a card goes to `bridge.open(id, 'home', level?)`.
- "План на сегодня" (§6.1).
- Focus timer: 15/25/45 min, start/pause/resume/reset, progress bar. Completed sessions are counted in `days[date].focusSessions`; a toast announces completion.
- Notes panel:
  - Goal (button opens settings).
  - Autosaved "Мысль на сегодня" (max 2000, with counter).
  - Notes dialog: add and delete notes, up to 500.
- Settings dialog: name (max 30), goal (max 160), duration.
- Footer link "Все режимы практики" → `#study/<current>/home`.

## 11. Bugs, dead code, UX problems

**Bugs (confirmed):**
1. **Library list "Пул повтора" crashes.** `actions["library-list"]("review")` calls `go("review")`. `"review"` is not in `libraryViews` or `pages`, so `pages[view]()` throws "pages[view] is not a function" and the breadcrumb becomes "… / undefined". Reproduced in the vm harness.
2. **Authored split clozes for images are never used.** `cloze()` dedupes samples by `en`, and the `original` object (no `.cloze`) is listed before the lexical sample that carries `.cloze`. All 46 authored clozes have the same text as `word.example`, so the authored version is always dropped. Result: separable phrasal verbs get a different sentence, and `kick out` gets no Sentences exercise at all.
3. **Translation matching penalizes the wrong thing.** A wrong pair calls `saveCard(enId, 'again')`: due becomes today, mistakes +1, lapses +1, `successes=0`, even when the user mis-clicked the Russian side. Correct pairs add an attempt.
4. **Free tests silently enrol words.** Any `correct`/`again` on a `new` word makes it `learning` with a due date, so a "Вся колода" test pours new words into the SRS pool.
5. **Inconsistent recall credit.** Free Spelling counts as recall (can grow the interval), but free typed Tests and plan Spelling do not.
6. **"Повторить" (hard) resets `memory.successes` to 0.** A single "hard" erases all interval progress.
7. **Double rating in review.** In review-pool or plan-review cards, the user can submit a recall answer and then also press Не знаю / Повторить / Знаю, which records 2 attempts and lets the second action override the first.
8. **`setWordStatus('new')` leaves stale history.** It keeps `attempts`, `mistakes` and `memory`, so a reset word stays in "Трудные" with its old memory state.
9. **Plan new-word candidates ignore level and scope.** They are the first N unseen words in A1-first order, and the old level/limit/dailyTag settings in progress are ignored. No placement test exists.
10. **Multi-tab overwrite.** app.js keeps `progress` in memory, has no `storage` listener, and writes the whole object on every change, so the last tab to write wins. `daily-plan.introduce()` also writes the same key behind app's back (app re-reads afterwards).
11. **Scope lost for library targets.** `WORDROOM_STUDY.open({scope})` followed by `openSection()` resets `libraryScope` to `all` when the target is a library view.
12. **Day rollover drops a running plan.** Midnight during a plan resets it to study home without any message.
13. **Plan "back" with skipped entries jumps forward again.** It can land on a skipped index 0, which `preparePlan` then skips forward.
14. **Custom image words cannot be placed in decks.** They get a meaningless CEFR `level` and no tags or groups, so they only appear under all/custom. Custom phrasal verbs with no same-`en` source get `groups:[]`, so they appear in no group deck.
15. **`crypto.randomUUID()` needs a secure context.** It may fail on some `file://` or plain-http hosts.

**Dead or legacy code:**
- `dailyPlan()` and `isDue` (used only there).
- `stat()` and `scopeName()`.
- Change handlers for `#daily-level`, `#daily-limit`, `#daily-tag` (no such elements exist).
- `actions["review-pool"]` (no element) and `actions.daily` (only reachable via `open({action:'daily'})`, which nothing calls).
- `configureDaily` in both app.js and home-progress.js (no caller).
- `progress.limit`, `progress.dailyTag` and `progress.level` are vestigial (level is only a default scope).
- In dashboard.js: `state.words`, the `data-trainer` handling, the `trainerURL` pointing to an external `*.chatgpt.site` domain for `file://`, `WORDROOM_HOME` no-ops, and `closeMenu`.
- In index.html: `#date-dialog` and `#status-menu` are never used, and `.plan-card` / `.track-event` CSS is unused.
- In interactions.js: the selectors `.plan-card [data-start-task]`, `.hero [data-action="daily"]` and `.home-daily-settings` match nothing.
- `theme.js` (used only by sources.html) defaults to **dark**, while the dashboard defaults to light.
- `imageData.decks[].groups` is unused.

**UX problems relevant to the rewrite:**
- Feature gaps:
  - No placement test or level detection; new learners always start at A1.
  - No listening ("на слух") exercise: audio exists for every entry, but no exercise is audio-only.
  - No ru→en multiple choice, and no English definitions (data has none).
  - No C1/C2 data.
  - No cross-collection linking of the same headword. Relations are rendered only as lists, and links only resolve inside the current collection; a graph or "Obsidian cloud" would need a unified lexeme id.
- Data and offline:
  - No backup, export or import of progress; everything lives in localStorage. Custom words cannot be edited or deleted.
  - ~7 MB of JS is loaded for any study view, and all collections load together.
  - Not offline-capable: no service worker, fonts come from Google, and the audio is ~100 MB.
- Navigation:
  - The section arrows, practice nav and collection tabs silently discard an in-progress card or quiz session. Switching collection resets every filter, and the study filters are not persisted.
  - Naming is inconsistent: "Сегодня" (breadcrumb) vs "Обзор" (nav).
  - "22 картинки" is hard-coded text.
- Exercises:
  - Answer checking has no typo tolerance and only the image collection strips punctuation. Sentences accept only the exact form, not variants.
  - The card direction setting is ignored in "Работа над ошибками".
  - Choice-test distractors come only from the filtered deck, so small decks silently degrade to typed questions.
  - `planPage` builds the step UI by regex-stripping HTML from other pages, which is fragile.
- Performance:
  - Every keystroke in library search recomputes `examplesOf` (Map + sort) for each of ~4k words.
  - `tagOptions` rescans all words on each render.
  - `interactions.js` observes the whole document (subtree + attributes) and re-queries all buttons on every mutation.
- Bundled text is out of date for the rewrite: the dashboard copy assumes a single local user, and storage-failure messages assume localStorage.

## 12. Rewrite checklist

- **Storage keys:** AGENTS.md says to keep the existing browser progress and notes keys. Migrate from `wordroom-progress-v1`, `wordroom-phrasal-progress-v1`, `wordroom-image-progress-v1`, `wordroom-classic-plan-v1`, `wordroom-speech-v1`, `wordroom-dashboard-v1`, `wordroom-focus-music-v1` and `wordroom-theme`, including:
  - legacy `mastered` and `stage` derivation
  - the `level` migrations A1/A2→A1-A2 and bridge→B1
  - custom ids `custom:<uuid>`
- **Scheduling:** keep the exact SRS semantics from §5. The tests are `scripts/check-memory-method.cjs` and `scripts/check-daily-plan.cjs`.
- **Plan flow:** keep the 4-step plan and the translation-matching finale (§6).
- **Retrieval mode:** keep its rules (recall input, `revealed` → hinted).
- **Cloze:** keep the algorithm and fix bug 2.
- **Attribution:** keep it (Tatoeba ids and authors on examples, sources.html, `Kokoro-LICENSE.txt`, `cmudict-LICENSE.txt`).
