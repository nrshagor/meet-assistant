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
up() { curl -s -X POST "$U/api/meetings" -H "x-forwarded-for: $1" -H "x-people: $2" -H "x-file-name: a.mp3" --data-binary "@$3"; }
id() { sed -E 's/.*"id":"([^"]+)".*/\1/'; }
wait_for() { for _ in $(seq 40); do r=$(curl -s "$U/api/meetings/$1"); case "$r" in *'"status":"done"'*|*'"status":"failed"'*) break;; esac; sleep 1; done; echo "$r"; }

[ "${1:-}" = "--no-build" ] || dc build -q web
dc up -d --force-recreate mock web worker >/dev/null 2>&1
sql "truncate meetings, upload_log, gemini_calls" >/dev/null 2>&1
for _ in $(seq 40); do curl -sf "$U" >/dev/null && break; sleep 1; done
ff() { MSYS_NO_PATHCONV=1 dc exec -T worker ffmpeg -v error -f lavfi -i "sine=440:duration=$1" $2 pipe:1; }
ff 50 "-f mp3" > "$T/short.mp3" & ff 150 "-f mp3" > "$T/long.mp3" & ff 300 "-b:a 16k -f mp3" > "$T/toolong.mp3" &
ff 10 "-c:a libopus -f webm" > "$T/browser.webm" & wait
printf '#EXTM3U\n#EXTINF:1,\nfile:///etc/passwd\n' > "$T/evil.mp3"
head -c 6000000 /dev/zero > "$T/big.mp3"

a=$(up 1.1.1.1 LIMIT "$T/short.mp3" | id); b=$(up 1.1.1.1 "" "$T/long.mp3" | id)
c=$(up 1.1.1.1 SILENT "$T/short.mp3" | id); d=$(up 1.1.1.1 "" "$T/evil.mp3" | id)
has "5th upload in a day is refused" "$(up 1.1.1.1 "" "$T/short.mp3")" "4 recordings a day"
has "fake IP in front does not help" "$(up "9.9.9.9, 1.1.1.1" "" "$T/short.mp3")" "4 recordings a day"
has "too large is refused" "$(up 2.2.2.2 "" "$T/big.mp3")" "larger than 5 MB"
ok "too large without a size is refused" "$(curl -s -o /dev/null -w '%{http_code}' -X POST $U/api/meetings -H 'x-forwarded-for: 2.2.2.2' -H 'transfer-encoding: chunked' --data-binary "@$T/big.mp3")" 413
e=$(up 3.3.3.3 RETIRED "$T/browser.webm" | id); f=$(up 3.3.3.3 "" "$T/toolong.mp3" | id)

has "short meeting works after a rate limit" "$(wait_for "$a")" '"status":"done"'
r=$(wait_for "$b"); has "long meeting works" "$r" '"status":"done"'; has "long meeting has its length" "$r" '"duration_seconds":150'
has "silence is reported" "$(wait_for "$c")" "could not hear any speech"
has "playlist file is refused" "$(wait_for "$d")" "could not read any audio"
has "browser webm works, retired model falls back" "$(wait_for "$e")" '"status":"done"'
has "over-long recording is refused" "$(wait_for "$f")" "longer than"
log=$(curl -s http://127.0.0.1:3101/log)
has "Google copies are deleted" "$log" '"files":[]'
has "backup model was used" "$log" '"model":"gemini-3.1-flash-lite"'
has "Google is told not to store" "$log" '"store":false'
# short 2 (one was rate limited) + long 3 parts + merge + silent 1 + webm 2
ok "every Gemini request is counted" "$(sql 'select count(*) from gemini_calls')" "$(grep -o '/interactions"' <<<"$log" | wc -l | tr -d ' ')"
ok "expected number of requests" "$(sql 'select count(*) from gemini_calls')" 9
ok "no recording is left on disk" "$(MSYS_NO_PATHCONV=1 dc exec -T worker sh -c 'ls /data | wc -l; ls /tmp | grep -c meeting-' | tr -d '\r' | paste -sd' ')" "0 0"

g=$(up 4.4.4.4 SLOW "$T/short.mp3" | id); sleep 4
dc kill worker >/dev/null 2>&1; dc up -d worker >/dev/null 2>&1
has "a crash in the middle recovers" "$(wait_for "$g")" '"status":"done"'
sql "update meetings set expires_at = now() - interval '1 second' where id = '$a'" >/dev/null
ok "expired summary is hidden at once" "$(curl -s -o /dev/null -w '%{http_code}' $U/api/meetings/$a)" 404
sql "update meetings set expires_at = null where id = '$e'" >/dev/null
ok "delete button works" "$(curl -s -o /dev/null -w '%{http_code}' -X DELETE $U/api/meetings/$g)$(curl -s -o /dev/null -w '%{http_code}' $U/api/meetings/$g)" 204404
dc restart worker >/dev/null 2>&1; sleep 4
ok "expired summary is erased, kept one stays" "$(sql "select count(*) filter (where id='$a'), count(*) filter (where id='$e') from meetings")" "0|1"
rm -rf "$T"
if [ "${KEEP:-}" != 1 ]; then dc down -v >/dev/null 2>&1; fi
[ $bad = 0 ] && echo "ALL PASSED" || { echo "SOME FAILED"; dc logs --tail 40 worker web 2>/dev/null; exit 1; }
