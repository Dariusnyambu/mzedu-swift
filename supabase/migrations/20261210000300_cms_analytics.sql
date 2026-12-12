-- ============================================================================
-- Mzedu Swift — 0003 CMS, contact, analytics, reporting
-- ============================================================================

create table public.hero_slides (
  id uuid primary key default gen_random_uuid(),
  headline text not null,
  description text,
  image_path text,                -- Supabase Storage path in bucket `site-media`
  image_url text,                 -- fallback / bundled default image
  image_alt text not null default '',
  primary_cta_label text, primary_cta_href text,
  secondary_cta_label text, secondary_cta_href text,
  duration_ms int not null default 6000 check (duration_ms between 2000 and 30000),
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_hero_updated before update on public.hero_slides
  for each row execute function public.touch_updated_at();

create table public.service_pages (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  summary text not null,
  body text,
  icon text not null default 'Package',   -- Lucide icon name
  image_path text,
  features text[] not null default '{}',
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_services_updated before update on public.service_pages
  for each row execute function public.touch_updated_at();

create table public.faqs (
  id uuid primary key default gen_random_uuid(),
  question text not null,
  answer text not null,
  category text not null default 'general',
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_faqs_updated before update on public.faqs
  for each row execute function public.touch_updated_at();

create table public.testimonials (
  id uuid primary key default gen_random_uuid(),
  customer_name text not null,
  location text,
  quote text not null,
  rating int check (rating between 1 and 5),
  is_approved boolean not null default false,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_testimonials_updated before update on public.testimonials
  for each row execute function public.touch_updated_at();

create table public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 2 and 120),
  email text check (email is null or email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone text,
  subject text,
  message text not null check (length(message) between 5 and 5000),
  status public.message_status not null default 'new',
  assigned_to uuid references auth.users(id),
  read_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint contact_channel check (email is not null or phone is not null)
);
create index on public.contact_messages (status, created_at desc);
create trigger trg_contact_updated before update on public.contact_messages
  for each row execute function public.touch_updated_at();

create table public.contact_message_notes (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.contact_messages(id) on delete cascade,
  author_id uuid not null references auth.users(id),
  note text not null,
  follow_up_action text,
  created_at timestamptz not null default now()
);

create or replace function public.notify_new_contact() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.queue_admin_notification('new_contact_message', 'New message from ' || new.name,
    left(new.message, 140));
  return new;
end $$;
create trigger trg_contact_notify after insert on public.contact_messages
  for each row execute function public.notify_new_contact();

-- ------------------------------------------------------------- analytics ---
-- Privacy-conscious: random anonymous visitor/session IDs (no IP, no names,
-- no phones), country only, coarse device category, referrer host only.
create table public.site_analytics (
  id bigint generated always as identity primary key,
  event_id uuid not null unique,          -- client-generated; dedupes re-renders/retries
  event_name text not null,
  page_path text not null,
  visitor_id uuid not null,
  session_id uuid not null,
  referrer_host text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  device_type text check (device_type in ('desktop', 'mobile', 'tablet', 'unknown')),
  country text,
  properties jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index on public.site_analytics (created_at desc);
create index on public.site_analytics (event_name, created_at desc);

create or replace function public.log_site_event(e jsonb) returns void
language plpgsql volatile security definer set search_path = public as $$
declare allowed constant text[] := array[
  'page_view', 'click_book_parcel', 'booking_started', 'booking_completed', 'calculator_used',
  'quotation_downloaded', 'tracking_search', 'contact_submitted', 'click_whatsapp', 'click_phone'];
  v_props jsonb := coalesce(e->'properties', '{}'::jsonb);
begin
  if not (e->>'event_name' = any(allowed)) then return; end if;
  -- Only whitelisted, non-identifying property keys survive.
  v_props := (select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) from jsonb_each(v_props)
              where key in ('destination', 'origin', 'quotable', 'found', 'source', 'step'));
  insert into public.site_analytics (event_id, event_name, page_path, visitor_id, session_id,
    referrer_host, utm_source, utm_medium, utm_campaign, device_type, country, properties)
  values ((e->>'event_id')::uuid, e->>'event_name', left(coalesce(e->>'page_path', '/'), 300),
    (e->>'visitor_id')::uuid, (e->>'session_id')::uuid, left(e->>'referrer_host', 200),
    left(e->>'utm_source', 100), left(e->>'utm_medium', 100), left(e->>'utm_campaign', 100),
    coalesce(nullif(e->>'device_type', ''), 'unknown'), left(e->>'country', 2), v_props)
  on conflict (event_id) do nothing;
exception when invalid_text_representation or check_violation then
  return;  -- malformed analytics must never break the site
end $$;

-- ------------------------------------------------------- dashboard stats ---
create or replace function public.dashboard_stats(p_from timestamptz, p_to timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare span interval := p_to - p_from; v_out jsonb;
begin
  if not public.is_staff_member() then raise exception 'Not authorised' using errcode = '42501'; end if;
  with scoped as (
    select b.*, pc.current_status from public.bookings b join public.parcels pc on pc.booking_id = b.id
    where public.is_admin() or public.can_view_finance()
       or b.origin_branch_id in (select public.my_branch_ids()) or b.destination_branch_id in (select public.my_branch_ids())
  ), cur as (select * from scoped where created_at >= p_from and created_at < p_to),
     prev as (select * from scoped where created_at >= p_from - span and created_at < p_from)
  select jsonb_build_object(
    'total_bookings', (select count(*) from cur),
    'prev_total_bookings', (select count(*) from prev),
    'today_bookings', (select count(*) from scoped where created_at >= date_trunc('day', now() at time zone 'Africa/Nairobi') at time zone 'Africa/Nairobi'),
    'awaiting_processing', (select count(*) from scoped where current_status in ('booking_received', 'booking_confirmed', 'received_at_origin')),
    'in_transit', (select count(*) from scoped where current_status in ('dispatched', 'in_transit', 'arrived_at_destination', 'out_for_delivery')),
    'delivered', (select count(*) from cur where current_status = 'delivered'),
    'delayed', (select count(*) from scoped where current_status = 'delayed'),
    'cancelled', (select count(*) from cur where status in ('cancelled', 'rejected')),
    'revenue', case when public.can_view_finance() then (select coalesce(sum(p.amount), 0) from public.payments p join cur on cur.id = p.booking_id where p.status = 'paid') end,
    'prev_revenue', case when public.can_view_finance() then (select coalesce(sum(p.amount), 0) from public.payments p join prev on prev.id = p.booking_id where p.status = 'paid') end,
    'pending_payments', (select count(*) from cur where payment_status = 'pending'),
    'paid_bookings', (select count(*) from cur where payment_status = 'paid'),
    'total_customers', (select count(distinct customer_id) from scoped),
    'active_branches', (select count(*) from public.branches where is_active),
    'bookings_by_day', (select coalesce(jsonb_agg(jsonb_build_object('day', d, 'count', c, 'revenue', r) order by d), '[]')
        from (select (created_at at time zone 'Africa/Nairobi')::date d, count(*) c,
                     coalesce(sum(delivery_charge) filter (where payment_status = 'paid'), 0) r
              from cur group by 1) x),
    'status_distribution', (select coalesce(jsonb_object_agg(current_status, c), '{}') from (select current_status, count(*) c from cur group by 1) x),
    'top_destinations', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'count', c) order by c desc), '[]')
        from (select d.name, count(*) c from cur join public.destinations d on d.id = cur.arrival_destination_id group by 1 order by 2 desc limit 8) x),
    'branch_performance', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'count', c) order by c desc), '[]')
        from (select br.name, count(*) c from cur join public.branches br on br.id = cur.origin_branch_id group by 1) x),
    'payment_methods', (select coalesce(jsonb_object_agg(payment_method, c), '{}') from (select payment_method, count(*) c from cur group by 1) x)
  ) into v_out;
  return v_out;
end $$;

create or replace function public.analytics_summary(p_from timestamptz, p_to timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_out jsonb;
begin
  if not public.is_admin() then raise exception 'Not authorised' using errcode = '42501'; end if;
  with ev as (select * from public.site_analytics where created_at >= p_from and created_at < p_to)
  select jsonb_build_object(
    'page_views', (select count(*) from ev where event_name = 'page_view'),
    'unique_visitors', (select count(distinct visitor_id) from ev),
    'sessions', (select count(distinct session_id) from ev),
    'by_day', (select coalesce(jsonb_agg(jsonb_build_object('day', d, 'views', v, 'visitors', u) order by d), '[]')
       from (select (created_at at time zone 'Africa/Nairobi')::date d, count(*) filter (where event_name = 'page_view') v,
                    count(distinct visitor_id) u from ev group by 1) x),
    'top_pages', (select coalesce(jsonb_agg(jsonb_build_object('path', page_path, 'views', c) order by c desc), '[]')
       from (select page_path, count(*) c from ev where event_name = 'page_view' group by 1 order by 2 desc limit 10) x),
    'referrers', (select coalesce(jsonb_agg(jsonb_build_object('source', s, 'count', c) order by c desc), '[]')
       from (select coalesce(utm_source, referrer_host, 'direct') s, count(distinct session_id) c from ev group by 1 order by 2 desc limit 10) x),
    'devices', (select coalesce(jsonb_object_agg(device_type, c), '{}') from (select device_type, count(distinct visitor_id) c from ev group by 1) x),
    'countries', (select coalesce(jsonb_object_agg(coalesce(country, '??'), c), '{}') from (select country, count(distinct visitor_id) c from ev group by 1) x),
    'events', (select coalesce(jsonb_object_agg(event_name, c), '{}') from (select event_name, count(*) c from ev group by 1) x),
    'funnel', jsonb_build_object(
       'visitors', (select count(distinct visitor_id) from ev),
       'clicked_book', (select count(distinct visitor_id) from ev where event_name = 'click_book_parcel'),
       'started_booking', (select count(distinct visitor_id) from ev where event_name = 'booking_started'),
       'completed_booking', (select count(distinct visitor_id) from ev where event_name = 'booking_completed')),
    'popular_destinations', (select coalesce(jsonb_agg(jsonb_build_object('name', d, 'count', c) order by c desc), '[]')
       from (select properties->>'destination' d, count(*) c from ev where properties ? 'destination' group by 1 order by 2 desc limit 8) x)
  ) into v_out;
  return v_out;
end $$;
