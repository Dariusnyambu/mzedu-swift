-- ============================================================================
-- Mzedu Swift — 0002 Operations
-- Customers, quotations, bookings, parcels, tracking events, payments,
-- notifications, plus the server-side business functions that own pricing,
-- reference generation, booking creation, tracking and payment recording.
-- ============================================================================

-- --------------------------------------------------------------- tables ----
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  phone text not null unique,               -- normalised +254…
  email text,
  is_flagged boolean not null default false,
  flag_reason text,
  merged_into uuid references public.customers(id),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.customers (lower(full_name));
create trigger trg_customers_updated before update on public.customers
  for each row execute function public.touch_updated_at();

create table public.quotations (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  origin_destination_id uuid not null references public.destinations(id),
  arrival_destination_id uuid not null references public.destinations(id),
  weight_kg numeric(10,2) not null,
  declared_value numeric(12,2) not null,
  description text,
  dimensions jsonb,
  pricing_rule_id uuid references public.pricing_rules(id),
  quote jsonb not null,                     -- full calculation snapshot
  total numeric(12,2),                      -- NULL = custom quotation required
  valid_until timestamptz not null,
  created_at timestamptz not null default now()
);
create index on public.quotations (created_at desc);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  booking_reference text not null unique,
  receipt_number text not null unique,
  receipt_token_hash text not null,         -- sha256 of the one-time access token
  idempotency_key uuid not null unique,     -- blocks duplicate submissions
  customer_id uuid not null references public.customers(id),
  quotation_id uuid references public.quotations(id),

  sender_name text not null,
  sender_phone text not null,
  sender_email text,
  pickup_location text not null,
  origin_branch_id uuid not null references public.branches(id),

  receiver_name text not null,
  receiver_phone text not null,
  receiver_email text,
  delivery_address text,
  destination_branch_id uuid not null references public.branches(id),

  origin_destination_id uuid not null references public.destinations(id),
  arrival_destination_id uuid not null references public.destinations(id),
  route_id uuid references public.routes(id),

  delivery_type text not null default 'standard',
  payment_method public.payment_method not null,
  pricing_snapshot jsonb not null,
  delivery_charge numeric(12,2),            -- NULL when custom quote needed
  requires_custom_quote boolean not null default false,

  status public.booking_status not null default 'pending_review',
  payment_status public.payment_status not null default 'pending',
  status_reason text,
  source text not null default 'website',
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  receipt_regenerated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint charge_or_quote check (requires_custom_quote or delivery_charge is not null)
);
create index on public.bookings (created_at desc);
create index on public.bookings (status);
create index on public.bookings (payment_status);
create index on public.bookings (origin_branch_id);
create index on public.bookings (destination_branch_id);
create index on public.bookings (customer_id);
create trigger trg_bookings_updated before update on public.bookings
  for each row execute function public.touch_updated_at();

create table public.parcels (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references public.bookings(id) on delete restrict,
  tracking_number text not null unique,
  description text not null,
  weight_kg numeric(10,2) not null check (weight_kg > 0),
  declared_value numeric(12,2) not null check (declared_value >= 0),
  number_of_packages int not null default 1 check (number_of_packages between 1 and 500),
  dimensions jsonb,
  special_instructions text,
  current_status public.parcel_status not null default 'booking_received',
  current_branch_id uuid references public.branches(id),
  route_id uuid references public.routes(id),
  estimated_delivery_at timestamptz,        -- set by staff; never auto-invented
  delivery_attempts int not null default 0,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.parcels (current_status);
create trigger trg_parcels_updated before update on public.parcels
  for each row execute function public.touch_updated_at();

-- Append-only tracking history.
create table public.tracking_events (
  id bigint generated always as identity primary key,
  parcel_id uuid not null references public.parcels(id) on delete restrict,
  status public.parcel_status not null,
  location text,
  branch_id uuid references public.branches(id),
  description text,
  is_public boolean not null default true,
  recorded_by uuid references auth.users(id),
  recorded_by_name text,
  occurred_at timestamptz not null default now()
);
create index on public.tracking_events (parcel_id, occurred_at);

create or replace function public.block_tracking_event_mutation() returns trigger
language plpgsql as $$
begin
  raise exception 'Tracking history is append-only; records cannot be modified or deleted'
    using errcode = 'P0001';
end $$;
create trigger trg_tracking_immutable before update or delete on public.tracking_events
  for each row execute function public.block_tracking_event_mutation();

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete restrict,
  method public.payment_method not null,
  provider text not null default 'manual',  -- manual | daraja | pesapal
  amount numeric(12,2) not null check (amount > 0),
  currency text not null default 'KES',
  status public.payment_status not null default 'pending',
  payer_phone text,
  provider_checkout_id text,
  provider_transaction_id text,
  failure_reason text,
  paid_at timestamptz,
  recorded_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index payments_provider_txn_unique on public.payments (provider, provider_transaction_id)
  where provider_transaction_id is not null;
create unique index payments_provider_checkout_unique on public.payments (provider, provider_checkout_id)
  where provider_checkout_id is not null;
create index on public.payments (booking_id);
create index on public.payments (status, created_at desc);
create trigger trg_payments_updated before update on public.payments
  for each row execute function public.touch_updated_at();

-- Every provider callback is logged once; the unique key makes repeats no-ops.
create table public.payment_callbacks (
  id bigint generated always as identity primary key,
  provider text not null,
  idempotency_key text not null,
  payload jsonb not null,
  outcome text,
  received_at timestamptz not null default now(),
  unique (provider, idempotency_key)
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  audience text not null check (audience in ('customer', 'admin')),
  channel text not null check (channel in ('in_app', 'email', 'sms', 'whatsapp')),
  template text not null,
  recipient text,                           -- phone/email for customer channels
  title text not null,
  body text not null,
  booking_id uuid references public.bookings(id) on delete set null,
  parcel_id uuid references public.parcels(id) on delete set null,
  -- queued → sent | failed | not_configured. Never marked sent without a provider.
  status text not null default 'queued'
    check (status in ('queued', 'sent', 'failed', 'not_configured', 'read')),
  provider_message_id text,
  attempts int not null default 0,
  last_error text,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index on public.notifications (audience, status, created_at desc);

create table public.receipt_lookup_attempts (
  id bigint generated always as identity primary key,
  booking_reference text not null,
  succeeded boolean not null,
  attempted_at timestamptz not null default now()
);
create index on public.receipt_lookup_attempts (booking_reference, attempted_at desc);

-- ------------------------------------------------------ code generation ----
create or replace function public.random_digits(n int) returns text
language plpgsql volatile set search_path = public as $$
declare hex text := ''; out text := ''; i int;
begin
  -- gen_random_uuid() is a cryptographically secure source built into PostgreSQL.
  while length(hex) < n * 2 loop hex := hex || replace(gen_random_uuid()::text, '-', ''); end loop;
  for i in 0..n-1 loop out := out || (('x' || substr(hex, i * 2 + 1, 2))::bit(8)::int % 10)::text; end loop;
  return out;
end $$;

-- Tracking format is configurable through site_settings.tracking_format:
-- {"prefix":"MZS","include_year":true,"digits":6}  →  MZS-2026-483920
create or replace function public.generate_tracking_number() returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  fmt jsonb := public.get_setting('tracking_format', '{"prefix":"MZS","include_year":true,"digits":6}');
  prefix text := upper(coalesce(fmt->>'prefix', 'MZS'));
  digits int := greatest(6, least(12, coalesce((fmt->>'digits')::int, 6)));
  candidate text;
  tries int := 0;
begin
  loop
    candidate := prefix
      || case when coalesce((fmt->>'include_year')::boolean, true)
              then '-' || to_char(now() at time zone 'Africa/Nairobi', 'YYYY') else '' end
      || '-' || public.random_digits(digits);
    exit when not exists (select 1 from public.parcels where tracking_number = candidate);
    tries := tries + 1;
    if tries > 25 then raise exception 'Could not allocate a unique tracking number'; end if;
  end loop;
  return candidate;
end $$;

create or replace function public.generate_reference(prefix text, n int default 6) returns text
language sql volatile as $$
  select prefix || '-' || to_char(now() at time zone 'Africa/Nairobi', 'YYYY') || '-' || public.random_digits(n)
$$;

-- ---------------------------------------------------------------- pricing --
-- Finds an active route serving both destinations (as end-points or stops).
create or replace function public.find_route(p_origin uuid, p_destination uuid) returns uuid
language sql stable security definer set search_path = public as $$
  with route_points as (
    select r.id, r.status, r.sort_order, r.origin_destination_id as d from public.routes r
    union all select r.id, r.status, r.sort_order, r.arrival_destination_id from public.routes r
    union all select r.id, r.status, r.sort_order, s.destination_id
      from public.routes r join public.route_stops s on s.route_id = r.id
  )
  select a.id from route_points a
  join route_points b on b.id = a.id
  where a.d = p_origin and b.d = p_destination
  order by (a.status = 'active') desc, a.sort_order
  limit 1
$$;

create or replace function public.calculate_quote(
  p_origin uuid, p_destination uuid, p_weight numeric, p_value numeric,
  p_charge_codes text[] default '{}'
) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_route public.routes%rowtype;
  v_route_id uuid;
  v_rule public.pricing_rules%rowtype;
  v_charges jsonb := '[]'::jsonb;
  v_charge_total numeric := 0;
  v_origin text; v_dest text;
  custom_msg constant text := 'Your parcel requires a custom delivery quotation. Please contact Mzedu Swift.';
begin
  if p_weight is null or p_weight <= 0 or p_weight > 10000 then
    return jsonb_build_object('ok', false, 'error', 'invalid_weight', 'message', 'Enter a parcel weight greater than 0 KG.');
  end if;
  if p_value is null or p_value < 0 or p_value > 100000000 then
    return jsonb_build_object('ok', false, 'error', 'invalid_value', 'message', 'Enter a valid declared value in KSh.');
  end if;
  select name into v_origin from public.destinations where id = p_origin and is_active;
  select name into v_dest from public.destinations where id = p_destination and is_active;
  if v_origin is null or v_dest is null then
    return jsonb_build_object('ok', false, 'error', 'invalid_location', 'message', 'Select a valid pickup location and destination.');
  end if;
  if p_origin = p_destination then
    return jsonb_build_object('ok', false, 'error', 'same_location', 'message', 'Pickup and destination must be different.');
  end if;

  v_route_id := public.find_route(p_origin, p_destination);
  if v_route_id is not null then
    select * into v_route from public.routes where id = v_route_id;
    if v_route.status <> 'active' then
      return jsonb_build_object('ok', false, 'error', 'route_unavailable',
        'message', 'This route is temporarily unavailable. Please contact Mzedu Swift.');
    end if;
  end if;

  select * into v_rule from public.pricing_rules pr
  where pr.is_active
    and pr.effective_from <= now() and (pr.effective_to is null or pr.effective_to > now())
    and p_weight < pr.max_weight_kg and p_value < pr.max_declared_value
    and (pr.destination_id is null or pr.destination_id = p_destination)
    and (pr.route_id is null or pr.route_id = v_route_id)
  order by (pr.route_id is not null) desc, (pr.destination_id is not null) desc,
           pr.priority asc, pr.price asc
  limit 1;

  if v_route_id is null or v_rule.id is null then
    return jsonb_build_object(
      'ok', true, 'quotable', false, 'currency', 'KES',
      'reason', case when v_route_id is null then 'route_not_serviced' else 'outside_pricing_tiers' end,
      'message', custom_msg,
      'origin', jsonb_build_object('id', p_origin, 'name', v_origin),
      'destination', jsonb_build_object('id', p_destination, 'name', v_dest),
      'weight_kg', p_weight, 'declared_value', p_value, 'total', null);
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('code', code, 'name', name, 'amount', amount)), '[]'::jsonb),
         coalesce(sum(amount), 0)
    into v_charges, v_charge_total
  from public.special_charges where is_active and code = any(coalesce(p_charge_codes, '{}'));

  return jsonb_build_object(
    'ok', true, 'quotable', true, 'currency', 'KES',
    'origin', jsonb_build_object('id', p_origin, 'name', v_origin),
    'destination', jsonb_build_object('id', p_destination, 'name', v_dest),
    'route', jsonb_build_object('id', v_route.id, 'name', v_route.name,
                                'estimated_delivery_text', v_route.estimated_delivery_text),
    'tier', jsonb_build_object('id', v_rule.id, 'name', v_rule.name,
                               'max_weight_kg', v_rule.max_weight_kg,
                               'max_declared_value', v_rule.max_declared_value),
    'weight_kg', p_weight, 'declared_value', p_value,
    'base_price', v_rule.price, 'charges', v_charges,
    'total', v_rule.price + v_charge_total);
end $$;

create or replace function public.create_quotation(
  p_origin uuid, p_destination uuid, p_weight numeric, p_value numeric,
  p_description text default null, p_dimensions jsonb default null
) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  q jsonb := public.calculate_quote(p_origin, p_destination, p_weight, p_value);
  v_ref text; v_valid timestamptz;
begin
  if not (q->>'ok')::boolean then return q; end if;
  if length(coalesce(p_description, '')) > 500 then
    return jsonb_build_object('ok', false, 'error', 'invalid_description', 'message', 'Description is too long.');
  end if;
  v_valid := now() + make_interval(days => coalesce((public.get_setting('quotation_validity_days', '7'))::text::int, 7));
  loop
    v_ref := public.generate_reference('QT');
    exit when not exists (select 1 from public.quotations where reference = v_ref);
  end loop;
  insert into public.quotations (reference, origin_destination_id, arrival_destination_id, weight_kg,
    declared_value, description, dimensions, pricing_rule_id, quote, total, valid_until)
  values (v_ref, p_origin, p_destination, p_weight, p_value, nullif(trim(p_description), ''),
    p_dimensions, nullif(q#>>'{tier,id}', '')::uuid, q, (q->>'total')::numeric, v_valid);
  return q || jsonb_build_object('reference', v_ref, 'valid_until', v_valid, 'created_at', now());
end $$;

-- ---------------------------------------------------------- notifications --
create or replace function public.queue_customer_notification(
  p_booking uuid, p_parcel uuid, p_template text, p_title text, p_body text
) returns void
language plpgsql security definer set search_path = public as $$
declare b public.bookings%rowtype; prefs jsonb := public.get_setting('notification_settings', '{}');
begin
  select * into b from public.bookings where id = p_booking;
  if coalesce((prefs->>'sms_enabled')::boolean, true) then
    insert into public.notifications (audience, channel, template, recipient, title, body, booking_id, parcel_id)
    values ('customer', 'sms', p_template, b.sender_phone, p_title, p_body, p_booking, p_parcel);
  end if;
  if coalesce((prefs->>'email_enabled')::boolean, true) and b.sender_email is not null then
    insert into public.notifications (audience, channel, template, recipient, title, body, booking_id, parcel_id)
    values ('customer', 'email', p_template, b.sender_email, p_title, p_body, p_booking, p_parcel);
  end if;
end $$;

create or replace function public.queue_admin_notification(
  p_template text, p_title text, p_body text, p_booking uuid default null, p_parcel uuid default null
) returns void
language sql security definer set search_path = public as $$
  insert into public.notifications (audience, channel, template, title, body, booking_id, parcel_id, status)
  values ('admin', 'in_app', p_template, p_title, p_body, p_booking, p_parcel, 'sent')
$$;

-- ------------------------------------------------------- booking creation --
create or replace function public.create_booking(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_key uuid;
  v_existing public.bookings%rowtype;
  v_sender_phone text := public.normalize_ke_phone(p#>>'{sender,phone}');
  v_receiver_phone text := public.normalize_ke_phone(p#>>'{receiver,phone}');
  v_sender_name text := trim(coalesce(p#>>'{sender,name}', ''));
  v_receiver_name text := trim(coalesce(p#>>'{receiver,name}', ''));
  v_sender_email text := nullif(lower(trim(coalesce(p#>>'{sender,email}', ''))), '');
  v_receiver_email text := nullif(lower(trim(coalesce(p#>>'{receiver,email}', ''))), '');
  v_pickup text := trim(coalesce(p#>>'{sender,pickup_location}', ''));
  v_desc text := trim(coalesce(p#>>'{parcel,description}', ''));
  v_weight numeric; v_value numeric; v_packages int;
  v_method public.payment_method;
  v_origin_branch public.branches%rowtype; v_dest_branch public.branches%rowtype;
  v_quote jsonb; v_customer uuid; v_booking uuid; v_parcel uuid;
  v_ref text; v_receipt text; v_tracking text; v_token text;
  v_quotation uuid;
  v_arrival uuid;
  errors jsonb := '{}'::jsonb;
begin
  -- Idempotency: a retried submission returns the original booking.
  begin v_key := (p->>'idempotency_key')::uuid;
  exception when others then v_key := null; end;
  if v_key is null then
    return jsonb_build_object('ok', false, 'error', 'invalid_request', 'message', 'Missing submission key. Please reload and try again.');
  end if;
  select * into v_existing from public.bookings where idempotency_key = v_key;
  if found then
    return jsonb_build_object('ok', true, 'duplicate', true,
      'booking_reference', v_existing.booking_reference,
      'tracking_number', (select tracking_number from public.parcels where booking_id = v_existing.id),
      'message', 'This booking was already submitted.');
  end if;

  -- Field validation (mirrors the client-side zod schema; this is authoritative).
  begin v_weight := (p#>>'{parcel,weight_kg}')::numeric; exception when others then v_weight := null; end;
  begin v_value := (p#>>'{parcel,declared_value}')::numeric; exception when others then v_value := null; end;
  begin v_packages := coalesce((p#>>'{parcel,number_of_packages}')::int, 1); exception when others then v_packages := null; end;
  begin v_method := (p->>'payment_method')::public.payment_method; exception when others then v_method := null; end;

  if length(v_sender_name) not between 2 and 120 then errors := errors || '{"sender.name":"Enter the sender''s full name."}'; end if;
  if v_sender_phone is null then errors := errors || '{"sender.phone":"Enter a valid Kenyan phone number."}'; end if;
  if v_sender_email is not null and v_sender_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then errors := errors || '{"sender.email":"Enter a valid email or leave it blank."}'; end if;
  if length(v_pickup) not between 2 and 200 then errors := errors || '{"sender.pickup_location":"Enter the pickup location."}'; end if;
  if length(v_receiver_name) not between 2 and 120 then errors := errors || '{"receiver.name":"Enter the receiver''s full name."}'; end if;
  if v_receiver_phone is null then errors := errors || '{"receiver.phone":"Enter a valid Kenyan phone number."}'; end if;
  if v_receiver_email is not null and v_receiver_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then errors := errors || '{"receiver.email":"Enter a valid email or leave it blank."}'; end if;
  if length(v_desc) not between 3 and 500 then errors := errors || '{"parcel.description":"Describe the parcel contents (3–500 characters)."}'; end if;
  if v_weight is null or v_weight <= 0 or v_weight > 10000 then errors := errors || '{"parcel.weight_kg":"Enter a weight greater than 0 KG."}'; end if;
  if v_value is null or v_value < 0 then errors := errors || '{"parcel.declared_value":"Enter the declared value in KSh."}'; end if;
  if v_packages is null or v_packages not between 1 and 500 then errors := errors || '{"parcel.number_of_packages":"Enter between 1 and 500 packages."}'; end if;
  if v_method is null then errors := errors || '{"payment_method":"Choose a payment method."}'; end if;
  if v_method = 'card' and not coalesce((public.get_setting('payment_config', '{}')->>'card_enabled')::boolean, false) then
    errors := errors || '{"payment_method":"Card payments are not available yet. Choose M-Pesa or cash."}';
  end if;

  select * into v_origin_branch from public.branches where id = nullif(p#>>'{sender,origin_branch_id}', '')::uuid and is_active;
  if not found then errors := errors || '{"sender.origin_branch_id":"Choose a pickup branch."}'; end if;
  select * into v_dest_branch from public.branches where id = nullif(p#>>'{receiver,destination_branch_id}', '')::uuid and is_active;
  if not found then errors := errors || '{"receiver.destination_branch_id":"Choose a delivery branch."}'; end if;
  -- Destination may differ from the delivery branch's town (e.g. Diani served
  -- from the Mombasa branch). Pricing always uses the chosen destination.
  v_arrival := coalesce(nullif(p#>>'{receiver,destination_id}', '')::uuid, v_dest_branch.destination_id);
  if v_arrival is not null and not exists (select 1 from public.destinations where id = v_arrival and is_active) then
    errors := errors || '{"receiver.destination_id":"Choose a valid destination."}';
  end if;
  if v_origin_branch.id is not null and v_origin_branch.id = v_dest_branch.id then
    errors := errors || '{"receiver.destination_branch_id":"Delivery branch must differ from the pickup branch."}';
  end if;

  if errors <> '{}'::jsonb then
    return jsonb_build_object('ok', false, 'error', 'validation_failed', 'message', 'Please correct the highlighted fields.', 'fields', errors);
  end if;

  -- Price is always recomputed here; any client-side figure is ignored.
  v_quote := public.calculate_quote(v_origin_branch.destination_id, v_arrival, v_weight, v_value,
                                    array(select jsonb_array_elements_text(coalesce(p->'charge_codes', '[]'))));
  if not (v_quote->>'ok')::boolean then
    return jsonb_build_object('ok', false, 'error', v_quote->>'error', 'message', v_quote->>'message');
  end if;

  if nullif(p->>'quotation_reference', '') is not null then
    select id into v_quotation from public.quotations where reference = upper(p->>'quotation_reference');
  end if;

  insert into public.customers (full_name, phone, email)
  values (v_sender_name, v_sender_phone, v_sender_email)
  on conflict (phone) do update
    set full_name = excluded.full_name, email = coalesce(excluded.email, public.customers.email)
  returning id into v_customer;

  loop
    v_ref := public.generate_reference('BKG');
    exit when not exists (select 1 from public.bookings where booking_reference = v_ref);
  end loop;
  loop
    v_receipt := public.generate_reference('RCT');
    exit when not exists (select 1 from public.bookings where receipt_number = v_receipt);
  end loop;
  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');  -- 244 random bits
  v_tracking := public.generate_tracking_number();

  insert into public.bookings (
    booking_reference, receipt_number, receipt_token_hash, idempotency_key, customer_id, quotation_id,
    sender_name, sender_phone, sender_email, pickup_location, origin_branch_id,
    receiver_name, receiver_phone, receiver_email, delivery_address, destination_branch_id,
    origin_destination_id, arrival_destination_id, route_id,
    delivery_type, payment_method, pricing_snapshot, delivery_charge, requires_custom_quote, source)
  values (
    v_ref, v_receipt, encode(sha256(convert_to(v_token, 'utf8')), 'hex'), v_key, v_customer, v_quotation,
    v_sender_name, v_sender_phone, v_sender_email, v_pickup, v_origin_branch.id,
    v_receiver_name, v_receiver_phone, v_receiver_email, nullif(trim(coalesce(p#>>'{receiver,delivery_address}', '')), ''), v_dest_branch.id,
    v_origin_branch.destination_id, v_arrival, nullif(v_quote#>>'{route,id}', '')::uuid,
    coalesce(nullif(p#>>'{parcel,delivery_type}', ''), 'standard'), v_method, v_quote,
    (v_quote->>'total')::numeric, not (v_quote->>'quotable')::boolean, coalesce(nullif(p->>'source', ''), 'website'))
  returning id into v_booking;

  -- Concurrent bookings can race for the same random number; the unique
  -- index is the final arbiter, so retry with a fresh number on conflict.
  for attempt in 1..5 loop
    begin
      insert into public.parcels (booking_id, tracking_number, description, weight_kg, declared_value,
        number_of_packages, dimensions, special_instructions, current_branch_id, route_id)
      values (v_booking, v_tracking, v_desc, v_weight, v_value, v_packages, p#>'{parcel,dimensions}',
        nullif(trim(coalesce(p#>>'{parcel,special_instructions}', '')), ''), v_origin_branch.id,
        nullif(v_quote#>>'{route,id}', '')::uuid)
      returning id into v_parcel;
      exit;
    exception when unique_violation then
      if attempt = 5 then raise; end if;
      v_tracking := public.generate_tracking_number();
    end;
  end loop;

  insert into public.tracking_events (parcel_id, status, location, branch_id, description, recorded_by_name)
  values (v_parcel, 'booking_received', v_origin_branch.name, v_origin_branch.id,
          'Booking received and awaiting confirmation.', 'Mzedu Swift');

  if (v_quote->>'quotable')::boolean then
    insert into public.payments (booking_id, method, provider, amount, payer_phone)
    values (v_booking, v_method, case when v_method = 'cash' then 'manual' else 'pending_provider' end,
            (v_quote->>'total')::numeric, v_sender_phone);
  end if;

  perform public.queue_customer_notification(v_booking, v_parcel, 'booking_received',
    'Booking received',
    format('Mzedu Swift: booking %s received. Tracking no. %s. We will confirm shortly.', v_ref, v_tracking));
  perform public.queue_admin_notification('new_booking', 'New booking ' || v_ref,
    format('%s → %s · %s kg', v_origin_branch.name, v_dest_branch.name, v_weight), v_booking, v_parcel);

  return jsonb_build_object('ok', true, 'duplicate', false,
    'booking_reference', v_ref, 'tracking_number', v_tracking, 'receipt_number', v_receipt,
    'receipt_token', v_token, 'requires_custom_quote', not (v_quote->>'quotable')::boolean,
    'delivery_charge', v_quote->'total');
exception
  when invalid_text_representation then
    return jsonb_build_object('ok', false, 'error', 'validation_failed',
      'message', 'Some selections were invalid. Please reselect the branches and destination.');
end $$;

-- ----------------------------------------------------------------- receipt --
create or replace function public.booking_receipt_payload(p_booking uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'booking_reference', b.booking_reference, 'receipt_number', b.receipt_number,
    'tracking_number', pc.tracking_number, 'created_at', b.created_at,
    'status', b.status, 'payment_status', b.payment_status, 'payment_method', b.payment_method,
    'requires_custom_quote', b.requires_custom_quote, 'delivery_charge', b.delivery_charge,
    'pricing', b.pricing_snapshot,
    'payment_reference', (select coalesce(provider_transaction_id, provider_checkout_id) from public.payments
                          where booking_id = b.id and status = 'paid' order by paid_at desc limit 1),
    'sender', jsonb_build_object('name', b.sender_name, 'phone', b.sender_phone, 'email', b.sender_email,
                                 'pickup_location', b.pickup_location, 'branch', ob.name),
    'receiver', jsonb_build_object('name', b.receiver_name, 'phone', b.receiver_phone, 'email', b.receiver_email,
                                   'destination', dd.name, 'branch', db.name),
    'parcel', jsonb_build_object('description', pc.description, 'weight_kg', pc.weight_kg,
                                 'declared_value', pc.declared_value, 'number_of_packages', pc.number_of_packages),
    'regenerated_at', b.receipt_regenerated_at)
  from public.bookings b
  join public.parcels pc on pc.booking_id = b.id
  join public.branches ob on ob.id = b.origin_branch_id
  join public.branches db on db.id = b.destination_branch_id
  join public.destinations dd on dd.id = b.arrival_destination_id
  where b.id = p_booking
$$;

-- Used by the confirmation page with the one-time token returned at booking.
create or replace function public.get_receipt_by_token(p_reference text, p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_id uuid;
begin
  select id into v_id from public.bookings
  where booking_reference = upper(trim(p_reference))
    and receipt_token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'utf8')), 'hex');
  if v_id is null then return jsonb_build_object('ok', false, 'message', 'Receipt not found.'); end if;
  return jsonb_build_object('ok', true, 'receipt', public.booking_receipt_payload(v_id));
end $$;

-- Re-retrieval: booking reference + the sender's or receiver's phone number.
-- Throttled per reference to stop phone-number guessing.
create or replace function public.lookup_receipt(p_reference text, p_phone text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_ref text := upper(trim(coalesce(p_reference, '')));
  v_phone text := public.normalize_ke_phone(p_phone);
  v_id uuid;
  v_fails int;
begin
  select count(*) into v_fails from public.receipt_lookup_attempts
  where booking_reference = v_ref and not succeeded and attempted_at > now() - interval '15 minutes';
  if v_fails >= 5 then
    return jsonb_build_object('ok', false, 'error', 'rate_limited',
      'message', 'Too many attempts. Please wait 15 minutes or contact Mzedu Swift.');
  end if;
  select id into v_id from public.bookings
  where booking_reference = v_ref and v_phone is not null and v_phone in (sender_phone, receiver_phone);
  insert into public.receipt_lookup_attempts (booking_reference, succeeded) values (v_ref, v_id is not null);
  if v_id is null then
    return jsonb_build_object('ok', false, 'error', 'not_found',
      'message', 'We couldn''t find a booking matching that reference and phone number.');
  end if;
  return jsonb_build_object('ok', true, 'receipt', public.booking_receipt_payload(v_id));
end $$;

create or replace function public.admin_get_receipt(p_booking uuid, p_regenerate boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare b public.bookings%rowtype;
begin
  select * into b from public.bookings where id = p_booking;
  if not found or not (public.can_view_finance() or public.can_access_branch(b.origin_branch_id)
                       or public.can_access_branch(b.destination_branch_id)) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  if p_regenerate then
    update public.bookings set receipt_regenerated_at = now() where id = p_booking;
    insert into public.audit_logs (actor_id, action, entity_type, entity_id)
    values (auth.uid(), 'receipt_regenerated', 'bookings', p_booking::text);
  end if;
  return public.booking_receipt_payload(p_booking);
end $$;

-- ------------------------------------------------------------- tracking ----
-- Public lookup. Returns progress only — never names, phones or emails.
create or replace function public.track_parcel(p_tracking text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb; v_show_desc boolean := coalesce((public.get_setting('tracking_show_description', 'true'))::text::boolean, true);
begin
  select jsonb_build_object(
    'found', true,
    'tracking_number', pc.tracking_number,
    'booked_at', b.created_at,
    'origin', od.name, 'destination', dd.name,
    'origin_branch', ob.name, 'destination_branch', db.name,
    'status', pc.current_status,
    'estimated_delivery_at', pc.estimated_delivery_at,
    'description', case when v_show_desc then pc.description end,
    'number_of_packages', pc.number_of_packages,
    'events', coalesce((select jsonb_agg(jsonb_build_object(
        'status', te.status, 'occurred_at', te.occurred_at, 'location', te.location,
        'description', te.description, 'recorded_by', te.recorded_by_name) order by te.occurred_at desc, te.id desc)
      from public.tracking_events te where te.parcel_id = pc.id and te.is_public), '[]'::jsonb))
  into v
  from public.parcels pc
  join public.bookings b on b.id = pc.booking_id
  join public.destinations od on od.id = b.origin_destination_id
  join public.destinations dd on dd.id = b.arrival_destination_id
  join public.branches ob on ob.id = b.origin_branch_id
  join public.branches db on db.id = b.destination_branch_id
  where pc.tracking_number = upper(trim(coalesce(p_tracking, '')));

  return coalesce(v, jsonb_build_object('found', false,
    'message', 'We couldn''t find a parcel with this tracking number. Please check the number and try again.'));
end $$;

-- Staff status update. The only write path for parcel status: always appends
-- a tracking event, syncs the booking, queues notifications and audits.
create or replace function public.update_parcel_status(
  p_parcel uuid, p_status public.parcel_status, p_location text default null,
  p_description text default null, p_branch uuid default null,
  p_estimated_delivery_at timestamptz default null, p_is_public boolean default true
) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  pc public.parcels%rowtype; b public.bookings%rowtype;
  v_name text; v_location text;
begin
  select * into pc from public.parcels where id = p_parcel for update;
  if not found then raise exception 'Parcel not found' using errcode = 'P0002'; end if;
  select * into b from public.bookings where id = pc.booking_id;
  if not (public.is_admin() or public.can_access_branch(b.origin_branch_id)
          or public.can_access_branch(b.destination_branch_id)) then
    raise exception 'Not authorised to update this parcel' using errcode = '42501';
  end if;
  if pc.current_status in ('delivered', 'cancelled', 'returned_to_sender') and not public.is_admin() then
    raise exception 'Parcel is closed (%). Only an administrator can reopen it.', pc.current_status using errcode = 'P0001';
  end if;
  if p_branch is not null and not public.can_access_branch(p_branch) and not public.is_admin() then
    raise exception 'Not authorised for that branch' using errcode = '42501';
  end if;

  -- Raise the transaction-local flag checked by trg_parcel_status_guard.
  perform set_config('mzedu.status_write', 'on', true);
  select nullif(split_part(full_name, ' ', 1), '') into v_name from public.profiles where id = auth.uid();
  v_location := coalesce(nullif(trim(p_location), ''), (select name from public.branches where id = p_branch));

  insert into public.tracking_events (parcel_id, status, location, branch_id, description, is_public, recorded_by, recorded_by_name)
  values (p_parcel, p_status, v_location, p_branch, nullif(trim(p_description), ''), p_is_public,
          auth.uid(), coalesce(v_name, 'Mzedu Swift staff'));

  update public.parcels set
    current_status = p_status,
    current_branch_id = coalesce(p_branch, current_branch_id),
    estimated_delivery_at = coalesce(p_estimated_delivery_at, estimated_delivery_at),
    delivery_attempts = delivery_attempts + case when p_status = 'delivery_attempted' then 1 else 0 end,
    delivered_at = case when p_status = 'delivered' then now() else delivered_at end
  where id = p_parcel;

  update public.bookings set status = case
      when p_status = 'delivered' then 'completed'::public.booking_status
      when p_status = 'cancelled' then 'cancelled'::public.booking_status
      when p_status = 'booking_confirmed' and status = 'pending_review' then 'confirmed'::public.booking_status
      else status end
  where id = b.id;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, old_data, new_data)
  values (auth.uid(), 'parcel_status_changed', 'parcels', p_parcel::text,
          jsonb_build_object('status', pc.current_status), jsonb_build_object('status', p_status, 'location', v_location));
  insert into public.staff_activity_logs (user_id, activity, details)
  values (auth.uid(), 'parcel_status_update', jsonb_build_object('tracking', pc.tracking_number, 'status', p_status));

  if p_status in ('dispatched', 'arrived_at_destination', 'out_for_delivery', 'delivered') then
    perform public.queue_customer_notification(b.id, p_parcel, p_status::text,
      initcap(replace(p_status::text, '_', ' ')),
      format('Mzedu Swift: parcel %s — %s%s.', pc.tracking_number,
             replace(p_status::text, '_', ' '), coalesce(' at ' || v_location, '')));
  end if;
  if p_status in ('delayed', 'returned_to_sender', 'delivery_attempted') then
    perform public.queue_admin_notification('parcel_' || p_status::text,
      format('Parcel %s: %s', pc.tracking_number, replace(p_status::text, '_', ' ')),
      coalesce(p_description, ''), b.id, p_parcel);
  end if;

  perform set_config('mzedu.status_write', 'off', true);
  return jsonb_build_object('ok', true, 'tracking_number', pc.tracking_number, 'status', p_status);
end $$;

-- Booking review actions (approve / reject / cancel).
create or replace function public.review_booking(p_booking uuid, p_action text, p_reason text default null) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare b public.bookings%rowtype; v_parcel uuid; v_new public.booking_status; v_pstatus public.parcel_status;
begin
  select * into b from public.bookings where id = p_booking for update;
  if not found then raise exception 'Booking not found' using errcode = 'P0002'; end if;
  if not (public.is_admin() or (public.has_role('branch_manager') and public.can_access_branch(b.origin_branch_id))) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  case p_action
    when 'confirm' then
      if b.status <> 'pending_review' then raise exception 'Only pending bookings can be confirmed'; end if;
      if b.requires_custom_quote then raise exception 'Set a custom delivery charge before confirming'; end if;
      v_new := 'confirmed'; v_pstatus := 'booking_confirmed';
    when 'reject' then
      if b.status <> 'pending_review' then raise exception 'Only pending bookings can be rejected'; end if;
      if coalesce(trim(p_reason), '') = '' then raise exception 'A reason is required'; end if;
      v_new := 'rejected'; v_pstatus := 'cancelled';
    when 'cancel' then
      if b.status in ('completed', 'cancelled', 'rejected') then raise exception 'Booking is already closed'; end if;
      if coalesce(trim(p_reason), '') = '' then raise exception 'A reason is required'; end if;
      v_new := 'cancelled'; v_pstatus := 'cancelled';
    else raise exception 'Unknown action %', p_action;
  end case;

  update public.bookings set status = v_new, status_reason = nullif(trim(p_reason), ''),
    reviewed_by = auth.uid(), reviewed_at = now() where id = p_booking;
  if v_new in ('rejected', 'cancelled') then
    update public.payments set status = 'cancelled' where booking_id = p_booking and status = 'pending';
    update public.bookings set payment_status = 'cancelled' where id = p_booking and payment_status = 'pending';
  end if;
  select id into v_parcel from public.parcels where booking_id = p_booking;
  perform public.update_parcel_status(v_parcel, v_pstatus, null,
    case when v_new = 'confirmed' then 'Booking confirmed.' else coalesce(p_reason, 'Booking ' || v_new) end);
  -- update_parcel_status maps cancelled→booking cancelled; restore 'rejected' explicitly.
  if v_new = 'rejected' then update public.bookings set status = 'rejected' where id = p_booking; end if;
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, old_data, new_data)
  values (auth.uid(), 'booking_' || p_action, 'bookings', p_booking::text,
          jsonb_build_object('status', b.status), jsonb_build_object('status', v_new, 'reason', p_reason));
  return jsonb_build_object('ok', true, 'status', v_new);
end $$;

-- Admin sets the charge for a booking that needed a custom quotation.
create or replace function public.set_custom_charge(p_booking uuid, p_amount numeric, p_note text default null) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare b public.bookings%rowtype;
begin
  if not public.is_admin() then raise exception 'Not authorised' using errcode = '42501'; end if;
  select * into b from public.bookings where id = p_booking for update;
  if not found or not b.requires_custom_quote then raise exception 'Booking does not need a custom charge'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Enter a charge greater than 0'; end if;
  update public.bookings set delivery_charge = p_amount, requires_custom_quote = false,
    pricing_snapshot = pricing_snapshot || jsonb_build_object('custom_charge', p_amount, 'custom_note', p_note)
  where id = p_booking;
  insert into public.payments (booking_id, method, provider, amount, payer_phone)
  values (p_booking, b.payment_method, case when b.payment_method = 'cash' then 'manual' else 'pending_provider' end, p_amount, b.sender_phone);
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, new_data)
  values (auth.uid(), 'custom_charge_set', 'bookings', p_booking::text, jsonb_build_object('amount', p_amount, 'note', p_note));
  return jsonb_build_object('ok', true);
end $$;

-- -------------------------------------------------------------- payments ---
create or replace function public.sync_booking_payment_status(p_booking uuid) returns void
language sql security definer set search_path = public as $$
  update public.bookings b set payment_status = coalesce((
    select case
      when bool_or(status = 'paid') then 'paid'
      when bool_or(status = 'refunded') then 'refunded'
      when bool_or(status = 'pending') then 'pending'
      when bool_or(status = 'failed') then 'failed'
      else 'cancelled' end::public.payment_status
    from public.payments where booking_id = p_booking), b.payment_status)
  where b.id = p_booking
$$;

-- Cash (or manually verified) payment recorded by authorised staff.
create or replace function public.record_manual_payment(
  p_booking uuid, p_method public.payment_method, p_amount numeric, p_reference text default null
) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare b public.bookings%rowtype; v_payment uuid;
begin
  select * into b from public.bookings where id = p_booking for update;
  if not found then raise exception 'Booking not found'; end if;
  if not (public.can_view_finance() or public.can_access_branch(b.origin_branch_id)) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  if b.payment_status = 'paid' then raise exception 'Booking is already paid'; end if;
  if b.delivery_charge is null then raise exception 'Set the delivery charge first'; end if;
  if p_amount <> b.delivery_charge then
    raise exception 'Amount (%) must equal the delivery charge (%)', p_amount, b.delivery_charge;
  end if;
  if p_method <> 'cash' and coalesce(trim(p_reference), '') = '' then
    raise exception 'A transaction reference is required for non-cash payments';
  end if;
  update public.payments set status = 'cancelled' where booking_id = p_booking and status = 'pending';
  insert into public.payments (booking_id, method, provider, amount, status, provider_transaction_id, paid_at, recorded_by)
  values (p_booking, p_method, 'manual', p_amount, 'paid', nullif(upper(trim(p_reference)), ''), now(), auth.uid())
  returning id into v_payment;
  perform public.sync_booking_payment_status(p_booking);
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, new_data)
  values (auth.uid(), 'payment_recorded', 'payments', v_payment::text,
          jsonb_build_object('booking', b.booking_reference, 'amount', p_amount, 'method', p_method));
  return jsonb_build_object('ok', true, 'payment_id', v_payment);
end $$;

-- Called ONLY by the payment Edge Function (service role) after it has
-- verified the callback's origin. Duplicate callbacks are ignored.
create or replace function public.process_payment_callback(
  p_provider text, p_checkout_id text, p_success boolean, p_transaction_id text,
  p_amount numeric, p_payload jsonb, p_failure_reason text default null
) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare pay public.payments%rowtype; v_inserted int; v_outcome text;
begin
  insert into public.payment_callbacks (provider, idempotency_key, payload)
  values (p_provider, p_checkout_id || ':' || coalesce(p_transaction_id, 'none'), p_payload)
  on conflict (provider, idempotency_key) do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted = 0 then return jsonb_build_object('ok', true, 'outcome', 'duplicate_ignored'); end if;

  select * into pay from public.payments
  where provider = p_provider and provider_checkout_id = p_checkout_id for update;
  if not found then
    v_outcome := 'unknown_checkout';
  elsif pay.status <> 'pending' then
    v_outcome := 'already_' || pay.status;
  elsif p_success and p_amount is distinct from pay.amount then
    update public.payments set status = 'failed', failure_reason = format('Amount mismatch: expected %s, got %s', pay.amount, p_amount)
    where id = pay.id;
    v_outcome := 'amount_mismatch';
    perform public.queue_admin_notification('payment_failed', 'Payment amount mismatch', pay.provider_checkout_id, pay.booking_id);
  elsif p_success then
    update public.payments set status = 'paid', provider_transaction_id = p_transaction_id, paid_at = now()
    where id = pay.id;
    v_outcome := 'paid';
  else
    update public.payments set status = 'failed', failure_reason = p_failure_reason where id = pay.id;
    v_outcome := 'failed';
    perform public.queue_admin_notification('payment_failed', 'Payment failed', coalesce(p_failure_reason, ''), pay.booking_id);
  end if;

  if pay.id is not null then perform public.sync_booking_payment_status(pay.booking_id); end if;
  update public.payment_callbacks set outcome = v_outcome
  where provider = p_provider and idempotency_key = p_checkout_id || ':' || coalesce(p_transaction_id, 'none');
  insert into public.audit_logs (action, entity_type, entity_id, new_data)
  values ('payment_callback', 'payments', pay.id::text, jsonb_build_object('outcome', v_outcome, 'provider', p_provider));
  return jsonb_build_object('ok', true, 'outcome', v_outcome);
end $$;

-- Called by the payment Edge Function after a successful STK push request.
create or replace function public.attach_payment_checkout(p_booking uuid, p_provider text, p_checkout_id text, p_phone text)
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare v_id uuid;
begin
  update public.payments set provider = p_provider, provider_checkout_id = p_checkout_id,
    payer_phone = coalesce(public.normalize_ke_phone(p_phone), payer_phone)
  where id = (select id from public.payments where booking_id = p_booking and status = 'pending'
              order by created_at desc limit 1)
  returning id into v_id;
  return jsonb_build_object('ok', v_id is not null, 'payment_id', v_id);
end $$;
