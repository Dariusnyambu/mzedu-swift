-- Supabase installs pgcrypto in the extensions schema. Security-definer
-- functions must include that schema explicitly when resolving crypto helpers.
create extension if not exists pgcrypto with schema extensions;

create or replace function public.random_digits(n int) returns text
language plpgsql volatile set search_path = public, extensions as $$
declare b bytea; out text := ''; i int;
begin
  for i in 0..n-1 loop
    if i % 16 = 0 then b := pg_catalog.uuid_send(pg_catalog.gen_random_uuid()); end if;
    out := out || (pg_catalog.get_byte(b, i % 16) % 10)::text;
  end loop;
  return out;
end $$;

do $$
begin
  if to_regprocedure('public.create_booking(jsonb)') is not null then
    execute 'alter function public.create_booking(jsonb) set search_path = public, extensions';
  end if;
  if to_regprocedure('public.get_receipt_by_token(text,text)') is not null then
    execute 'alter function public.get_receipt_by_token(text, text) set search_path = public, extensions';
  end if;
end $$;

