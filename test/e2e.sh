#!/usr/bin/env bash
# Full flow against the real containers with a fake Gemini. Cleans up its own test stack.
set -uo pipefail
cd "$(dirname "$0")/.."
export PORT=3100
dc() { docker compose --project-directory . -f compose.yaml -f test/compose.test.yaml "$@"; }
sql() { dc exec -T db psql -U meeting -Atc "$1" | tr -d '\r'; }
U=http://127.0.0.1:3100; T=$(mktemp -d); bad=0
ok() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1: got '$2', want '$3'"; bad=1; fi; }
has() { case "$2" in *"$3"*) echo "ok   $1";; *) echo "FAIL $1: '$3' not in: ${2:0:400}"; bad=1;; esac; }
# mkuser NAME [free seconds] [paid seconds]: the login cookie is simply session=NAME
mkuser() { sql "with u as (insert into users (name, email, password_hash) values ('$1','$1@example.com','x') returning id),
  s as (insert into sessions select encode(sha256('$1'),'hex'), id, now() + interval '1 day' from u),
  p as (insert into credits (user_id, source, name, seconds_total, expires_at) select id, 'admin', 'Paid', $3, now() + interval '30 days' from u where $3 > 0)
  insert into credits (user_id, source, name, seconds_total, expires_at) select id, 'free', 'Free', $2, now() + interval '1 day' from u" >/dev/null; }
used() { sql "select coalesce(sum(seconds_used),0) from credits c join users u on u.id = c.user_id where u.name = '$1'"; }
code() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
up() { curl -s -X POST "$U/api/meetings" -b "session=$1" -H "x-people: $2" -H "x-file-name: a.mp3" --data-binary "@$3"; }
id() { sed -E 's/.*"id":"([^"]+)".*/\1/'; }
wait_for() { for _ in $(seq 40); do r=$(curl -s -b "session=$2" "$U/api/meetings/$1"); case "$r" in *'"status":"done"'*|*'"status":"failed"'*) break;; esac; sleep 1; done; echo "$r"; }

[ "${1:-}" = "--no-build" ] || dc build -q web
dc up -d --force-recreate mock web worker >/dev/null 2>&1
sql "truncate users, gemini_calls, rate_events cascade" >/dev/null 2>&1
for _ in $(seq 40); do curl -sf "$U" >/dev/null && break; sleep 1; done
ff() { MSYS_NO_PATHCONV=1 dc exec -T worker ffmpeg -v error -f lavfi -i "sine=440:duration=$1" $2 pipe:1; }
ff 50 "-f mp3" > "$T/short.mp3" & ff 150 "-f mp3" > "$T/long.mp3" & ff 300 "-b:a 16k -f mp3" > "$T/toolong.mp3" &
ff 10 "-c:a libopus -f webm" > "$T/browser.webm" & wait
printf '#EXTM3U\n#EXTINF:1,\nfile:///etc/passwd\n' > "$T/evil.mp3"
head -c 6000000 /dev/zero > "$T/big.mp3"

mkuser ann 3600 0; mkuser bob 3600 0; mkuser cat 3600 3600; mkuser dan 30 0; mkuser eve 3600 0
ok "upload needs a login" "$(code -X POST $U/api/meetings --data-binary x)" 401
sql "with u as (insert into users (name,email,password_hash) values ('new','new@example.com','x') returning id) insert into sessions select encode(sha256('new'),'hex'), id, now() + interval '1 day' from u" >/dev/null
has "new account has no free time" "$(up new "" "$T/short.mp3")" "no recording time left"
has "new account sees the packages" "$(curl -s -b session=new $U/app)" "Choose a package to start"
a=$(up ann LIMIT "$T/short.mp3" | id); b=$(up ann "" "$T/long.mp3" | id); c=$(up ann SILENT "$T/short.mp3" | id)
has "4th meeting at once is refused" "$(up ann "" "$T/short.mp3")" "already have 3 meetings"
d=$(up bob "" "$T/evil.mp3" | id)
has "too large is refused" "$(up bob "" "$T/big.mp3")" "larger than 5 MB"
ok "too large without a size is refused" "$(code -X POST $U/api/meetings -b session=bob -H 'transfer-encoding: chunked' --data-binary "@$T/big.mp3")" 413
e=$(up cat RETIRED "$T/browser.webm" | id); f=$(up cat "" "$T/toolong.mp3" | id); h=$(up dan "" "$T/short.mp3" | id)

has "short meeting works after a rate limit" "$(wait_for "$a" ann)" '"status":"done"'
r=$(wait_for "$b" ann); has "long meeting works" "$r" '"status":"done"'; has "long meeting has its length" "$r" '"duration_seconds":150'
has "silence is reported" "$(wait_for "$c" ann)" "could not hear any speech"
has "playlist file is refused" "$(wait_for "$d" bob)" "could not read any audio"
has "browser webm works, retired model falls back" "$(wait_for "$e" cat)" '"status":"done"'
has "over-long recording is refused" "$(wait_for "$f" cat)" "longer than"
has "not enough time is refused before calling Gemini" "$(wait_for "$h" dan)" "but you have 1 min left"
u=$(used ann); ok "time is charged for good meetings only ($u s)" "$([ "$u" -ge 200 ] && [ "$u" -le 204 ] && echo yes)" yes
ok "refused meetings cost nothing" "$(used bob) $(used dan)" "0 0"
ok "paid summary is kept, free one is not" "$(sql "select (select expires_at is null from meetings where id='$e'), (select expires_at is null from meetings where id='$a')")" "t|f"
ok "other users cannot read or delete it" "$(code -b session=bob $U/api/meetings/$a) $(code -b session=bob -X DELETE $U/api/meetings/$a) $(code $U/api/meetings/$a)" "404 404 401"
ok "admin is hidden from users and visitors" "$(code -b session=bob $U/admin/payments) $(code $U/admin/payments)" "404 307"
dc exec -T worker node make-admin.mjs eve@example.com >/dev/null
ok "make-admin opens every admin page" "$(for p in "" /payments /users /plans /coupons /settings; do code -b session=eve $U/admin$p; done)" 200200200200200200
# Google login: $1 = claims to change (JSON), $2 = extra query. Prints the page we land on.
google() {
  local jar="$T/jar" loc; rm -f "$jar"
  loc=$(curl -s -o /dev/null -w '%{redirect_url}' -c "$jar" "$U/api/auth/google")
  code_=$(node -e 'const u=new URL(process.argv[1]).searchParams;const c={iss:"https://accounts.google.com",aud:"test-client",exp:Date.now()/1000+600,nonce:u.get("nonce"),sub:"77",email:"gina@gmail.com",email_verified:true,name:"Gina",...JSON.parse(process.argv[2])};console.log("code="+Buffer.from(JSON.stringify(c)).toString("base64url")+"&state="+u.get("state"))' "$loc" "$1")
  curl -s -o /dev/null -w '%{redirect_url}' -b "$jar" -c "$jar" "$U/api/auth/google/callback?$code_${2:-}"
}
ok "Google login works" "$(google '{}')" "$U/app"
ok "Google login opens the account" "$(code -b "$T/jar" $U/app)" 200
ok "unverified Google email is refused" "$(google '{"email_verified":false}')" "$U/login?google=failed"
ok "token for another site is refused" "$(google '{"aud":"other"}')" "$U/login?google=failed"
ok "replayed token is refused" "$(google '{"nonce":"old"}')" "$U/login?google=failed"
ok "wrong state is refused" "$(google '{}' x)" "$U/login?google=failed"
log=$(curl -s http://127.0.0.1:3101/log)
has "Google copies are deleted" "$log" '"files":[]'
has "backup model was used" "$log" '"model":"gemini-3.1-flash-lite"'
has "Google is told not to store" "$log" '"store":false'
# short 2 (one was rate limited) + long 3 parts + merge + silent 1 + webm 2
ok "every Gemini request is counted" "$(sql 'select count(*) from gemini_calls')" "$(grep -o '/interactions"' <<<"$log" | wc -l | tr -d ' ')"
ok "expected number of requests" "$(sql 'select count(*) from gemini_calls')" 9
ok "no recording is left on disk" "$(MSYS_NO_PATHCONV=1 dc exec -T worker sh -c 'ls /data | wc -l; ls /tmp | grep -c meeting-' | tr -d '\r' | paste -sd' ')" "0 0"

g=$(up bob SLOW "$T/short.mp3" | id); sleep 4
dc kill worker >/dev/null 2>&1; dc up -d worker >/dev/null 2>&1
has "a crash in the middle recovers" "$(wait_for "$g" bob)" '"status":"done"'
sql "update meetings set expires_at = now() - interval '1 second' where id = '$a'" >/dev/null
ok "expired summary is hidden at once" "$(code -b session=ann $U/api/meetings/$a)" 404
u=$(used bob); ok "a crash does not charge twice ($u s)" "$([ "$u" -ge 50 ] && [ "$u" -le 52 ] && echo yes)" yes
ok "delete button works" "$(code -b session=bob -X DELETE $U/api/meetings/$g)$(code -b session=bob $U/api/meetings/$g)" 204404
upt() { curl -s -X POST "$U/api/meetings" -b session=cat -H "x-people: $1" -H "x-file-name: a.mp3" -H "x-transcript: 1" --data-binary "@$T/short.mp3" | id; }
state() { for _ in $(seq 40); do s=$(sql "select transcript_state from meetings where id='$1'"); case "$s" in $2) break;; esac; sleep 1; done; echo "$s"; }
t=$(upt ""); n=$(upt NOTEXT); s1=$(upt SLOW)
ok "transcript is written" "$(state "$t" done)" done
r=$(curl -s -b session=cat "$U/api/meetings/$t"); has "transcript has names and times" "$r" '{"at":"00:05","text":"আচ্ছা, আমি করব।","speaker":"রহিম"}'
has "unclear voice gets a number" "$r" '"speaker":"Speaker 1"'
ok "failed transcript keeps the summary" "$(state "$n" failed) $(sql "select status from meetings where id='$n'")" "failed done"
state "$s1" working >/dev/null; sleep 2; dc kill worker >/dev/null 2>&1; dc up -d worker >/dev/null 2>&1
ok "a crash during a transcript recovers" "$(state "$s1" done)" done
ok "transcript costs no extra time" "$(sql "select sum(s) between 150 and 156 from (select sum(seconds) s from usage where meeting_id in ('$t','$n','$s1')) x")" t
sleep 1; ok "no recording is left after transcripts" "$(MSYS_NO_PATHCONV=1 dc exec -T worker sh -c 'ls /data | wc -l' | tr -d '\r')" 0
dc restart worker >/dev/null 2>&1; sleep 4
ok "expired summary is erased, kept one stays" "$(sql "select count(*) filter (where id='$a'), count(*) filter (where id='$e') from meetings")" "0|1"
rm -rf "$T"
if [ "${KEEP:-}" != 1 ]; then dc down -v >/dev/null 2>&1; fi
[ $bad = 0 ] && echo "ALL PASSED" || { echo "SOME FAILED"; dc logs --tail 40 worker web 2>/dev/null; exit 1; }
