#!/usr/bin/env bash
# Tests deploy/pm2.sh on a throwaway Ubuntu server with a fake Gemini. Run from anywhere: bash test/pm2.sh
set -uo pipefail
if [ "${1:-}" != inside ]; then
  cd "$(dirname "$0")/.."
  docker build -q -t meet-assistant-pm2-test -f test/pm2.Dockerfile test >/dev/null || exit 1
  git ls-files -z | tar --null -T - -c | MSYS_NO_PATHCONV=1 docker run --rm -i --init --memory 2g --memory-swap 2g meet-assistant-pm2-test \
    bash -c 'mkdir -p /var/www/meetassistant && cd /var/www/meetassistant && tar x && bash test/pm2.sh inside'
  exit
fi
bad=0; U=http://127.0.0.1:3010
ok() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1: got '$2', want '$3'"; bad=1; fi; }
has() { case "$2" in *"$3"*) echo "ok   $1";; *) echo "FAIL $1: '$3' not in: ${2: -600}"; bad=1;; esac; }
sql() { su postgres -c "psql -d meetassistant -Atc \"$1\""; }
pidof_() { pm2 pid "$1"; }
service postgresql start >/dev/null
su postgres -c "psql -qc \"create user meetassistant password 'pw'\" -c 'create database meetassistant owner meetassistant'"
# Another project: its own app in PM2, a lockfile in the parent folder, its variables in the shell.
mkdir -p /var/www/other; echo 'require("http").createServer((q,r)=>r.end("other")).listen(3000)' > /var/www/other/app.js
echo '{"name":"www","lockfileVersion":3,"packages":{}}' > /var/www/package-lock.json
pm2 start /var/www/other/app.js --name other >/dev/null; other=$(pidof_ other)
export DATABASE_URL=postgres://wrong@127.0.0.1/wrong PORT=3000
node test/mock-gemini.mjs >/dev/null & # port 8080

has "old Node is refused" "$(bash deploy/pm2.sh 2>&1)" "is too old"
export PATH=/opt/node24/bin:$PATH
has "missing .env is reported" "$(bash deploy/pm2.sh 2>&1)" ".env is missing"
sed -e 's|^GEMINI_API_KEY=.*|GEMINI_API_KEY=test\nGEMINI_BASE_URL=http://127.0.0.1:8080|' -e 's|^APP_SECRET=.*|APP_SECRET=abc|' -e 's|^PORT=.*|PORT=3000|' \
  -e 's|^APP_URL=.*|APP_URL=https://example.com|' -e 's|^# DATABASE_URL=.*|DATABASE_URL=postgres://meetassistant:bad@127.0.0.1:5432/meetassistant|' .env.example > .env
has "wrong database password is reported" "$(bash deploy/pm2.sh 2>&1)" "cannot connect to PostgreSQL"
sed -i 's|:bad@|:pw@|' .env
has "a port in use is refused" "$(bash deploy/pm2.sh 2>&1)" "used by another app"
sed -i 's|^PORT=.*|PORT=3010|' .env
SECONDS=0; has "first start works" "$(bash deploy/pm2.sh 2>&1)" "DONE: running"; echo "     (took $SECONDS s)"
ok "pages open" "$(for p in / /guide /login /signup /app; do curl -s -o /dev/null -w '%{http_code} ' $U$p; done)" "200 200 200 200 307 "
css=$(curl -s $U/ | grep -oE '/_next/static/[^"]+\.css' | head -1); ok "styles load" "$(curl -s -o /dev/null -w '%{http_code}' "$U$css")" 200
ok "only this server can reach it" "$(curl -s -o /dev/null -w '%{http_code}' "http://$(hostname -i | cut -d' ' -f1):3010/")" 000
ok "secrets are private" "$(stat -c %a .env) $(ls -A run | grep -c '^.env')" "600 0"

sql "with u as (insert into users (name,email,password_hash) values ('a','a@example.com','x') returning id), s as (insert into sessions select encode(sha256('a'),'hex'), id, now()+interval '1 day' from u) insert into credits (user_id,source,name,seconds_total,expires_at) select id,'admin','Paid',3600,now()+interval '30 days' from u" >/dev/null
ffmpeg -v error -f lavfi -i sine=440:duration=50 /tmp/a.mp3
up() { curl -s -X POST $U/api/meetings -b session=a -H "x-people: $1" -H "x-file-name: a.mp3" -H "x-transcript: 1" --data-binary @/tmp/a.mp3 | sed -E 's/.*"id":"([^"]+)".*/\1/'; }
state() { for _ in $(seq 40); do s=$(sql "select status||' '||transcript_state from meetings where id='$1'"); [ "$s" = "done done" ] && break; sleep 1; done; echo "$s"; }
ok "a meeting gets its summary and transcript" "$(state "$(up '')")" "done done"
slow=$(up SLOW); sleep 3
has "update works" "$(bash deploy/pm2.sh 2>&1)" "DONE: running"
ok "a meeting survives the update" "$(state "$slow")" "done done"
ok "no recording is left" "$(find data/uploads -type f | wc -l)" 0

echo 'process.exit(1)' > worker/broken.ts; cp worker/index.ts /tmp/w.ts; sed -i '1i import "./broken.ts";' worker/index.ts
has "a broken update goes back to the old version" "$(bash deploy/pm2.sh 2>&1)" "old one is running again"
cp /tmp/w.ts worker/index.ts; sleep 3
ok "it still works after that" "$(state "$(up '')")" "done done"
ok "one web and one worker" "$(pgrep -fc '^next-server') $(pgrep -fc 'run/worker.mjs')" "1 1"
ok "the other project was never touched" "$(pidof_ other) $(curl -s http://127.0.0.1:3000/)" "$other other"
pm2 save >/dev/null; pm2 kill >/dev/null; sleep 1; pm2 resurrect >/dev/null; sleep 5
ok "everything returns after a reboot" "$(curl -s -o /dev/null -w '%{http_code}' $U/) $(curl -s http://127.0.0.1:3000/) $(state "$(up '')")" "200 other done done"
[ $bad = 0 ] && echo "ALL PASSED" || { pm2 logs --nostream --lines 20; echo "SOME FAILED"; exit 1; }
