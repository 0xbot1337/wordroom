#!/bin/bash
# Update and publish Wordroom on cPanel shared hosting (run from the cPanel Terminal):
#   bash ~/wordroom-app/deploy/cpanel/deploy.sh
# Pulls the latest code, builds the web app with limited threads (shared hosting process limits)
# and copies the build into the domain folder.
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
cp deploy/cpanel/.htaccess "$DOCROOT/.htaccess"
echo "Опубликовано в $DOCROOT"
