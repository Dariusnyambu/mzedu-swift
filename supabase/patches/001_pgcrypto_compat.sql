-- ============================================================================
-- PATCH 001 — fixes "function gen_random_bytes(integer) does not exist" /
-- "function digest(text, unknown) does not exist" on an EXISTING Supabase project.
--
-- Symptoms: the cost calculator, booking form and receipt page show an error.
-- Cause:    Supabase installs pgcrypto in the `extensions` schema, which the booking
--           functions (search_path = public) cannot see.
-- Fix:      adds small compatibility functions in `public` that use PostgreSQL's
--           built-in secure random / SHA-256. Safe to run more than once, and it does
--           nothing if the functions already exist. Fresh installs (migrations
--           0001+ from this version onwards) don't need it.
--
-- Run it once in Supabase → SQL Editor.
-- ============================================================================
do $$
begin
  if to_regprocedure('public.gen_random_bytes(integer)') is null then
    execute $f$
      create function public.gen_random_bytes(n integer) returns bytea
      language plpgsql volatile set search_path = public as $b$
      declare hex text := '';
      begin
        if n < 1 or n > 1024 then raise exception 'gen_random_bytes: length must be 1..1024'; end if;
        while length(hex) < n * 2 loop hex := hex || replace(gen_random_uuid()::text, '-', ''); end loop;
        return decode(substr(hex, 1, n * 2), 'hex');
      end $b$
    $f$;
  end if;

  if to_regprocedure('public.digest(text,text)') is null then
    execute $f$
      create function public.digest(data text, algo text) returns bytea
      language plpgsql immutable set search_path = public as $b$
      begin
        if lower(algo) <> 'sha256' then raise exception 'digest: only sha256 is supported here'; end if;
        return sha256(convert_to(data, 'utf8'));
      end $b$
    $f$;
  end if;
end $$;

-- Internal helpers: no one but the database itself should call these directly.
revoke execute on function public.gen_random_bytes(integer) from public, anon, authenticated;
revoke execute on function public.digest(text, text) from public, anon, authenticated;
