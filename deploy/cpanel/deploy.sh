#!/bin/bash
# Update and publish Wordroom on cPanel shared hosting (run from the cPanel Terminal):
#   bash ~/wordroom-app/deploy/cpanel/deploy.sh
# Pulls the latest code, builds the web app with limited threads (shared hosting process limits),
# copies the build into the domain folder, applies database migrations, reloads the dictionary
# into PostgreSQL and restarts the Node.js app (cPanel "Setup Node.js App", root wordroom-app/server,
# startup file passenger.cjs, settings in server/.env).
set -euo pipefail
APP="${APP:-$HOME/wordroom-app}"
DOCROOT="${DOCROOT:-$HOME/wordroom.by}"
export PATH=/opt/alt/alt-nodejs24/root/usr/bin:$PATH
export TOKIO_WORKER_THREADS=2 RAYON_NUM_THREADS=2 UV_THREADPOOL_SIZE=2
cd "$APP"
if [[ -n "${WORDROOM_REVISION:-}" ]]; then
  [[ "$(git rev-parse HEAD)" == "$WORDROOM_REVISION" ]] || { echo "Unexpected release"; exit 1; }
else
  before="$(git rev-parse HEAD)"
  git pull --ff-only
  # bash goes on reading the script it opened: after an update start the new version of this file, once.
  if [[ -z "${WORDROOM_PULLED:-}" && "$(git rev-parse HEAD)" != "$before" ]]; then
    WORDROOM_PULLED=1 exec bash "$APP/deploy/cpanel/deploy.sh"
  fi
fi
npm ci --no-audit --no-fund --loglevel=error
npm run build -w web
# WORDROOM_KEEP_DICTIONARY=1 publishes application changes without copying or reseeding vocabulary.
if [[ "${WORDROOM_KEEP_DICTIONARY:-0}" == 1 ]]; then
  test -s "$DOCROOT/data/manifest.json"
  cmp -s web/dist/data/manifest.json "$DOCROOT/data/manifest.json" || { echo "Different dictionary versions, stopping before publication"; exit 1; }
fi
(cd server && node --env-file=.env scripts/migrate.js)
for path in web/dist/*; do
  [[ "$path" == web/dist/data && "${WORDROOM_KEEP_DICTIONARY:-0}" == 1 ]] && continue
  [[ "$path" == web/dist/index.html || "$path" == web/dist/sw.js ]] && continue
  cp -a "$path" "$DOCROOT/"
done
cp web/dist/index.html "$DOCROOT/index.html.new"
mv "$DOCROOT/index.html.new" "$DOCROOT/index.html"
cp web/dist/sw.js "$DOCROOT/sw.js.new"
mv "$DOCROOT/sw.js.new" "$DOCROOT/sw.js"
# Keep the Passenger block cPanel writes into .htaccess: add our rules only once, in front of it.
if ! grep -q 'Wordroom static hosting' "$DOCROOT/.htaccess" 2>/dev/null; then
  { cat deploy/cpanel/.htaccess; echo; cat "$DOCROOT/.htaccess" 2>/dev/null || true; } > "$DOCROOT/.htaccess.new"
  mv "$DOCROOT/.htaccess.new" "$DOCROOT/.htaccess"
fi
if ! grep -q 'Wordroom headers v2' "$DOCROOT/.htaccess"; then
  { sed -n '/^# Wordroom headers v2/,/^# End Wordroom headers/p' deploy/cpanel/.htaccess; echo; cat "$DOCROOT/.htaccess"; } > "$DOCROOT/.htaccess.new"
  mv "$DOCROOT/.htaccess.new" "$DOCROOT/.htaccess"
fi
cd server
if [[ "${WORDROOM_KEEP_DICTIONARY:-0}" != 1 ]]; then
  node scripts/words-from-data.js
  node --env-file=.env scripts/seed-words.js
fi
# The daily Telegram message (server/src/daily-bot.js) needs cron: the hosting stops an idle app, so its own timer
# is not enough. Runs every 15 minutes. Only the line with our mark is added or replaced, other jobs stay.
install_cron() {
  local mark='# wordroom-daily-bot' line current others error
  line="*/15 * * * * cd '$APP/server' && '$(command -v node)' --env-file=.env scripts/daily-bot.js >> tmp/daily-bot.log 2>&1 $mark"
  if ! command -v crontab >/dev/null; then
    echo "crontab недоступен. Добавь задание в cPanel, раздел «Cron Jobs»: $line"
    return 0
  fi
  error="$(mktemp)"
  if ! current="$(crontab -l 2>"$error")"; then
    # An empty crontab is fine; after any other error writing would wipe jobs we could not read.
    grep -qi 'no crontab' "$error" || { rm -f "$error"; echo "Не удалось прочитать crontab, задание не добавлено: $line"; return 0; }
    current=''
  fi
  rm -f "$error"
  [[ "$(grep -F -- "$mark" <<<"$current")" != "$line" ]] || return 0
  others="$(grep -vF -- "$mark" <<<"$current" || true)"
  { [[ -z "$others" ]] || printf '%s\n' "$others"; printf '%s\n' "$line"; } | crontab - || return 1
  echo "Задание cron для ежедневных сообщений установлено"
}
mkdir -p tmp
install_cron || echo "Задание cron не установлено"
touch tmp/restart.txt
# LiteSpeed applies restart.txt lazily: end the running app process so the next request starts the new code
# with the current server/.env (variables saved in the cPanel UI also reach it only after LiteSpeed's own restart).
pkill -f "lsnode:$HOME/wordroom-app/server/" 2>/dev/null || true
echo "Опубликовано: $DOCROOT, сервер перезапущен"
