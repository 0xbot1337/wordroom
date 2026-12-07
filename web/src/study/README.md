# study/ — движок занятий (UI)

Упражнения, плеер занятия, итог, карточка слова. Используется экранами «Учить», «Повторение»,
«Тренировка», «Аудирование», страницей слова и шторкой слова. Логика шагов — в `lib/session.js`,
расписание — в `lib/srs.js`, запись прогресса — в `lib/study.js` и `lib/store.js`; эта папка
связывает их с интерфейсом и не хранит собственного состояния.

```js
import { SessionPlayer, loadCollection, WordDetails, WordSheet } from '../../study/index.js';
```

`index.js` подключает `study.css`, поэтому отдельно стили импортировать не нужно. Стили используют
только токены из `styles/tokens.css`.

## Общая форма данных

Все компоненты работают с одной формой элемента, поэтому им всё равно, откуда слово: из словаря,
из фразовых глаголов, из «Образов» или из своих слов. Адаптеры лежат в `adapters.js`.

**StudyItem**

```
{ key: 'words:A1:you', collection: 'words'|'phrasal'|'images'|'custom', id: 'A1:you',
  en, ru, pos, posLabel?, level: 'A1'…|null, lsrc, tag?, band, ipa, audio, ex, exRu, variants: [],
  sentenceHint?, sentenceAnswer?, sentenceParts?, practiceForms?, examples?,
  details: () => Promise<Details|null> }
```

- `band` — группа для дистракторов: уровень у слов, первая группа у фразовых и «Образов».
- `tag` — подпись-чип вместо уровня (частица фразового глагола, колода «Образов»).

**Details** — подробные данные из ARCHITECTURE §2.5 (у фразовых и «Образов» — из старого lexicon):

```
{ ipa: {uk, us}|null, senses: [{pos, def, ru, ex}], examples: [{en, ru, src, sid, author, ruSid, ruAuthor, cloze?}],
  synonyms, antonyms, family, related, collocations: string[], confusing, register: string[],
  forms: [{label, value, base?}], phrasal?, studyNote?, symbol?, comparisons?, tags? }
```

**Адаптеры**

| Функция | Что делает |
|---|---|
| `adaptWord(row, {level})` | строка файла уровня → StudyItem |
| `adaptPhrasal(entry, phrasalJson)` | запись phrasal.json → StudyItem |
| `adaptImage(entry, imagesJson)` | материал «Образов» → StudyItem |
| `adaptCustom(progressItem)` | своё слово → StudyItem; подробности берутся у словарного слова с тем же написанием |
| `loadCollection('words', {levels})` | целая коллекция; без `levels` — уровень ученика |
| `loadCollection('phrasal' \| 'images' \| 'custom')` | целая коллекция |
| `makeCollection(items)`, `mergeCollections(...)` | `{ id, items, byKey, get(key) }` |
| `resolveItem(key, collection?)`, `resolveItems(keys, collection?)` | элемент по ключу: из коллекции, иначе из файлов данных |
| `loadDetails(item)`, `useDetails(item)`, `prefetchDetails(items)` | Details с кэшем; при ошибке возвращают `null` |

## SessionPlayer

```jsx
<SessionPlayer queue={queue} collection={collection} title="Повторение" mode="review" onExit={(stats) => …} />
```

**Пропсы**

| Проп | Значение |
|---|---|
| `queue` | `{ reviews, fresh }` из `buildDailyQueue()`, массив ключей или StudyItem (тренировка: по одной карточке на элемент), либо готовая сессия `createSession()` / `createPracticeSession()` |
| `collection` | откуда брать элементы и дистракторы; недостающее загружается само. Если в коллекции меньше 24 элементов, пул дистракторов догружается по уровням и коллекциям очереди |
| `title` | заголовок занятия (h1 для скринридера, итог) |
| `mode` | `'daily' \| 'learn' \| 'review' \| 'practice'` |
| `exercise` | вид тренировки: `cards`, `quiz`, `spelling`, `sentences`, `listening`, `dictation`, `mixed` |
| `goal` | засчитывать ли занятие в дневную цель; по умолчанию да для `daily` и `learn` |
| `onExit(stats)` | выход; по умолчанию `back('/')` |
| `onMore()` | кнопка «Ещё 10 слов»: вернуть новую очередь (или промис) — занятие продолжится здесь же. Без `onMore` кнопки нет |
| `moreLabel` | другая подпись этой кнопки |
| `rng`, `now` | для тестов |

`queue` читается один раз при монтировании. Чтобы начать другое занятие, меняй `key`.

**Как идёт занятие**

- Новое слово проходит шаги: знакомство (IntroCard) → выбор перевода → аудирование → ввод слова.
- Ошибка возвращает шаг через 3–5 карточек. «Снова» на повторении ставит слово на переучивание.
- Повторение выбирает вид упражнения по стабильности карточки (`chooseExercise`).

**Запись ответа**

Ответ записывается при переходе дальше: по «Дальше», по оценке карточки или при закрытии, если ответ
уже дан. Каждая запись обновляет:

- элемент прогресса: `status`, `card`, `firstSeen`, `updatedAt`;
- журнал `reviews` с `mode` (`card`, `choice`, `type`, `listen`, `sentence`) и `ms`;
- счётчики дня `newDone` / `reviewsDone`;
- серию дней (`lib/study.js`).

Минуты считаются по активному времени: на одну карточку засчитывается не больше 2 минут. Они
записываются в конце занятия или при выходе.

**Оценка ответа** (`mapAnswer` в `lib/srs.js`)

| Ответ | Оценка |
|---|---|
| ошибка | 1 |
| с подсказкой или со второй попытки | 2 |
| верно | 3 |
| быстро, меньше 4 с, на зрелой карточке | 4 |

Флеш-карточка оценивается самим учеником (1–4).

**Тренировка** (`mode="practice"`) не раздувает расписание:

| Слово | Что записывается |
|---|---|
| «Знаю» / «Отложено» | ничего |
| пора повторять | полноценное повторение (+1 к `reviewsDone`) |
| ещё ни разу не запланировано | первое повторение FSRS |
| запланировано на будущее | только ошибка («Снова»), чтобы слово вернулось сегодня |

**Интерфейс занятия**

- Сверху тонкая панель: «Закрыть», прогресс, счётчик.
- Esc или «Закрыть» после первого ответа спрашивают «Закончить занятие?». Ответы уже сохранены.
- В конце показывается SessionSummary: процент верных, выучено новых, повторено, время, сколько слов
  завтра и на неделе, список ошибок.
- Кнопка «Подробнее» в любом упражнении открывает WordSheet. Пока шторка открыта, клавиши занятия
  не работают.
- Haptics идут через `lib/telegram.js`: success или error на ответ.

## Упражнения

Все упражнения принимают `item` и `details` (может быть `null`, пока данные грузятся) и колбэки:

- `onAnswer(result)` — ответ дан;
- `onNext()` — перейти дальше;
- `onDetails()` — открыть «Подробнее».

`result` выглядит так: `{ correct, hinted?, retried?, rating?, known?, ms, value? }`.

Обратная связь показывается в `role="status"` / `aria-live="polite"`. Фокус переходит между шагами
так: заголовок или поле → после ответа кнопка «Дальше» (Enter). Все цели касания не меньше 44 px.

| Компонент | Пропсы | Клавиши |
|---|---|---|
| `IntroCard` | `autoplay` (по умолчанию из настроек) | Space — слушать, Enter — «Учить», K — «Уже знаю» |
| `FlashCard` | `direction: 'en-ru' \| 'ru-en'`, `card` (для интервалов), `now` | Space или Enter — перевернуть, 1–4 — оценка |
| `ChoiceExercise` | `direction: 'en-ru' \| 'ru-en' \| 'audio-en'`, `options` или `pool`, `synonyms`, `rng` | 1–4 — выбор, Enter — дальше, Space — повторить звук |
| `TypeExercise` | `prompt: 'ru' \| 'def' \| 'audio'`, `allowHint` | Enter — проверить или дальше, Space — повтор (вне поля) |
| `ListenExercise` | `mode: 'choose' \| 'dictation' \| 'sentence'`, `task: 'translate' \| 'gap' \| 'auto'`, `pool` | Space — повтор, кнопка «Медленнее» (0,75×) |
| `SentenceExercise` | `notes`, `rotate: 'YYYY-MM-DD'`, `cloze`, `allowHint` | Enter |

**ChoiceExercise**

Дистракторы подбирает `pickDistractors`. Порядок поиска: та же группа и часть речи → та же часть
речи → та же группа → остальные. Никогда не берутся синонимы ответа, то же слово, совпадающий после
`normalize` текст или пересекающиеся русские значения. Если вариантов меньше двух, упражнение
превращается в ввод слова.

**TypeExercise** (и ввод в Sentence/Listen через `TypedAnswer`)

- Проверка: `matchAnswer` с вариантами написания.
- «Подсказка» открывает буквы, ответ считается `hinted`.
- Опечатка показывает разбор по буквам и даёт одну повторную попытку (`retried`).
- Ошибка показывает ответ с разбором; ответ нужно один раз перепечатать («Пропустить» тоже есть).

**SentenceExercise**

Перенесена логика старого сайта:

- пропуск — та форма слова, что стоит в предложении (формы из словаря или правильные окончания);
- фразовые глаголы: `sentenceHint` / `sentenceAnswer` / `sentenceParts`;
- «Образы»: `cloze` в примерах и `practiceForms`;
- первым берётся личный пример ученика, при `rotate` пример меняется раз в день.

Чистые функции: `buildCloze`, `hasSentence`, `fallbackCloze`.

## WordDetails и WordSheet

```jsx
// страница слова (views/word/Word.jsx)
<WordDetails id={params.id} variant={variant} />
// любой коллекции
<WordDetails collection="phrasal" id="give-up" />
// шторка из упражнения или списка
<WordSheet open={open} onClose={close} item={item} />   // или collection + id
```

WordDetails показывает:

- значения с определениями и примерами (ссылки на Tatoeba с авторами), формы;
- синонимы, антонимы и однокоренные (ссылками), сочетания, «Не путать», стиль;
- заметки ученика: ассоциация, как запомнить, свой пример, источник;
- свои списки: сочетания, синонимы, антонимы, однокоренные;
- пометки и теги, «В избранное», «Трудное»;
- статус: Новое / Учу / Повторяю / Знаю / Отложено;
- данные FSRS: следующее повторение, стабильность.

В шторке связанные слова открываются на месте, с кнопкой «Назад».

## Примеры

```jsx
// «Учить» и дневное занятие
const queue = buildDailyQueue({ items: progress.value, levelWords, settings: settings.value, done: daily.value });
<SessionPlayer queue={queue} collection={await loadCollection('words')} title="Новые слова" mode="learn" onMore={nextTen} />

// «Повторение»: только reviews
<SessionPlayer queue={{ reviews: queue.reviews, fresh: [] }} title="Повторение" mode="review" />

// «Тренировка»: свой набор и вид упражнения
<SessionPlayer queue={keys} collection={col} title="Тренировка: правописание" mode="practice" exercise="spelling" />

// «Аудирование»
<SessionPlayer queue={keys} title="Аудирование" mode="practice" exercise="listening" />  // или "dictation"
```

## Тесты

- `test/study-logic.test.js`: адаптеры, дистракторы, пропуски в предложениях, шаги и requeue,
  оценки, политика записи тренировки, итог.
- `test/study-ui.test.jsx`: упражнения в jsdom, полный проход SessionPlayer с записью в store,
  закрытие с подтверждением, WordDetails.
