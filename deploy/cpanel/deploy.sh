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
git pull --ff-only
npm ci --no-audit --no-fund --loglevel=error
npm run build -w web
cp -a web/dist/. "$DOCROOT/"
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
node --env-file=.env scripts/migrate.js
node scripts/words-from-data.js
node --env-file=.env scripts/seed-words.js
mkdir -p tmp && touch tmp/restart.txt
# LiteSpeed applies restart.txt lazily: end the running app process so the next request starts the new code
# with the current server/.env (variables saved in the cPanel UI also reach it only after LiteSpeed's own restart).
pkill -f "lsnode:$HOME/wordroom-app/server/" 2>/dev/null || true
echo "Опубликовано: $DOCROOT, сервер перезапущен"
