-- ============================================================================
-- Mzedu Swift — 0001 Foundation
-- Enums, RBAC, profiles, destinations, branches, routes, pricing, settings,
-- audit + activity logs.
-- ============================================================================
-- No extensions required: randomness uses gen_random_uuid() and hashing uses sha256(), both built into PostgreSQL 13+.
-- (pgcrypto lives in the `extensions` schema on Supabase, where SECURITY DEFINER functions can't see it.)

-- ---------------------------------------------------------------- enums ----
create type public.app_role as enum ('super_admin', 'admin', 'branch_manager', 'staff', 'finance');

create type public.booking_status as enum (
  'pending_review', 'confirmed', 'rejected', 'cancelled', 'completed'
);

create type public.parcel_status as enum (
  'booking_received', 'booking_confirmed', 'received_at_origin', 'dispatched',
  'in_transit', 'arrived_at_destination', 'out_for_delivery', 'delivered',
  'delivery_attempted', 'delayed', 'on_hold', 'cancelled', 'returned_to_sender'
);

create type public.payment_status as enum ('pending', 'paid', 'failed', 'refunded', 'cancelled');
create type public.payment_method as enum ('mpesa', 'cash', 'card');
create type public.route_status as enum ('active', 'temporarily_unavailable', 'inactive');
create type public.message_status as enum ('new', 'read', 'in_progress', 'resolved', 'archived');

-- ----------------------------------------------------- shared utilities ----
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Normalises Kenyan phone numbers to +2547XXXXXXXX / +2541XXXXXXXX. Returns
-- NULL when the input is not a valid Kenyan mobile number.
create or replace function public.normalize_ke_phone(p text) returns text
language plpgsql immutable as $$
declare d text := regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g');
begin
  if d ~ '^0[17][0-9]{8}$' then return '+254' || substr(d, 2); end if;
  if d ~ '^254[17][0-9]{8}$' then return '+' || d; end if;
  if d ~ '^[17][0-9]{8}$' then return '+254' || d; end if;
  return null;
end $$;

-- ----------------------------------------------------------- profiles -----
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  phone text,
  avatar_url text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_profiles_updated before update on public.profiles
  for each row execute function public.touch_updated_at();

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', ''))
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- --------------------------------------------------- destinations/branches -
create table public.destinations (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  region text,
  description text,
  image_url text,
  is_popular boolean not null default false,
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_destinations_updated before update on public.destinations
  for each row execute function public.touch_updated_at();

create table public.branches (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  code text not null unique check (code ~ '^[A-Z0-9]{2,8}$'),
  destination_id uuid not null references public.destinations(id),
  address text,
  phone text,
  email text,
  operating_hours text,
  map_url text,
  latitude numeric(9,6),
  longitude numeric(9,6),
  is_head_office boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.branches (destination_id);
create trigger trg_branches_updated before update on public.branches
  for each row execute function public.touch_updated_at();

-- ------------------------------------------------------------------ RBAC ---
-- `roles` describes each role for the admin UI; `user_roles` assigns them.
-- A role row with branch_id scopes branch_manager/staff to one branch.
create table public.roles (
  role public.app_role primary key,
  label text not null,
  description text not null
);

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null references public.roles(role),
  branch_id uuid references public.branches(id) on delete cascade,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id),
  constraint branch_scoped_roles check (
    (role in ('branch_manager', 'staff') and branch_id is not null)
    or (role not in ('branch_manager', 'staff') and branch_id is null)
  )
);
create unique index user_roles_unique on public.user_roles
  (user_id, role, coalesce(branch_id, '00000000-0000-0000-0000-000000000000'::uuid));
create index on public.user_roles (user_id);

-- Role helpers are SECURITY DEFINER so RLS policies can call them without
-- recursing into user_roles' own policies.
create or replace function public.has_role(_role public.app_role) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role = _role)
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles
                 where user_id = auth.uid() and role in ('super_admin', 'admin'))
$$;

create or replace function public.is_staff_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles ur
                 join public.profiles p on p.id = ur.user_id
                 where ur.user_id = auth.uid() and p.is_active)
$$;

create or replace function public.can_view_finance() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles
                 where user_id = auth.uid() and role in ('super_admin', 'admin', 'finance'))
$$;

-- True if the current user may operate on records belonging to _branch.
create or replace function public.can_access_branch(_branch uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from public.user_roles
    where user_id = auth.uid() and role in ('branch_manager', 'staff') and branch_id = _branch
  )
$$;

create or replace function public.my_branch_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select branch_id from public.user_roles
  where user_id = auth.uid() and branch_id is not null
$$;

-- --------------------------------------------------------------- routes ----
create table public.routes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text not null unique,
  origin_destination_id uuid not null references public.destinations(id),
  arrival_destination_id uuid not null references public.destinations(id),
  origin_branch_id uuid references public.branches(id),
  arrival_branch_id uuid references public.branches(id),
  -- Administrator-configured; nothing is guaranteed or invented by the system.
  estimated_delivery_text text,
  estimated_delivery_hours int check (estimated_delivery_hours is null or estimated_delivery_hours > 0),
  schedule_text text,
  status public.route_status not null default 'active',
  description text,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint route_distinct_ends check (origin_destination_id <> arrival_destination_id)
);
create unique index routes_pair_unique on public.routes (origin_destination_id, arrival_destination_id);
create trigger trg_routes_updated before update on public.routes
  for each row execute function public.touch_updated_at();

create table public.route_stops (
  route_id uuid not null references public.routes(id) on delete cascade,
  destination_id uuid not null references public.destinations(id),
  stop_order int not null,
  primary key (route_id, stop_order)
);

create table public.route_branches (
  route_id uuid not null references public.routes(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  primary key (route_id, branch_id)
);

-- -------------------------------------------------------------- pricing ----
-- A tier applies only when weight < max_weight_kg AND declared value <
-- max_declared_value (both strict). Optional destination/route scoping makes
-- a rule destination- or route-specific; scoped rules beat general ones.
create table public.pricing_rules (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  max_weight_kg numeric(10,2) not null check (max_weight_kg > 0),
  max_declared_value numeric(12,2) not null check (max_declared_value > 0),
  price numeric(12,2) not null check (price >= 0),
  destination_id uuid references public.destinations(id),
  route_id uuid references public.routes(id),
  priority int not null default 100,
  is_active boolean not null default true,
  effective_from timestamptz not null default now(),
  effective_to timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users(id),
  constraint pricing_effective_window check (effective_to is null or effective_to > effective_from)
);
create index on public.pricing_rules (is_active, effective_from);
create trigger trg_pricing_updated before update on public.pricing_rules
  for each row execute function public.touch_updated_at();

-- Optional add-on charges (e.g. fragile handling). Inactive by default:
-- nothing is ever added to a customer's charge unless an admin enables it.
create table public.special_charges (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  description text,
  amount numeric(12,2) not null check (amount >= 0),
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_special_charges_updated before update on public.special_charges
  for each row execute function public.touch_updated_at();

-- ------------------------------------------------------------- settings ----
create table public.site_settings (
  key text primary key,
  value jsonb not null,
  is_public boolean not null default false,
  description text,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);
create trigger trg_settings_updated before update on public.site_settings
  for each row execute function public.touch_updated_at();

create or replace function public.get_setting(_key text, _default jsonb default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((select value from public.site_settings where key = _key), _default)
$$;

-- --------------------------------------------------------- audit/activity --
create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users(id),
  action text not null,
  entity_type text not null,
  entity_id text,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now()
);
create index on public.audit_logs (entity_type, entity_id);
create index on public.audit_logs (created_at desc);

create table public.staff_activity_logs (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id),
  activity text not null,
  details jsonb,
  created_at timestamptz not null default now()
);
create index on public.staff_activity_logs (user_id, created_at desc);

-- Generic row-change auditor for configuration tables.
create or replace function public.audit_row_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, old_data, new_data)
  values (
    auth.uid(), lower(tg_op), tg_table_name,
    coalesce((case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end)->>'id',
             (case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end)->>'key'),
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return coalesce(new, old);
end $$;

create trigger audit_pricing after insert or update or delete on public.pricing_rules
  for each row execute function public.audit_row_change();
create trigger audit_special_charges after insert or update or delete on public.special_charges
  for each row execute function public.audit_row_change();
create trigger audit_branches after insert or update or delete on public.branches
  for each row execute function public.audit_row_change();
create trigger audit_routes after insert or update or delete on public.routes
  for each row execute function public.audit_row_change();
create trigger audit_user_roles after insert or update or delete on public.user_roles
  for each row execute function public.audit_row_change();
create trigger audit_settings after insert or update or delete on public.site_settings
  for each row execute function public.audit_row_change();
