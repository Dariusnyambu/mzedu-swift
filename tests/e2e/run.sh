#!/usr/bin/env bash
set -u
service postgresql start >/dev/null 2>&1; sleep 1
rm -rf /tmp/sb && cp -r /home/claude/app/supabase /tmp/sb && chmod -R a+rX /tmp/sb
su postgres -c "dropdb --if-exists mze2e; createdb mze2e; psql -q -v ON_ERROR_STOP=1 -d mze2e -f /tmp/sb/tests/00_supabase_local_stub.sql; psql -q -d mze2e -c 'create extension if not exists pgcrypto schema extensions'; for f in /tmp/sb/migrations/*.sql; do psql -q -v ON_ERROR_STOP=1 -d mze2e -f \$f; done" 2>&1 | grep -v NOTICE
su postgres -c "psql -q -d mze2e" <<'SQL'
do $$ begin if not exists (select 1 from pg_roles where rolname='authenticator') then create role authenticator login password 'auth' noinherit; end if; end $$;
grant anon, authenticated, service_role to authenticator;
insert into auth.users (id, email, raw_user_meta_data) values
 ('00000000-0000-0000-0000-00000000000b','msa.staff@test','{"full_name":"Mary Mombasa"}'),
 ('00000000-0000-0000-0000-00000000000c','tvt.staff@test','{"full_name":"Tom Taveta"}');
insert into user_roles (user_id, role, branch_id) values
 ('00000000-0000-0000-0000-00000000000b','staff',(select id from branches where code='MSA')),
 ('00000000-0000-0000-0000-00000000000c','staff',(select id from branches where code='TVT'));
SQL
/tmp/postgrest /tmp/pgrst.conf > /tmp/pgrst.log 2>&1 &
node /tmp/e2e/proxy.mjs > /tmp/proxy.log 2>&1 &
export ANON=$(node /tmp/e2e/jwt.mjs anon)
cd /home/claude/app
VITE_SUPABASE_URL=http://localhost:54321 VITE_SUPABASE_ANON_KEY=$ANON npx vite dev --port 5173 --strictPort --host 127.0.0.1 > /tmp/vite.log 2>&1 &
for i in $(seq 1 60); do curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:5173/ 2>/dev/null | grep -q 200 && break; sleep 1; done
echo "vite ready after ${i}s"
BASE=http://127.0.0.1:5173 ANON=$ANON timeout 280 node /tmp/e2e/${TEST:-test.mjs}
kill %1 %2 %3 2>/dev/null
