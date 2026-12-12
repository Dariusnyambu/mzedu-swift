#!/usr/bin/env bash
# Rebuilds a scratch Postgres DB, applies the stub + all migrations, runs tests.
set -euo pipefail
DB=${DB:-mzedu_test}
DIR="$(cd "$(dirname "$0")/.." && pwd)"
dropdb --if-exists "$DB" && createdb "$DB"
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$DIR/tests/00_supabase_local_stub.sql"
# SUPABASE_LIKE=1 reproduces hosted Supabase, where pgcrypto lives in the `extensions` schema and is
# invisible to SECURITY DEFINER functions with search_path=public. The migrations must work either way.
[ "${SUPABASE_LIKE:-0}" = "1" ] && psql -q -v ON_ERROR_STOP=1 -d "$DB" -c "create extension if not exists pgcrypto schema extensions"
for f in "$DIR"/migrations/*.sql; do psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$f"; done
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$DIR/tests/10_backend_tests.sql"
