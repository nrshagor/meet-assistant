#!/usr/bin/env bash
# Builds the app and (re)starts it in PM2. Run it for the first start and after every git pull.
# It touches only meetassistant-web and meetassistant-worker, never other PM2 apps.
set -euo pipefail
cd "$(dirname "$0")/.."
stop() { echo "STOPPED: $1" >&2; exit 1; }

for c in node npm pm2 ffmpeg ffprobe curl; do command -v "$c" >/dev/null || stop "$c is not installed"; done
[ "$(node -p 'parseInt(process.versions.node)')" -ge 22 ] || stop "Node $(node -v) is too old, 22 or newer is needed.
If other projects need the old one, keep it and install Node 24 in its own folder. See PM2 in README.md."
[ -f .env ] || stop ".env is missing. Run: cp .env.example .env"
chmod 600 .env
get() { node -e 'const v=require("node:util").parseEnv(require("node:fs").readFileSync(".env","utf8"));process.stdout.write(v[process.argv[1]]||"")' "$1"; }
for k in DATABASE_URL APP_SECRET GEMINI_API_KEY APP_URL; do [ -n "$(get $k)" ] || stop "$k is empty in .env"; done
port=$(get PORT); port=${port:-3010}

DATABASE_URL="$(get DATABASE_URL)"
export DATABASE_URL
echo "1/3 Installing packages"
npm ci --include=dev --no-audit --no-fund --loglevel=error
node -e 'const{Client}=require("pg");const c=new Client({connectionString:process.env.DATABASE_URL});c.connect().then(()=>c.end()).catch(e=>{console.error(e.message);process.exit(1)})' \
  || stop "cannot connect to PostgreSQL. Check DATABASE_URL in .env"

echo "2/3 Building (the old version keeps running)"
NEXT_TELEMETRY_DISABLED=1 npm run build
npm run build:worker
rm -rf run.new
cp -r .next/standalone run.new
cp -r .next/static run.new/.next/static
cp dist/*.mjs run.new/
rm -f run.new/.env*
mkdir -p data/uploads

echo "3/3 Starting"
start() { pm2 startOrRestart ecosystem.config.cjs --update-env >/dev/null; }
# Both must be up under the same process ids for a few seconds, and the site must answer.
pids() { pm2 pid meetassistant-web; pm2 pid meetassistant-worker; }
healthy() {
  local a
  for _ in $(seq 30); do curl -sf -o /dev/null "http://127.0.0.1:$port/login" && break; sleep 1; done
  a=$(pids); sleep 4
  [ "$(grep -cE '^[1-9][0-9]*$' <<<"$a")" = 2 ] && [ "$a" = "$(pids)" ] && curl -sf -o /dev/null "http://127.0.0.1:$port/login"
}
if ! pm2 pid meetassistant-web | grep -qE '^[1-9]' && curl -s -o /dev/null "http://127.0.0.1:$port/"; then
  stop "port $port is used by another app. Change PORT in .env (and in the nginx file)."
fi
rm -rf run.old
if [ -d run ]; then mv run run.old; fi
mv run.new run
start
if healthy; then
  echo "DONE: running on http://127.0.0.1:$port"
  exit 0
fi
pm2 logs meetassistant-web --nostream --lines 15 || true
pm2 logs meetassistant-worker --nostream --lines 15 || true
if [ -d run.old ]; then
  rm -rf run && mv run.old run && start
  stop "the new version did not start, so the old one is running again. See the log above."
fi
stop "the app did not start. See the log above."
