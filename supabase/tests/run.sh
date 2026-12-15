#!/usr/bin/env bash
# Applies all migrations to a scratch Postgres database and runs the schema rule tests.
# Usage: DATABASE_URL=postgres://postgres@localhost:5432/postgres supabase/tests/run.sh
# Requires psql. Uses a database named coursedeal_schema_test, recreated each run.
set -euo pipefail

: "${DATABASE_URL:?Set DATABASE_URL to a Postgres server you can create databases on}"
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../.." && pwd)"
test_db="coursedeal_schema_test"
# Same connection URL with the database name replaced (keeps any ?query params).
test_url="$(printf '%s' "$DATABASE_URL" | sed -E "s#/[^/?]*(\?|\$)#/$test_db\1#")"

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q \
  -c "drop database if exists $test_db" -c "create database $test_db"

psql "$test_url" -v ON_ERROR_STOP=1 -q -f "$here/supabase_stubs.sql"
for f in "$root"/supabase/migrations/*.sql; do
  echo "applying $(basename "$f")"
  psql "$test_url" -v ON_ERROR_STOP=1 -q -f "$f"
done
psql "$test_url" -v ON_ERROR_STOP=1 -q -At -f "$here/schema_rules_test.sql" 2>&1 \
  | grep -E 'PASS|FAIL|ERROR|ALL SCHEMA' | sed 's/^.*NOTICE:  //'
