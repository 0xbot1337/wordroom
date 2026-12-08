# Wordroom 2 — веб-приложение

PWA на Vite + Preact + @preact/signals. Работает без сервера (прогресс хранится в IndexedDB),
с сервером синхронизирует прогресс. Контракты данных — в `ARCHITECTURE.md`, дизайн — в `DESIGN.md`.

## Команды

Из корня репозитория (npm запускаем только через обёртку с блокировкой):

```sh
node tools/npm-locked.mjs run dev -w web     # dev-сервер (порт WEB_PORT или 5173, /api → API_PROXY или :8787)
node tools/npm-locked.mjs test -w web        # Vitest (jsdom)
node tools/npm-locked.mjs run build -w web   # сборка в web/dist
node web/scripts/make-icons.mjs              # пересобрать иконки PWA и favicon.svg
```

Переменные: `VITE_API_URL` — адрес API, если он не на том же домене (по умолчанию тот же origin).

## Структура

```
web/
  index.html            тема до первой отрисовки (localStorage 'wr-theme'), заглушка загрузки
  vite.config.js        base './', Preact, PWA (precache и runtime-кэши, §8), настройки Vitest
  scripts/make-icons.mjs  PNG-иконки 192/512/maskable/apple-touch и favicon.svg без зависимостей
  public/               icons/ (наши), data/ (генерирует пайплайн), audio|music|photos (медиа), licenses/
  src/
    main.jsx            старт: шрифты и стили → store.load() → миграция v1 → Telegram → роутер → App → PWA
    app.jsx             оболочка: рейл / верхняя панель + таб-бар + «Ещё», панель «Фокус», режим занятия
    routes.js           таблица маршрутов (ленивые import(), meta.session, заголовки)
    shell/              части оболочки: Chrome (рейл, панели, «Ещё»), RouteView, Lazy (загрузка и
                        ошибки), Hosts (Фокус, карточка слова в шторке), Status (офлайн, синхронизация),
                        effects (тема, заголовок, фокус, кнопка «Назад» Telegram, guard первого визита)
    styles/             tokens.css (все цвета/размеры/движение), base.css, layout.css, components.css
    components/         общие компоненты (index.js — все экспорты)
    lib/                логика без UI (ниже)
    views/<раздел>/     экраны разделов (по папке на раздел, каждый грузится отдельным чанком)
  test/                 Vitest: normalize, srs, session, migrate-v1, data, router, smoke-тест оболочки
```

### lib/

| модуль | что делает |
|---|---|
| `storage.js` | IndexedDB (idb-keyval, база `wordroom`/`kv`) с откатом в память; `storageKind`, `storageError` |
| `store.js` | сигналы `progress`, `settings`, `daily`, `reviews`, `focus`, `auth`…; `updateItem(s)`, `updateSettings`, отложенная запись 300 мс, очередь синхронизации, `onChange` |
| `srs.js` | FSRS (ts-fsrs): `rate`, `applyRating`, `isDue`, `retrievability`, `mapAnswer`, `cardFromLegacy` |
| `session.js` | чистая модель занятия: `buildDailyQueue` → `createSession` → `answer` → события |
| `study.js` | применение событий занятия к store (`applySessionEvents`, `recordReview`, избранное, статусы) |
| `normalize.js` | `normalize`, `matchAnswer` (альтернативы через `;`/`,`, варианты написания), `diffChars`, `audioKey` |
| `data.js` | загрузка `data/` по manifest.json с кэшем; `getLevel`, `getSearch`, `getDetails`, `resolveWord`; `DataError` с понятным текстом |
| `speech.js` | `play({ id, text })`: нейроголос (audio.json) → голос устройства; `isPlaying`, `playingKey` |
| `api.js`, `auth.js`, `sync.js` | запросы к серверу, вход/выход, синхронизация (LWW по `updatedAt`) |
| `offline.js` | скачивание уровня для офлайна, оценка места, `persist()` |
| `router.js` | hash-роутер `#/путь?query`, редиректы старых адресов, `navigate`, `back`, `useSessionMode` |
| `hotkeys.js` | `useHotkeys({ Space, Enter, '1', Escape… })` со слоями (диалог перекрывает страницу) |
| `toast.js`, `ui.js`, `theme.js`, `telegram.js`, `hooks.js`, `labels.js`, `date.js`, `migrate-v1.js` | уведомления, общие сигналы оболочки, тема, Telegram Mini App, хуки, русские подписи, даты, импорт старого сайта |

## Как добавить экран

1. Создай `src/views/<раздел>/<Экран>.jsx` с `export default function Экран({ params, query, route })`.
2. Добавь строку в `src/routes.js`:
   ```js
   { path: '/stats/:period(week|month)', name: 'stats-period', title: 'Статистика', load: () => import('./views/stats/Stats.jsx') },
   ```
   `title` попадает в `document.title` и в верхнюю панель на телефоне. Маршрут-ловушка `not-found` всегда последний.
3. Если экран — занятие без оболочки, поставь `meta: { session: true }`. Если в режим занятия
   переходит только часть экрана (идёт тест, идёт аудирование), вызови `useSessionMode(running)`.
4. Ссылки — обычные `<a href="#/library">` (или `href('/library')`), переходы из кода — `navigate('/word/' + encodeURIComponent(id))`.
   Не используй якоря вида `href="#id"`: их перехватит роутер.
5. Пункт меню, если нужен, — в `src/shell/nav.js`.

Экран перемонтируется, когда меняется путь (`/word/a` → `/word/b`); изменение query (`?q=…`) только
перерисовывает его. Пока чанк грузится дольше 300 мс, оболочка показывает скелетон; ошибка загрузки
или падение экрана показывают понятное сообщение с кнопкой «Попробовать ещё раз».

### Контракты оболочки для владельцев разделов

- `views/onboarding/guard.js` — `default export guard({ route, settings, progress, firstRun })`
  возвращает путь для перенаправления (replace) или `null`. Вызывается до первой отрисовки
  (`firstRun: true`) и после каждой смены пути. Сейчас всегда `null`.
- `views/focus/FocusPanel.jsx` — `default export FocusPanel({ variant: 'column' | 'sheet' })`.
  Колонка на ≥ 1280 px, шторка на меньших экранах; в режиме занятия панель не показывается и
  размонтируется — плеер музыки держи в модуле (а не в состоянии компонента), если музыка должна
  продолжаться.
- `views/word/Word.jsx` — получает `variant: 'sheet'`, когда открыт в шторке (`openWordSheet(id)` из
  `lib/ui.js`, его вызывает `<WordLink sheet>`): без `.page` и без `<h1>`.
- `views/map/LocalGraph.jsx` — `default export LocalGraph({ id })`, граф соседей слова.
- `lib/ui.js`: `pageTitle` — заголовок верхней панели телефона (сбрасывается при переходе).

## Соглашения

- **Только токены.** Цвета, отступы, радиусы, длительности — переменные из `tokens.css`; сырых hex в
  компонентах нет. Тёмная тема — `[data-theme='dark']` или системная, Telegram подставляет свои цвета.
- **Компоненты из `components/index.js`.** `IconButton` всегда с `label`; диалоги и шторки — `Dialog`/`Sheet`
  (ловушка фокуса, Esc, возврат фокуса). Кнопки и ссылки — настоящие `<button>`/`<a>`.
- **Тексты по-русски, на «ты»**, глаголами, без восклицательных знаков в системных сообщениях;
  ошибка говорит, что случилось и что делать (DESIGN.md §8). Числа — через `plural()`/`countLabel()` из `labels.js`.
- **Состояние** — сигналы из `lib/store.js`; меняй только через `update*`, тогда запись в IndexedDB и
  синхронизация произойдут сами. Чтение `.value` в рендере подписывает компонент.
- **Данные** — только через `lib/data.js` (кэш, понятные ошибки). Проверка ответов — только `matchAnswer`.
- **Клавиатура в занятиях:** Space — перевернуть/повторить звук, 1–4 — варианты/оценки, Enter — проверить/дальше,
  Esc — закрыть (с подтверждением, если пропадёт прогресс). Подсказки `<Kbd>` скрыты на сенсорных экранах.
- **Движение:** только в ответ на действие; `prefers-reduced-motion` уже учтён в стилях компонентов.
- **Офлайн:** не добавляй в precache аудио, музыку, фото и все уровни; новые типы файлов в `data/`
  кэшируются правилом CacheFirst автоматически.
- **Тесты** кладём в `web/test/*.test.js(x)`; логику держим в `lib/` чистой, чтобы её можно было тестировать без DOM.
