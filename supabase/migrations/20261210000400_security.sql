-- ============================================================================
-- Mzedu Swift — 0004 Security: RLS, function privileges, integrity guards,
-- storage. Permissions are enforced here, not by hiding UI.
-- ============================================================================

-- --------------------------------------------- parcel status write guard ---
-- current_status may only change through update_parcel_status(), which sets
-- a transaction-local flag. Direct UPDATEs from any client are rejected.
create or replace function public.guard_parcel_status() returns trigger
language plpgsql as $$
begin
  if new.current_status is distinct from old.current_status
     and coalesce(current_setting('mzedu.status_write', true), '') <> 'on' then
    raise exception 'Parcel status must be changed with update_parcel_status()' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger trg_parcel_status_guard before update on public.parcels
  for each row execute function public.guard_parcel_status();

-- -------------------------------------------------- function privileges ---
-- Lock everything down, then grant explicitly.
revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function
  public.normalize_ke_phone(text),
  public.calculate_quote(uuid, uuid, numeric, numeric, text[]),
  public.create_quotation(uuid, uuid, numeric, numeric, text, jsonb),
  public.create_booking(jsonb),
  public.track_parcel(text),
  public.get_receipt_by_token(text, text),
  public.lookup_receipt(text, text),
  public.log_site_event(jsonb)
to anon, authenticated;

grant execute on function
  public.has_role(public.app_role), public.is_admin(), public.is_staff_member(),
  public.can_view_finance(), public.can_access_branch(uuid), public.my_branch_ids(),
  public.update_parcel_status(uuid, public.parcel_status, text, text, uuid, timestamptz, boolean),
  public.review_booking(uuid, text, text),
  public.set_custom_charge(uuid, numeric, text),
  public.record_manual_payment(uuid, public.payment_method, numeric, text),
  public.admin_get_receipt(uuid, boolean),
  public.dashboard_stats(timestamptz, timestamptz),
  public.analytics_summary(timestamptz, timestamptz)
to authenticated;

-- Service role only (Edge Functions): payment provider plumbing.
grant execute on all functions in schema public to service_role;

-- Trigger functions still run (triggers don't need EXECUTE for the caller),
-- but helpers used inside RLS policies must be callable by anon too:
grant execute on function public.is_admin(), public.can_access_branch(uuid), public.my_branch_ids(),
  public.can_view_finance(), public.has_role(public.app_role), public.is_staff_member() to anon;

-- ------------------------------------------------------------ enable RLS ---
do $$
declare t text;
begin
  foreach t in array array[
    'profiles','roles','user_roles','destinations','branches','routes','route_stops','route_branches',
    'pricing_rules','special_charges','site_settings','audit_logs','staff_activity_logs',
    'customers','quotations','bookings','parcels','tracking_events','payments','payment_callbacks',
    'notifications','receipt_lookup_attempts','hero_slides','service_pages','faqs','testimonials',
    'contact_messages','contact_message_notes','site_analytics']
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Tables nobody touches directly (only SECURITY DEFINER functions).
revoke all on public.payment_callbacks, public.receipt_lookup_attempts from anon, authenticated;

-- --------------------------------------------------------------- profiles --
create policy profiles_self_read on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_staff_member());
create policy profiles_self_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
create policy profiles_admin_update on public.profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ------------------------------------------------------------------- RBAC --
create policy roles_read on public.roles for select to authenticated using (true);

create policy user_roles_read on public.user_roles for select to authenticated
  using (user_id = auth.uid() or public.is_admin()
         or (public.has_role('branch_manager') and branch_id in (select public.my_branch_ids())));
-- Super admins manage every assignment; admins manage operational roles;
-- branch managers may add/remove staff in their own branch.
create policy user_roles_super on public.user_roles for all to authenticated
  using (public.has_role('super_admin')) with check (public.has_role('super_admin'));
create policy user_roles_admin on public.user_roles for all to authenticated
  using (public.has_role('admin') and role in ('branch_manager', 'staff', 'finance'))
  with check (public.has_role('admin') and role in ('branch_manager', 'staff', 'finance'));
create policy user_roles_branch_mgr on public.user_roles for all to authenticated
  using (public.has_role('branch_manager') and role = 'staff' and branch_id in (select public.my_branch_ids()))
  with check (public.has_role('branch_manager') and role = 'staff' and branch_id in (select public.my_branch_ids()));

-- -------------------------------------- public catalogue (read) + admin ---
create policy destinations_public on public.destinations for select using (is_active or public.is_staff_member());
create policy destinations_admin on public.destinations for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy branches_public on public.branches for select using (is_active or public.is_staff_member());
create policy branches_admin on public.branches for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy branches_manager_update on public.branches for update to authenticated
  using (public.has_role('branch_manager') and id in (select public.my_branch_ids()))
  with check (public.has_role('branch_manager') and id in (select public.my_branch_ids()));

create policy routes_public on public.routes for select using (status <> 'inactive' or public.is_staff_member());
create policy routes_admin on public.routes for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy route_stops_public on public.route_stops for select using (true);
create policy route_stops_admin on public.route_stops for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy route_branches_public on public.route_branches for select using (true);
create policy route_branches_admin on public.route_branches for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy pricing_public on public.pricing_rules for select
  using ((is_active and effective_from <= now() and (effective_to is null or effective_to > now())) or public.is_staff_member());
create policy pricing_admin on public.pricing_rules for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy charges_public on public.special_charges for select using (is_active or public.is_staff_member());
create policy charges_admin on public.special_charges for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy settings_public on public.site_settings for select using (is_public or public.is_admin());
create policy settings_admin_public_keys on public.site_settings for all to authenticated
  using (public.is_admin() and is_public) with check (public.is_admin() and is_public);
create policy settings_super on public.site_settings for all to authenticated
  using (public.has_role('super_admin')) with check (public.has_role('super_admin'));

create policy hero_public on public.hero_slides for select using (is_active or public.is_admin());
create policy hero_admin on public.hero_slides for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy services_public on public.service_pages for select using (is_active or public.is_admin());
create policy services_admin on public.service_pages for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy faqs_public on public.faqs for select using (is_active or public.is_admin());
create policy faqs_admin on public.faqs for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy testimonials_public on public.testimonials for select using (is_approved or public.is_admin());
create policy testimonials_admin on public.testimonials for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ------------------------------------------------------ operational data ---
create or replace function public.can_see_booking(b_origin uuid, b_dest uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.can_view_finance() or public.can_access_branch(b_origin) or public.can_access_branch(b_dest)
$$;
grant execute on function public.can_see_booking(uuid, uuid) to authenticated;

create policy bookings_staff_read on public.bookings for select to authenticated
  using (public.can_see_booking(origin_branch_id, destination_branch_id));
create policy bookings_admin_update on public.bookings for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy parcels_staff_read on public.parcels for select to authenticated
  using (exists (select 1 from public.bookings b where b.id = booking_id
                 and public.can_see_booking(b.origin_branch_id, b.destination_branch_id)));
create policy parcels_admin_update on public.parcels for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy tracking_staff_read on public.tracking_events for select to authenticated
  using (exists (select 1 from public.parcels p join public.bookings b on b.id = p.booking_id
                 where p.id = parcel_id and public.can_see_booking(b.origin_branch_id, b.destination_branch_id)));

create policy customers_staff_read on public.customers for select to authenticated
  using (public.can_view_finance() or exists (
    select 1 from public.bookings b where b.customer_id = customers.id
      and (public.can_access_branch(b.origin_branch_id) or public.can_access_branch(b.destination_branch_id))));
create policy customers_admin_update on public.customers for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy quotations_staff_read on public.quotations for select to authenticated using (public.is_staff_member());

create policy payments_read on public.payments for select to authenticated
  using (exists (select 1 from public.bookings b where b.id = booking_id
                 and public.can_see_booking(b.origin_branch_id, b.destination_branch_id)));

create policy notifications_read on public.notifications for select to authenticated
  using ((audience = 'admin' and public.is_staff_member()) or public.is_admin());
create policy notifications_mark_read on public.notifications for update to authenticated
  using (audience = 'admin' and public.is_staff_member())
  with check (audience = 'admin' and public.is_staff_member());

create policy contact_public_insert on public.contact_messages for insert to anon, authenticated
  with check (status = 'new' and assigned_to is null and read_at is null);
create policy contact_admin on public.contact_messages for select to authenticated using (public.is_admin());
create policy contact_admin_update on public.contact_messages for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy contact_notes_admin on public.contact_message_notes for all to authenticated
  using (public.is_admin()) with check (public.is_admin() and author_id = auth.uid());

create policy analytics_admin_read on public.site_analytics for select to authenticated using (public.is_admin());
create policy audit_admin_read on public.audit_logs for select to authenticated using (public.is_admin());
create policy activity_admin_read on public.staff_activity_logs for select to authenticated
  using (public.is_admin() or user_id = auth.uid());

-- ---------------------------------------------------------------- storage --
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('site-media', 'site-media', true, 5242880,
        array['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/svg+xml'])
on conflict (id) do nothing;

create policy "site-media public read" on storage.objects for select
  using (bucket_id = 'site-media');
create policy "site-media admin write" on storage.objects for insert to authenticated
  with check (bucket_id = 'site-media' and public.is_admin());
create policy "site-media admin update" on storage.objects for update to authenticated
  using (bucket_id = 'site-media' and public.is_admin());
create policy "site-media admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'site-media' and public.is_admin());
