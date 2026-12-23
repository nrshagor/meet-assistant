#!/usr/bin/env bash
# Runs the billing tests against a throwaway PostgreSQL.
cd "$(dirname "$0")/.."
name=meet-assistant-dbtest-$$
MSYS_NO_PATHCONV=1 docker run -d --rm --name $name --tmpfs /var/lib/postgresql/data -e POSTGRES_PASSWORD=test -p 127.0.0.1::5432 postgres:17-alpine >/dev/null || exit 1
trap 'docker rm -f $name >/dev/null' EXIT
for _ in $(seq 30); do docker logs $name 2>&1 | grep -q "init process complete" && docker exec $name pg_isready -qU postgres && break; sleep 1; done
port=$(docker port $name 5432 | sed 's/.*://')
DATABASE_URL="postgres://postgres:test@127.0.0.1:$port/postgres" node --test test/billing.test.ts
