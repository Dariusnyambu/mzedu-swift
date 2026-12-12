-- ============================================================================
-- Mzedu Swift — 0006 Admin dashboard support
-- Staff emails, deactivated-staff lockout, RLS-respecting overview views,
-- audited edit functions, refunds, and super-admin lockout protection.
-- ============================================================================

-- --------------------------------------------------------- staff identity --
alter table public.profiles add column if not exists email text;
update public.profiles p set email = u.email from auth.users u where u.id = p.id and p.email is null;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, email)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', ''), new.email)
  on conflict (id) do update set email = excluded.email;
  return new;
end $$;

-- Deactivated staff lose every permission immediately (not just the menu).
create or replace function public.has_role(_role public.app_role) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles ur join public.profiles p on p.id = ur.user_id
                 where ur.user_id = auth.uid() and ur.role = _role and p.is_active)
$$;
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles ur join public.profiles p on p.id = ur.user_id
                 where ur.user_id = auth.uid() and ur.role in ('super_admin', 'admin') and p.is_active)
$$;
create or replace function public.can_view_finance() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles ur join public.profiles p on p.id = ur.user_id
                 where ur.user_id = auth.uid() and ur.role in ('super_admin', 'admin', 'finance') and p.is_active)
$$;
create or replace function public.can_access_branch(_branch uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from public.user_roles ur join public.profiles p on p.id = ur.user_id
    where ur.user_id = auth.uid() and ur.role in ('branch_manager', 'staff') and ur.branch_id = _branch and p.is_active)
$$;
create or replace function public.my_branch_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select ur.branch_id from public.user_roles ur join public.profiles p on p.id = ur.user_id
  where ur.user_id = auth.uid() and ur.branch_id is not null and p.is_active
$$;

-- Current user's access summary for the dashboard shell.
create or replace function public.my_access() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'user_id', p.id, 'full_name', p.full_name, 'email', p.email, 'is_active', p.is_active,
    'roles', coalesce((select jsonb_agg(jsonb_build_object('role', ur.role, 'branch_id', ur.branch_id, 'branch', b.name))
                       from public.user_roles ur left join public.branches b on b.id = ur.branch_id
                       where ur.user_id = p.id), '[]'::jsonb))
  from public.profiles p where p.id = auth.uid()
$$;

-- Staff can be deactivated only by admins, and never their own account.
create or replace function public.guard_profile_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Only signed-in end users are restricted. The database owner / service role
  -- (SQL editor, Edge Functions) has no auth.uid() and may repair any account.
  if auth.uid() is null then return new; end if;
  if new.is_active is distinct from old.is_active then
    if not public.is_admin() then raise exception 'Only administrators can change account status' using errcode = '42501'; end if;
    if new.id = auth.uid() then raise exception 'You cannot deactivate your own account' using errcode = '42501'; end if;
    if exists (select 1 from public.user_roles where user_id = new.id and role = 'super_admin') and not public.has_role('super_admin') then
      raise exception 'Only a Super Admin can deactivate a Super Admin' using errcode = '42501';
    end if;
  end if;
  if new.email is distinct from old.email then new.email := old.email; end if;
  return new;
end $$;
create trigger trg_profile_guard before update on public.profiles
  for each row execute function public.guard_profile_update();
create trigger audit_profiles after update on public.profiles
  for each row when (old.is_active is distinct from new.is_active) execute function public.audit_row_change();

-- The last active Super Admin can't be removed (prevents total lockout).
create or replace function public.protect_last_super_admin() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.role = 'super_admin' and (tg_op = 'DELETE' or new.role <> 'super_admin') and not exists (
    select 1 from public.user_roles ur join public.profiles p on p.id = ur.user_id
    where ur.role = 'super_admin' and ur.id <> old.id and p.is_active) then
    raise exception 'At least one active Super Admin must remain' using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end $$;
create trigger trg_last_super_admin before update or delete on public.user_roles
  for each row execute function public.protect_last_super_admin();

create or replace function public.list_staff() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.is_admin() or public.has_role('branch_manager')) then raise exception 'Not authorised' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', p.id, 'full_name', p.full_name, 'email', p.email, 'phone', p.phone, 'is_active', p.is_active, 'created_at', p.created_at,
      'roles', (select coalesce(jsonb_agg(jsonb_build_object('id', ur.id, 'role', ur.role, 'branch_id', ur.branch_id, 'branch', b.name)), '[]')
                from public.user_roles ur left join public.branches b on b.id = ur.branch_id where ur.user_id = p.id))
      order by p.full_name)
    from public.profiles p
    where exists (select 1 from public.user_roles ur where ur.user_id = p.id)
      and (public.is_admin() or exists (select 1 from public.user_roles ur where ur.user_id = p.id
                                        and ur.branch_id in (select public.my_branch_ids())))), '[]'::jsonb);
end $$;

-- ------------------------------------------------------- overview views ---
-- security_invoker = on: the caller's RLS applies, so branch staff only ever
-- see their own branches' rows through these views.
create or replace view public.booking_overview with (security_invoker = on) as
select
  b.id, b.booking_reference, b.receipt_number, b.created_at, b.status, b.payment_status, b.payment_method,
  b.delivery_charge, b.requires_custom_quote, b.customer_id, b.source, b.status_reason,
  b.sender_name, b.sender_phone, b.sender_email, b.pickup_location,
  b.receiver_name, b.receiver_phone, b.receiver_email, b.delivery_address, b.delivery_type,
  b.origin_branch_id, ob.name as origin_branch, b.destination_branch_id, db.name as destination_branch,
  b.origin_destination_id, od.name as origin, b.arrival_destination_id, dd.name as destination,
  b.route_id, r.name as route_name,
  p.id as parcel_id, p.tracking_number, p.current_status as parcel_status, p.description, p.weight_kg,
  p.declared_value, p.number_of_packages, p.special_instructions, p.estimated_delivery_at, p.delivery_attempts,
  p.delivered_at, p.current_branch_id, p.updated_at as parcel_updated_at,
  lower(b.booking_reference || ' ' || p.tracking_number || ' ' || b.sender_name || ' ' || b.receiver_name || ' '
        || b.sender_phone || ' ' || b.receiver_phone) as search_text
from public.bookings b
join public.parcels p on p.booking_id = b.id
join public.branches ob on ob.id = b.origin_branch_id
join public.branches db on db.id = b.destination_branch_id
join public.destinations od on od.id = b.origin_destination_id
join public.destinations dd on dd.id = b.arrival_destination_id
left join public.routes r on r.id = b.route_id;

create or replace view public.customer_overview with (security_invoker = on) as
select c.id, c.full_name, c.phone, c.email, c.is_flagged, c.flag_reason, c.merged_into, c.notes, c.created_at,
  count(b.id) as booking_count,
  coalesce(sum(b.delivery_charge) filter (where b.payment_status = 'paid'), 0) as total_paid,
  max(b.created_at) as last_booking_at,
  lower(c.full_name || ' ' || c.phone || ' ' || coalesce(c.email, '')) as search_text
from public.customers c
left join public.bookings b on b.customer_id = c.id
group by c.id;

create or replace view public.payment_overview with (security_invoker = on) as
select pay.id, pay.booking_id, b.booking_reference, b.sender_name, pay.method, pay.provider, pay.amount, pay.currency,
  pay.status, pay.payer_phone, pay.provider_checkout_id, pay.provider_transaction_id, pay.failure_reason,
  pay.paid_at, pay.created_at, b.origin_branch_id, ob.name as origin_branch, pr.full_name as recorded_by_name,
  lower(b.booking_reference || ' ' || coalesce(pay.provider_transaction_id, '') || ' ' || b.sender_name) as search_text
from public.payments pay
join public.bookings b on b.id = pay.booking_id
join public.branches ob on ob.id = b.origin_branch_id
left join public.profiles pr on pr.id = pay.recorded_by;

grant select on public.booking_overview, public.customer_overview, public.payment_overview to authenticated;
revoke all on public.booking_overview, public.customer_overview, public.payment_overview from anon;

-- ---------------------------------------------------- audited edits -------
create or replace function public.admin_update_booking(p_booking uuid, p_patch jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare b public.bookings%rowtype; v_new public.bookings%rowtype;
  allowed constant text[] := array['sender_name','sender_phone','sender_email','pickup_location','receiver_name',
    'receiver_phone','receiver_email','delivery_address','origin_branch_id','destination_branch_id'];
  k text;
begin
  select * into b from public.bookings where id = p_booking for update;
  if not found then raise exception 'Booking not found'; end if;
  if not (public.is_admin() or (public.has_role('branch_manager') and public.can_access_branch(b.origin_branch_id))) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  for k in select jsonb_object_keys(p_patch) loop
    if not (k = any(allowed)) then raise exception 'Field % cannot be edited', k; end if;
  end loop;
  if b.status in ('completed', 'cancelled', 'rejected') then raise exception 'Closed bookings cannot be edited'; end if;
  if (p_patch ? 'origin_branch_id' or p_patch ? 'destination_branch_id') and b.status <> 'pending_review' then
    raise exception 'Branches can only be changed while the booking is pending review';
  end if;
  if p_patch ? 'sender_phone' and public.normalize_ke_phone(p_patch->>'sender_phone') is null then raise exception 'Invalid sender phone'; end if;
  if p_patch ? 'receiver_phone' and public.normalize_ke_phone(p_patch->>'receiver_phone') is null then raise exception 'Invalid receiver phone'; end if;
  if p_patch ? 'origin_branch_id' and not public.can_access_branch((p_patch->>'origin_branch_id')::uuid) and not public.is_admin() then
    raise exception 'Not authorised for that branch' using errcode = '42501';
  end if;

  update public.bookings set
    sender_name = coalesce(nullif(trim(p_patch->>'sender_name'), ''), sender_name),
    sender_phone = coalesce(public.normalize_ke_phone(p_patch->>'sender_phone'), sender_phone),
    sender_email = case when p_patch ? 'sender_email' then nullif(lower(trim(p_patch->>'sender_email')), '') else sender_email end,
    pickup_location = coalesce(nullif(trim(p_patch->>'pickup_location'), ''), pickup_location),
    receiver_name = coalesce(nullif(trim(p_patch->>'receiver_name'), ''), receiver_name),
    receiver_phone = coalesce(public.normalize_ke_phone(p_patch->>'receiver_phone'), receiver_phone),
    receiver_email = case when p_patch ? 'receiver_email' then nullif(lower(trim(p_patch->>'receiver_email')), '') else receiver_email end,
    delivery_address = case when p_patch ? 'delivery_address' then nullif(trim(p_patch->>'delivery_address'), '') else delivery_address end,
    origin_branch_id = coalesce((p_patch->>'origin_branch_id')::uuid, origin_branch_id),
    destination_branch_id = coalesce((p_patch->>'destination_branch_id')::uuid, destination_branch_id)
  where id = p_booking returning * into v_new;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, old_data, new_data)
  values (auth.uid(), 'booking_edited', 'bookings', p_booking::text,
    (select jsonb_object_agg(key, value) from jsonb_each(to_jsonb(b)) where key = any(allowed)),
    (select jsonb_object_agg(key, value) from jsonb_each(to_jsonb(v_new)) where key = any(allowed)));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.admin_update_parcel(
  p_parcel uuid, p_route uuid default null, p_estimated_delivery_at timestamptz default null,
  p_clear_estimate boolean default false, p_special_instructions text default null
) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare pc public.parcels%rowtype; b public.bookings%rowtype;
begin
  select * into pc from public.parcels where id = p_parcel for update;
  if not found then raise exception 'Parcel not found'; end if;
  select * into b from public.bookings where id = pc.booking_id;
  if not (public.is_admin() or public.can_access_branch(b.origin_branch_id) or public.can_access_branch(b.destination_branch_id)) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  update public.parcels set
    route_id = coalesce(p_route, route_id),
    estimated_delivery_at = case when p_clear_estimate then null else coalesce(p_estimated_delivery_at, estimated_delivery_at) end,
    special_instructions = coalesce(nullif(trim(p_special_instructions), ''), special_instructions)
  where id = p_parcel;
  if p_route is not null then update public.bookings set route_id = p_route where id = b.id; end if;
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, old_data, new_data)
  values (auth.uid(), 'parcel_edited', 'parcels', p_parcel::text,
    jsonb_build_object('route_id', pc.route_id, 'estimated_delivery_at', pc.estimated_delivery_at),
    jsonb_build_object('route_id', coalesce(p_route, pc.route_id), 'estimated_delivery_at',
      case when p_clear_estimate then null else coalesce(p_estimated_delivery_at, pc.estimated_delivery_at) end));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.admin_update_customer(p_customer uuid, p_flagged boolean, p_reason text, p_notes text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Not authorised' using errcode = '42501'; end if;
  if p_flagged and coalesce(trim(p_reason), '') = '' then raise exception 'Give a reason for flagging'; end if;
  update public.customers set is_flagged = p_flagged, flag_reason = case when p_flagged then trim(p_reason) end,
    notes = nullif(trim(p_notes), '') where id = p_customer;
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, new_data)
  values (auth.uid(), 'customer_updated', 'customers', p_customer::text, jsonb_build_object('flagged', p_flagged, 'reason', p_reason));
  return jsonb_build_object('ok', true);
end $$;

-- Refund a paid payment (finance / admin). Never deletes the original record.
create or replace function public.record_refund(p_payment uuid, p_reason text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare pay public.payments%rowtype;
begin
  if not public.can_view_finance() then raise exception 'Not authorised' using errcode = '42501'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'A refund reason is required'; end if;
  select * into pay from public.payments where id = p_payment for update;
  if not found or pay.status <> 'paid' then raise exception 'Only paid payments can be refunded'; end if;
  update public.payments set status = 'refunded', failure_reason = trim(p_reason) where id = p_payment;
  perform public.sync_booking_payment_status(pay.booking_id);
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, old_data, new_data)
  values (auth.uid(), 'payment_refunded', 'payments', p_payment::text,
    jsonb_build_object('status', 'paid'), jsonb_build_object('status', 'refunded', 'reason', p_reason, 'amount', pay.amount));
  return jsonb_build_object('ok', true);
end $$;

-- Per-branch / per-route performance for the management screens.
create or replace function public.entity_performance(p_kind text, p_from timestamptz, p_to timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff_member() then raise exception 'Not authorised' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_object_agg(k, jsonb_build_object('bookings', n, 'delivered', d, 'in_transit', t, 'delayed', dl, 'revenue', rv))
    from (
      select case when p_kind = 'route' then b.route_id::text else b.origin_branch_id::text end as k,
        count(*) n,
        count(*) filter (where p.current_status = 'delivered') d,
        count(*) filter (where p.current_status in ('dispatched','in_transit','arrived_at_destination','out_for_delivery')) t,
        count(*) filter (where p.current_status = 'delayed') dl,
        case when public.can_view_finance() then coalesce(sum(b.delivery_charge) filter (where b.payment_status = 'paid'), 0) end rv
      from public.bookings b join public.parcels p on p.booking_id = b.id
      where b.created_at >= p_from and b.created_at < p_to
        and (public.can_view_finance() or public.can_see_booking(b.origin_branch_id, b.destination_branch_id))
        and (p_kind <> 'route' or b.route_id is not null)
      group by 1
    ) x where k is not null), '{}'::jsonb);
end $$;

revoke execute on function public.my_access(), public.list_staff(), public.admin_update_booking(uuid, jsonb),
  public.admin_update_parcel(uuid, uuid, timestamptz, boolean, text), public.admin_update_customer(uuid, boolean, text, text),
  public.record_refund(uuid, text), public.entity_performance(text, timestamptz, timestamptz),
  public.guard_profile_update(), public.protect_last_super_admin() from public, anon;
grant execute on function public.my_access(), public.list_staff(), public.admin_update_booking(uuid, jsonb),
  public.admin_update_parcel(uuid, uuid, timestamptz, boolean, text), public.admin_update_customer(uuid, boolean, text, text),
  public.record_refund(uuid, text), public.entity_performance(text, timestamptz, timestamptz) to authenticated;

-- Saves a route with its ordered stops and serving branches in one transaction.
create or replace function public.save_route(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare v_id uuid := nullif(p->>'id', '')::uuid; v_stop text; v_i int := 0; v_branch text;
begin
  if not public.is_admin() then raise exception 'Not authorised' using errcode = '42501'; end if;
  if coalesce(trim(p->>'name'), '') = '' or coalesce(trim(p->>'code'), '') = '' then raise exception 'Name and code are required'; end if;
  if (p->>'origin_destination_id') = (p->>'arrival_destination_id') then raise exception 'Start and end must be different'; end if;
  if v_id is null then
    insert into public.routes (name, code, origin_destination_id, arrival_destination_id, origin_branch_id, arrival_branch_id,
      estimated_delivery_text, estimated_delivery_hours, schedule_text, status, description, sort_order)
    values (trim(p->>'name'), upper(trim(p->>'code')), (p->>'origin_destination_id')::uuid, (p->>'arrival_destination_id')::uuid,
      nullif(p->>'origin_branch_id', '')::uuid, nullif(p->>'arrival_branch_id', '')::uuid, nullif(trim(p->>'estimated_delivery_text'), ''),
      nullif(p->>'estimated_delivery_hours', '')::int, nullif(trim(p->>'schedule_text'), ''), coalesce(nullif(p->>'status', ''), 'active')::public.route_status,
      nullif(trim(p->>'description'), ''), coalesce(nullif(p->>'sort_order', '')::int, 0))
    returning id into v_id;
  else
    update public.routes set name = trim(p->>'name'), code = upper(trim(p->>'code')),
      origin_destination_id = (p->>'origin_destination_id')::uuid, arrival_destination_id = (p->>'arrival_destination_id')::uuid,
      origin_branch_id = nullif(p->>'origin_branch_id', '')::uuid, arrival_branch_id = nullif(p->>'arrival_branch_id', '')::uuid,
      estimated_delivery_text = nullif(trim(p->>'estimated_delivery_text'), ''), estimated_delivery_hours = nullif(p->>'estimated_delivery_hours', '')::int,
      schedule_text = nullif(trim(p->>'schedule_text'), ''), status = coalesce(nullif(p->>'status', ''), 'active')::public.route_status,
      description = nullif(trim(p->>'description'), ''), sort_order = coalesce(nullif(p->>'sort_order', '')::int, 0)
    where id = v_id;
    if not found then raise exception 'Route not found'; end if;
  end if;
  delete from public.route_stops where route_id = v_id;
  for v_stop in select jsonb_array_elements_text(coalesce(p->'stops', '[]')) loop
    v_i := v_i + 1;
    if v_stop in (p->>'origin_destination_id', p->>'arrival_destination_id') then raise exception 'A stop can''t be the start or end of the route'; end if;
    insert into public.route_stops (route_id, destination_id, stop_order) values (v_id, v_stop::uuid, v_i);
  end loop;
  delete from public.route_branches where route_id = v_id;
  for v_branch in select jsonb_array_elements_text(coalesce(p->'branches', '[]')) loop
    insert into public.route_branches (route_id, branch_id) values (v_id, v_branch::uuid) on conflict do nothing;
  end loop;
  return jsonb_build_object('ok', true, 'id', v_id);
exception when unique_violation then
  raise exception 'A route with this code, or between these two places, already exists';
end $$;
revoke execute on function public.save_route(jsonb) from public, anon;
grant execute on function public.save_route(jsonb) to authenticated;
