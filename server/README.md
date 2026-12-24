# Wordroom — сервер

Сервер Wordroom 2: API на Fastify 5 + PostgreSQL 18. Он хранит аккаунты (почта и пароль или Telegram),
синхронизирует прогресс между устройствами, ищет по словарю и отдаёт собранное веб-приложение
(`web/dist`) с правильными заголовками кеширования. Контракты API и схемы базы — в
[`ARCHITECTURE.md`](../ARCHITECTURE.md), §5–§7.

Без сервера сайт тоже работает: прогресс хранится в браузере (IndexedDB). Сервер нужен только для входа
в аккаунт, синхронизации и Telegram Mini App.

## Структура

```
server/
  src/index.js        запуск: listen, корректная остановка, Telegram-бот
  src/app.js          buildApp({config}) — сборка Fastify (тесты используют её же)
  src/config.js       переменные окружения
  src/db.js           пул pg и транзакции
  src/auth/           пароли (scrypt), токены, сессии
  src/routes/         health, auth, me, sync, words, stats
  src/telegram.js     проверка initData Mini App
  src/bot.js          бот: /start с кнопкой «Открыть Wordroom», кнопка меню
  src/mailer.js       письма для сброса пароля (src/smtp.js — SMTP-клиент без зависимостей)
  src/static.js       раздача web/dist, кеширование, SPA-fallback
  migrations/*.sql    схема базы (применяются по порядку)
  scripts/migrate.js  применить миграции
  scripts/seed-words.js  загрузить словарь из pipeline/out/words.ndjson
  scripts/daily-bot.js   ежедневные сообщения в Telegram, запускает cron (логика в src/daily-bot.js)
  test/*.test.js      интеграционные тесты (node --test)
```

## Запуск на машине разработчика

Node и PostgreSQL на этой машине не в PATH. В PowerShell подключи их для текущего окна:
`. .\tools\env.ps1`. В bash: `export PATH=/c/Users/PC/tools/node:$PATH`.
Команды npm запускай по одной (или через `node tools/npm-locked.mjs <аргументы>`).

1. Запусти базу (PostgreSQL 18, порт 5432, база `wordroom`, пользователь `wordroom`):
   ```
   powershell tools/start-db.ps1
   ```
2. Создай `server/.env` из шаблона и впиши пароль из `C:/Users/PC/tools/pg-wordroom-password.txt`:
   ```
   cp .env.example server/.env
   ```
   Минимум: `DATABASE_URL=postgres://wordroom:<пароль>@localhost:5432/wordroom`, `PORT=8787`,
   `NODE_ENV=development`. Файл `server/.env` в git не попадает.
3. Примени миграции (повторный запуск ничего не меняет):
   ```
   npm run db:migrate
   ```
4. Загрузи словарь. Файл `pipeline/out/words.ndjson` собирает `npm run data`. Загрузка идемпотентна:
   повторный запуск только обновляет изменившиеся слова и печатает счётчики.
   ```
   npm run db:seed
   ```
   Другой файл: `npm run db:seed -- путь/к/words.ndjson` или переменная `WORDS_FILE`.
5. Запусти сервер с автоперезапуском при изменениях:
   ```
   npm run dev:server
   ```
   Проверка: http://127.0.0.1:8787/api/health → `{"ok":true,"db":true,"version":"2.0.0"}`.
   Если `web/dist` собран (`npm run build`), сервер отдаёт и сайт: http://127.0.0.1:8787/.
6. Фронтенд в режиме разработки: `npm run dev` (Vite проксирует `/api` на порт 8787).

Остановить базу: `powershell tools/stop-db.ps1`.

### Локаль базы и поиск по-русски

`pg_trgm` видит кириллицу, только если `LC_CTYPE` базы — настоящая UTF-8-локаль, а не `C`. С `C` нечёткий
поиск по русским переводам не работает (остаётся поиск по началу слова), и сервер пишет об этом
предупреждение при старте. Docker-образы PostgreSQL и управляемые базы обычно создаются с `en_US.UTF-8`
— там всё в порядке. Локальную базу разработки можно пересоздать так (данные в ней пропадут; затем
снова `npm run db:migrate` и `npm run db:seed`):

```
psql -U postgres -c "DROP DATABASE wordroom" -c "CREATE DATABASE wordroom OWNER wordroom TEMPLATE template0 ENCODING 'UTF8' LOCALE 'en-US'"
psql -U postgres -d wordroom -c "CREATE EXTENSION pg_trgm" -c "CREATE EXTENSION citext"
```

На Linux вместо `en-US` — `C.UTF-8` или `en_US.UTF-8`. Тестовая база `wordroom_test` создаётся с такой
локалью автоматически.

### Тесты

```
npm test -w server
```

Тесты создают отдельную базу `wordroom_test` (через суперпользователя `postgres`, пароль из
`C:/Users/PC/tools/pg-postgres-password.txt`), подключают расширения `pg_trgm` и `citext`, применяют
миграции и удаляют базу в конце каждого файла. Рабочую базу `wordroom` и `server/.env` они не трогают.
Если PostgreSQL не запущен, тесты пропускаются с понятным сообщением (в CI — падают).
В CI суперпользователь задаётся переменной `TEST_ADMIN_DATABASE_URL`.

Покрыто: регистрация, вход, выход, `me`, неверный пароль, истечение и продление сессии, Bearer-токен,
смена пароля, сброс пароля по ссылке, удаление аккаунта, синхронизация (last-writer-wins, курсор `since`,
удаления, лимиты, постраничная выдача), дедупликация повторений, Telegram initData (верная, поддельная,
просроченная), поиск по словарю после загрузки, статистика, ограничение частоты входа, CSP, CORS и
защита от CSRF, раздача статики и заголовки кеша, SMTP-клиент и бот (с поддельными серверами).
`test/security.test.js` и `test/hardening.test.js` закрепляют исправления из ревью безопасности: обход лимитов,
блокировка аккаунта после неудачных входов, проверка сессии до чтения тела, очередь синхронизации,
заголовки кеша, CSP, проигравшие ключи синхронизации, лимит писем сброса, SMTP без TLS, таймауты базы.

## Переменные окружения

Полный шаблон с комментариями — [`.env.example`](../.env.example).

| Переменная | По умолчанию | Назначение |
|---|---|---|
| `DATABASE_URL` | — (обязательна) | строка подключения к PostgreSQL |
| `NODE_ENV` | `development` | `production` включает Secure-cookie, прячет ссылки сброса из лога, а при https-`PUBLIC_URL` — ещё `upgrade-insecure-requests` |
| `PORT` | `8787` | порт HTTP |
| `HOST` | `localhost` (dev: 127.0.0.1 и ::1), `0.0.0.0` (prod) | адрес, на котором слушать |
| `PUBLIC_URL` | — | публичный https-адрес сайта: ссылки в письмах, кнопка Mini App, CSP `connect-src` |
| `ALLOWED_ORIGINS` | — | сайты (через запятую), которым разрешён CORS с credentials, например `https://<user>.github.io` |
| `COOKIE_SECURE` | `true` в production | флаг Secure у cookie `wr_session` |
| `SESSION_DAYS` | `60` | срок жизни сессии (продлевается при использовании) |
| `TRUST_PROXY` | выкл. | за обратным прокси: `true`, число хопов или список IP; нужно для верного IP в лимитах |
| `TELEGRAM_BOT_TOKEN` | — | токен бота от @BotFather: вход через Mini App и бот |
| `TELEGRAM_BOT` | `true` | `false` — не запускать бота в этом процессе (для второй и следующих копий сервера) |
| `SMTP_URL` | — | `smtps://user:pass@host:465` или `smtp://user:pass@host:587` (STARTTLS); без TLS письмо уходит только на localhost или с `?tls=optional` |
| `MAIL_FROM` | `noreply@<хост PUBLIC_URL>` | отправитель писем |
| `WEB_DIST` | `../web/dist` | папка собранного сайта (относительно `server/`) |
| `LOG_LEVEL` | `info` | уровень логов pino |
| `RATE_LIMIT_MAX` | `300` | запросов к API в минуту с одного IP (IPv6 — с одной сети /64) |
| `AUTH_RATE_LIMIT_MAX` | `10` | запросов в минуту с одного IP к каждой точке входа (login, register, reset, telegram, смена пароля) |
| `WORDS_FILE` | `pipeline/out/words.ndjson` | файл словаря для `db:seed` |

Только для docker compose: `POSTGRES_PASSWORD`, `HTTP_BIND`, `HTTP_PORT`, `DOMAIN`, `MIGRATE_ON_START`.

## API: что важно знать фронтенду

Точки входа — в `ARCHITECTURE.md` §5. Дополнения к контракту:

- Ошибки: `{ "error": { "code": "...", "message": "текст по-русски" } }`. Коды: `unauthorized`,
  `invalid_credentials`, `email_taken`, `weak_password`, `wrong_password`, `reset_invalid`,
  `telegram_invalid`, `telegram_expired`, `telegram_disabled`, `invalid_request`, `invalid_json`,
  `value_too_large`, `payload_too_large`, `quota_exceeded`, `rate_limited`, `too_many_attempts`,
  `sync_busy`, `busy`, `clock_skew`, `forbidden_origin`, `not_found`, `unavailable`, `internal`.
- `429 too_many_attempts` у входа: 20 неудачных попыток в этот аккаунт за 15 минут (с любых IP) — вход в него
  закрыт до конца окна (заголовок `Retry-After`), даже с верным паролем. Сброс пароля снимает блокировку.
- `429 sync_busy` / `busy`: синхронизация или статистика этого аккаунта уже выполняется (одна за раз, ещё
  три ждут). Повтори через несколько секунд. `503 unavailable` — база перегружена, тоже повтори позже.
- Ответы API идут с `Cache-Control: no-store` (поиск и карточки слов — `public, max-age=3600`).
- Без действующей сессии защищённые маршруты отвечают `401` ещё до чтения тела запроса.
- `user` везде одинаковый: `{ id, email, name, telegram: {id, username} | null, hasPassword, createdAt }`.
- Регистрация отвечает `201`, остальное — `200`.
- Токен сессии приходит и в cookie `wr_session` (httpOnly, `Path=/api`), и в теле ответа. Если сайт и API на
  разных доменах (GitHub Pages + этот сервер) или внутри Telegram, используй `Authorization: Bearer <token>`:
  cookie с `SameSite=Lax` в межсайтовые запросы не уходят.
- Ссылка сброса пароля: `<PUBLIC_URL>/#/reset?token=<43 символа>`. Токен живёт 60 минут и работает один раз;
  после сброса все сессии пользователя закрываются. При смене пароля закрываются все сессии, кроме текущей.
- `DELETE /api/me`: если у аккаунта есть пароль, нужен `{ "password": "..." }`; аккаунту только с Telegram
  пароль не нужен.
- Синхронизация (`GET/POST /api/sync`):
  - ключи: `^(p:(words|phrasal|images|custom):.{1,200}|settings|daily|focus)$`; `updatedAt` — целое число мс;
    значение до 64 КБ; за один POST до 5000 `items` и 20 000 `reviews`; тело POST до 8 МБ;
  - удаление: `{ key, deleted: true, updatedAt }` — сервер хранит «надгробие» с `value: null`;
  - при равном `updatedAt` побеждает значение на сервере; проигравшие ключи возвращаются в ответе с серверным
    значением, чтобы устройство сошлось. Клиент должен принять такое значение и при равном `updatedAt`
    (сервер — арбитр), иначе устройства разойдутся. Если проигравших слишком много для одной страницы,
    остаток получает новый `rev` и приходит со следующими страницами (`more: true`);
  - `updatedAt` или `t` больше чем на сутки впереди часов сервера — `400 clock_skew`, запрос не применяется;
  - ответ содержит `more: true`, если изменений больше одной страницы (5000 ключей / 20 000 повторений).
    Тогда `rev` указывает на конец страницы: сохрани его как курсор и повтори синхронизацию, пока `more` не
    станет `false`. Клиент, который просто сохраняет `rev`, ничего не теряет — остаток придёт в следующий раз;
  - в ответе есть `accepted: { items, reviews }` — сколько записей принято.
- `GET /api/stats?tz=<new Date().getTimezoneOffset()>` (минуты, для Москвы `-180`) →
  `{ streak, today: {date, count}, reviewsByDay: [{date, count}] ×90, totalReviews, known, learning }`.
  День засчитывается в серию, если в нём не меньше 10 повторений или в `daily` отмечено `goalMet`; если
  в `daily` есть актуальная `streak` (последняя активность сегодня или вчера), берётся большее значение.
- `GET /api/words/search?q=&limit=` (limit 1–50, по умолчанию 20): точное совпадение, потом начало
  английского слова, потом начало русского перевода (по частоте), потом похожие по триграммам.

## Безопасность

- Пароли: scrypt (N=2^15, r=8, p=1, соль 16 байт на пользователя), сравнение за постоянное время; при
  неизвестной почте тратится то же время. Пароль — от 8 до 256 символов. Сообщение при ошибке входа
  одно: «Неверная почта или пароль.»
- Токены сессий и сброса: 32 случайных байта (base64url); в базе хранится только sha256.
- Cookie: `wr_session`, httpOnly, `SameSite=Lax`, `Secure` в production, `Path=/api`.
- Все маршруты проверяют вход JSON-схемами; тело до 64 КБ (sync — до 8 МБ), запрос целиком — за 2 минуты;
  принимается только JSON. Сессия проверяется до чтения тела. NUL, битые суррогаты и вложенность глубже
  32 уровней отклоняются с `400`.
- Лимиты: 300 запросов к API в минуту с IP, 10 в минуту на каждую точку входа (IPv6 считается по сети /64;
  решает найденный маршрут, а не текст URL, так что `/%61pi/...` лимит не обходит). 20 неудачных входов в
  один аккаунт за 15 минут закрывают вход в него до конца окна. Письма сброса — не чаще раза в минуту и не
  больше пяти в час на адрес. Синхронизация и статистика одного аккаунта выполняются по одной. Статика не
  ограничивается; `/api/health` тоже, но база проверяется не чаще раза в секунду.
- Запросы к базе из сервера ограничены 30 секундами (`statement_timeout`).
- Helmet: CSP `default-src 'self'`; скрипты — свои, `https://telegram.org` и хеши встроенных скриптов
  `index.html`; воркеры — `self` и `blob:`; картинки — `self`, `data:`, `blob:`; `connect-src` — `self` и
  `PUBLIC_URL`; `frame-ancestors` разрешает `web.telegram.org` (там Mini App открывается во фрейме).
- CORS только для `ALLOWED_ORIGINS` (в development — ещё для localhost). Изменяющие запросы с чужим
  `Origin` отклоняются (защита от CSRF).
- В логах нет токенов, паролей и cookie. Ссылка сброса пишется в лог только в development без SMTP.
- Ответы API не кешируются (`no-store`), ошибки — тоже.
- Письмо со ссылкой сброса уходит только по TLS (кроме SMTP на localhost или с `?tls=optional` в `SMTP_URL`).

## Развёртывание

Образ один: `Dockerfile` собирает сайт (`npm ci && npm run build -w web`) и запускает сервер, который
отдаёт и API, и сайт. Контейнер работает не от root, при старте применяет миграции
(`MIGRATE_ON_START=true`), проверка здоровья — `GET /api/health`.

### VPS с docker compose

1. Установи Docker с плагином compose, склонируй репозиторий.
2. `cp .env.example .env` и заполни: `POSTGRES_PASSWORD` (только буквы, цифры, `-_.`),
   `PUBLIC_URL=https://твой-домен`, при необходимости `TELEGRAM_BOT_TOKEN`, `SMTP_URL`, `MAIL_FROM`.
3. Направь A-запись домена на сервер. Для HTTPS с автоматическим сертификатом (Caddy + Let's Encrypt) впиши
   `DOMAIN=твой-домен`, затем:
   ```
   docker compose --profile https up -d --build
   ```
   Со своим прокси (nginx на хосте): `docker compose up -d --build` — порт 8787 опубликован только на
   127.0.0.1. Compose по умолчанию ставит `TRUST_PROXY=1` (один прокси перед сервером). Если открываешь порт
   наружу без прокси (`HTTP_BIND=0.0.0.0`), поставь `TRUST_PROXY=false`, иначе лимиты можно обойти
   подделкой заголовка `X-Forwarded-For`.
4. Загрузи словарь (файл `pipeline/out/words.ndjson` собери локально `npm run data` и скопируй на сервер):
   ```
   docker compose exec server node scripts/seed-words.js
   ```
5. Обновление: `git pull && docker compose up -d --build`. Резервная копия базы:
   `docker compose exec db pg_dump -U wordroom wordroom > backup.sql`.

### Render, Railway, Fly.io (управляемый PostgreSQL)

1. Создай управляемую базу PostgreSQL (16+; расширения `pg_trgm` и `citext` миграция создаёт сама —
   у владельца базы на этих платформах есть права на «доверенные» расширения).
2. Создай веб-сервис из репозитория с этим `Dockerfile`. Порт — 8787 (или задай `PORT`, который выдаёт
   платформа). Проверка здоровья — `/api/health`.
3. Переменные: `DATABASE_URL` (строка подключения платформы; если база требует TLS, добавь
   `?sslmode=require`, а при самоподписанном сертификате платформы — `?sslmode=no-verify`), `PUBLIC_URL`, `TRUST_PROXY=true`, при необходимости `TELEGRAM_BOT_TOKEN`, `SMTP_URL`,
   `MAIL_FROM`, `ALLOWED_ORIGINS`.
4. Миграции применяются при каждом старте контейнера. Словарь загрузи со своей машины, указав внешний адрес
   базы: `DATABASE_URL=<внешняя строка> npm run db:seed`.
5. Если сервисов несколько копий, бот должен работать только в одной: `TELEGRAM_BOT=false` в остальных.

### Сайт на GitHub Pages + этот сервер

Статический сайт работает и без сервера. Чтобы он синхронизировался с сервером на другом домене, добавь
адрес Pages в `ALLOWED_ORIGINS` (например `https://<user>.github.io`). Фронтенд в этом случае должен
отправлять `Authorization: Bearer <token>`.

## Telegram: бот и Mini App

Mini App — это тот же сайт, открытый внутри Telegram. Telegram требует HTTPS.

1. В @BotFather: `/newbot` → имя и username бота → получи токен. Впиши его в `TELEGRAM_BOT_TOKEN`.
2. Задай `PUBLIC_URL=https://твой-домен` (адрес, где открывается сайт) и перезапусти сервер. При старте бот
   сам ставит кнопку меню «Wordroom» с этим адресом и отвечает на `/start` кнопкой «Открыть Wordroom».
   Вручную то же самое: @BotFather → `/mybots` → бот → Bot Settings → Menu Button → URL = `PUBLIC_URL`.
3. Чтобы у приложения была прямая ссылка вида `t.me/<бот>/<имя>`: @BotFather → `/newapp` → выбери бота,
   заполни название, описание, картинку 640×360 и URL = `PUBLIC_URL`.
4. При открытии сайт получает `initData` от Telegram и вызывает `POST /api/auth/telegram`; сервер проверяет
   подпись (HMAC-SHA256 с ключом из токена бота) и срок (не старше 24 часов), создаёт или находит
   пользователя по Telegram id и возвращает токен.

Для проверки с локальной машины нужен HTTPS-туннель (например `cloudflared tunnel --url http://localhost:8787`);
его адрес укажи в `PUBLIC_URL` и в настройках кнопки. Бот работает через long polling: вебхук не нужен, но
одновременно опрашивать Telegram может только один процесс.

### Ежедневное сообщение и cron

Раз в день бот присылает слово дня и напоминание о занятии всем, кто связал Telegram и не отключил сообщения.
По умолчанию в 17:00 по Минску; час и отключение — в профиле на сайте или командами `/stop` и `/start` в боте.

Хостинг останавливает простаивающее приложение, поэтому таймера внутри сервера мало: сообщения отправляет cron.
`deploy/cpanel/deploy.sh` сам добавляет задание (строка с меткой `# wordroom-daily-bot`, остальные задания не
трогает). Если `crontab` на хостинге недоступен, добавь его вручную в cPanel → Cron Jobs:

```
*/15 * * * * cd ~/wordroom-app/server && /opt/alt/alt-nodejs24/root/usr/bin/node --env-file=.env scripts/daily-bot.js >> tmp/daily-bot.log 2>&1 # wordroom-daily-bot
```

- Скрипт можно запускать когда угодно и рядом с работающим сервером: в таблице `bot_daily` одна строка на ученика
  и день, сообщение отправляет тот, кто её вставил. Опоздавший запуск ещё шлёт сообщения 3 часа после выбранного.
- Если Telegram ответил 403 (бот заблокирован), ученик пропускается до следующего `/start`.
- Проверка: `node --env-file=.env scripts/daily-bot.js` в терминале печатает, сколько отправлено. Из cron в лог
  попадают только запуски, которые что-то отправили или закончились ошибкой.
- Отключить всё сразу: `TELEGRAM_BOT=false` в `.env` (выключит и ответы бота).

## Почта

С `SMTP_URL` письма уходят через встроенный SMTP-клиент (TLS через `smtps://` или STARTTLS на `smtp://`;
AUTH PLAIN/LOGIN). Если сервер не предлагает STARTTLS, письмо не отправляется: ссылка сброса равна паролю,
и её нельзя передавать открытым текстом. Исключения — SMTP на этой же машине (`localhost`) и доверенный
релей во внутренней сети с `?tls=optional` в конце `SMTP_URL`. Без `SMTP_URL` в development ссылка сброса пишется в лог сервера; в production письмо
не отправляется (в логе — предупреждение без ссылки), поэтому для сброса паролей в production SMTP нужен.
