-- ============================================================================
-- Mzedu Swift — 0007 Reports, extended analytics, audit view, notification retry
-- ============================================================================

-- ------------------------------------------------------------- analytics ---
create or replace function public.analytics_summary(p_from timestamptz, p_to timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_out jsonb;
begin
  if not public.is_admin() then raise exception 'Not authorised' using errcode = '42501'; end if;
  with ev as (select * from public.site_analytics where created_at >= p_from and created_at < p_to),
  src as (  -- traffic source per session: first non-null of utm_source / referrer / direct
    select session_id, coalesce(max(utm_source), max(referrer_host), 'direct') as source from ev group by session_id),
  done as (select distinct session_id from ev where event_name = 'booking_completed')
  select jsonb_build_object(
    'page_views', (select count(*) from ev where event_name = 'page_view'),
    'unique_visitors', (select count(distinct visitor_id) from ev),
    'sessions', (select count(distinct session_id) from ev),
    'by_day', (select coalesce(jsonb_agg(jsonb_build_object('day', d, 'views', v, 'visitors', u) order by d), '[]')
       from (select (created_at at time zone 'Africa/Nairobi')::date d, count(*) filter (where event_name = 'page_view') v,
                    count(distinct visitor_id) u from ev group by 1) x),
    'top_pages', (select coalesce(jsonb_agg(jsonb_build_object('path', page_path, 'views', c) order by c desc), '[]')
       from (select page_path, count(*) c from ev where event_name = 'page_view' group by 1 order by 2 desc limit 10) x),
    'referrers', (select coalesce(jsonb_agg(jsonb_build_object('source', source, 'count', c) order by c desc), '[]')
       from (select source, count(*) c from src group by 1 order by 2 desc limit 10) x),
    'devices', (select coalesce(jsonb_object_agg(device_type, c), '{}') from (select device_type, count(distinct visitor_id) c from ev group by 1) x),
    'countries', (select coalesce(jsonb_object_agg(coalesce(country, 'Unknown'), c), '{}') from (select country, count(distinct visitor_id) c from ev group by 1) x),
    'events', (select coalesce(jsonb_object_agg(event_name, c), '{}') from (select event_name, count(*) c from ev group by 1) x),
    'funnel', jsonb_build_object(
       'visitors', (select count(distinct visitor_id) from ev),
       'clicked_book', (select count(distinct visitor_id) from ev where event_name = 'click_book_parcel'),
       'started_booking', (select count(distinct visitor_id) from ev where event_name = 'booking_started'),
       'completed_booking', (select count(distinct visitor_id) from ev where event_name = 'booking_completed')),
    'booking_conversion_rate', (select case when count(distinct session_id) = 0 then null
        else round(100.0 * (select count(*) from done) / count(distinct session_id), 2) end from ev),
    'booking_sources', (select coalesce(jsonb_agg(jsonb_build_object('source', s.source, 'sessions', s.n, 'bookings', coalesce(b.n, 0),
          'rate', round(100.0 * coalesce(b.n, 0) / s.n, 1)) order by coalesce(b.n, 0) desc, s.n desc), '[]')
       from (select source, count(*) n from src group by 1) s
       left join (select src.source, count(*) n from src join done using (session_id) group by 1) b using (source)),
    'popular_destinations', (select coalesce(jsonb_agg(jsonb_build_object('name', d, 'count', c) order by c desc), '[]')
       from (select properties->>'destination' d, count(*) c from ev where properties ? 'destination' and properties->>'destination' <> '' group by 1 order by 2 desc limit 8) x)
  ) into v_out;
  return v_out;
end $$;

-- --------------------------------------------------------------- reports ---
create or replace function public.reports(p_from timestamptz, p_to timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_out jsonb;
begin
  if not (public.is_admin() or public.can_view_finance()) then raise exception 'Not authorised' using errcode = '42501'; end if;
  with b as (
    select bk.*, p.current_status, p.delivered_at, p.id as parcel_id
    from public.bookings bk join public.parcels p on p.booking_id = bk.id
    where bk.created_at >= p_from and bk.created_at < p_to),
  closed as (select * from b where current_status in ('delivered', 'returned_to_sender'))
  select jsonb_build_object(
    'bookings_total', (select count(*) from b),
    'daily', (select coalesce(jsonb_agg(jsonb_build_object('period', d, 'count', c) order by d), '[]')
        from (select (created_at at time zone 'Africa/Nairobi')::date d, count(*) c from b group by 1) x),
    'weekly', (select coalesce(jsonb_agg(jsonb_build_object('period', d, 'count', c) order by d), '[]')
        from (select to_char(date_trunc('week', created_at at time zone 'Africa/Nairobi'), 'YYYY-MM-DD') d, count(*) c from b group by 1) x),
    'monthly', (select coalesce(jsonb_agg(jsonb_build_object('period', d, 'count', c) order by d), '[]')
        from (select to_char(created_at at time zone 'Africa/Nairobi', 'YYYY-MM') d, count(*) c from b group by 1) x),
    'booking_status', (select coalesce(jsonb_object_agg(status, c), '{}') from (select status, count(*) c from b group by 1) x),
    'delivery', jsonb_build_object(
        'delivered', (select count(*) from b where current_status = 'delivered'),
        'in_transit', (select count(*) from b where current_status in ('dispatched', 'in_transit', 'arrived_at_destination', 'out_for_delivery')),
        'delayed', (select count(*) from b where current_status = 'delayed'),
        'returned', (select count(*) from b where current_status = 'returned_to_sender'),
        'cancelled', (select count(*) from b where current_status = 'cancelled'),
        -- success rate = delivered ÷ (delivered + returned to sender); null until a parcel has closed
        'success_rate', (select case when count(*) = 0 then null else round(100.0 * count(*) filter (where current_status = 'delivered') / count(*), 1) end from closed),
        'avg_delivery_hours', (select round((avg(extract(epoch from (delivered_at - created_at)) / 3600))::numeric, 1) from b where delivered_at is not null)),
    'by_route', (select coalesce(jsonb_agg(jsonb_build_object('route', name, 'bookings', n, 'delivered', d, 'delayed', dl, 'avg_hours', h) order by n desc), '[]')
        from (select r.name, count(*) n, count(*) filter (where b.current_status = 'delivered') d, count(*) filter (where b.current_status = 'delayed') dl,
                     round((avg(extract(epoch from (b.delivered_at - b.created_at)) / 3600) filter (where b.delivered_at is not null))::numeric, 1) h
              from b join public.routes r on r.id = b.route_id group by r.name) x),
    'revenue_total', (select coalesce(sum(p.amount), 0) from public.payments p join b on b.id = p.booking_id where p.status = 'paid'),
    'revenue_by_branch', (select coalesce(jsonb_agg(jsonb_build_object('branch', name, 'bookings', n, 'revenue', rv) order by rv desc), '[]')
        from (select br.name, count(distinct b.id) n, coalesce(sum(p.amount) filter (where p.status = 'paid'), 0) rv
              from b join public.branches br on br.id = b.origin_branch_id left join public.payments p on p.booking_id = b.id group by br.name) x),
    'revenue_by_destination', (select coalesce(jsonb_agg(jsonb_build_object('destination', name, 'bookings', n, 'revenue', rv) order by rv desc), '[]')
        from (select d.name, count(distinct b.id) n, coalesce(sum(p.amount) filter (where p.status = 'paid'), 0) rv
              from b join public.destinations d on d.id = b.arrival_destination_id left join public.payments p on p.booking_id = b.id group by d.name) x),
    'payments_by_status', (select coalesce(jsonb_object_agg(status, jsonb_build_object('count', c, 'amount', a)), '{}')
        from (select p.status, count(*) c, sum(p.amount) a from public.payments p join b on b.id = p.booking_id group by 1) x),
    'payments_by_method', (select coalesce(jsonb_object_agg(method, jsonb_build_object('count', c, 'amount', a)), '{}')
        from (select p.method, count(*) c, sum(p.amount) filter (where p.status = 'paid') a from public.payments p join b on b.id = p.booking_id group by 1) x),
    'customers_new', (select count(*) from public.customers where created_at >= p_from and created_at < p_to),
    'customers_returning', (select count(distinct b.customer_id) from b
        where exists (select 1 from public.bookings o where o.customer_id = b.customer_id and o.created_at < p_from)),
    'top_customers', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'phone', phone, 'bookings', n, 'spent', s) order by n desc, s desc), '[]')
        from (select c.full_name as name, c.phone, count(distinct b.id) n,
                     coalesce(sum(p.amount) filter (where p.status = 'paid'), 0) s
              from b join public.customers c on c.id = b.customer_id left join public.payments p on p.booking_id = b.id
              group by c.id order by n desc, s desc limit 10) x)
  ) into v_out;
  return v_out;
end $$;

-- ------------------------------------------------------------ audit view ---
create or replace view public.audit_overview with (security_invoker = on) as
select a.id, a.created_at, a.action, a.entity_type, a.entity_id, a.old_data, a.new_data, a.actor_id,
       coalesce(p.full_name, p.email, case when a.actor_id is null then 'System' end) as actor_name,
       lower(a.action || ' ' || a.entity_type || ' ' || coalesce(a.entity_id, '') || ' ' || coalesce(p.full_name, '') || ' ' || coalesce(a.new_data::text, '')) as search_text
from public.audit_logs a left join public.profiles p on p.id = a.actor_id;
grant select on public.audit_overview to authenticated;
revoke all on public.audit_overview from anon;

-- ---------------------------------------------------- notification retry ---
create or replace function public.retry_notification(p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Not authorised' using errcode = '42501'; end if;
  update public.notifications set status = 'queued', attempts = 0, last_error = null
  where id = p_id and audience = 'customer' and status in ('failed', 'not_configured');
  if not found then raise exception 'Only failed or unsent notifications can be retried'; end if;
  insert into public.audit_logs (actor_id, action, entity_type, entity_id) values (auth.uid(), 'notification_retried', 'notifications', p_id::text);
  return jsonb_build_object('ok', true);
end $$;

revoke execute on function public.reports(timestamptz, timestamptz), public.retry_notification(uuid) from public, anon;
grant execute on function public.reports(timestamptz, timestamptz), public.retry_notification(uuid) to authenticated;

-- Atomically rewrites display order for a CMS list (admin only; table names are whitelisted).
create or replace function public.reorder_items(p_table text, p_ids uuid[]) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Not authorised' using errcode = '42501'; end if;
  if p_table not in ('hero_slides', 'faqs', 'service_pages', 'testimonials') then raise exception 'Cannot reorder %', p_table; end if;
  execute format('update public.%I t set sort_order = x.ord * 10 from unnest($1) with ordinality as x(id, ord) where t.id = x.id', p_table) using p_ids;
  return jsonb_build_object('ok', true);
end $$;
revoke execute on function public.reorder_items(text, uuid[]) from public, anon;
grant execute on function public.reorder_items(text, uuid[]) to authenticated;
