-- ============================================================================
-- Mzedu Swift backend test suite (run against a fresh DB after migrations).
-- Every check runs as the real API role (anon / authenticated / service_role)
-- with RLS active. Results are collected in test_results.
-- ============================================================================
\set ON_ERROR_STOP 1
reset role;
create table if not exists test_results (n serial, name text, passed boolean, detail text);
grant all on test_results, test_results_n_seq to anon, authenticated, service_role;

create schema if not exists tests;
grant usage on schema tests to anon, authenticated, service_role;
create or replace function tests.ok(_name text, _cond boolean, _detail text default null) returns void
language sql as $$ insert into test_results (name, passed, detail) values (_name, coalesce(_cond, false), _detail) $$;
grant execute on function tests.ok(text, boolean, text) to anon, authenticated, service_role;

-- ---------------------------------------------------------- fixtures -----
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'super@test', '{"full_name":"Sam Super"}'),
  ('00000000-0000-0000-0000-00000000000b', 'msa.staff@test', '{"full_name":"Mary Mombasa"}'),
  ('00000000-0000-0000-0000-00000000000c', 'tvt.staff@test', '{"full_name":"Tom Taveta"}'),
  ('00000000-0000-0000-0000-00000000000d', 'finance@test', '{"full_name":"Fiona Finance"}');
insert into public.user_roles (user_id, role, branch_id) values
  ('00000000-0000-0000-0000-00000000000a', 'super_admin', null),
  ('00000000-0000-0000-0000-00000000000b', 'staff', (select id from branches where code = 'MSA')),
  ('00000000-0000-0000-0000-00000000000c', 'staff', (select id from branches where code = 'TVT')),
  ('00000000-0000-0000-0000-00000000000d', 'finance', null);

select id as nbo from destinations where slug = 'nairobi' \gset
select id as msa from destinations where slug = 'mombasa' \gset
select id as diani from destinations where slug = 'diani' \gset
select id as wdy from destinations where slug = 'wundanyi' \gset
select id as b_nbo from branches where code = 'NBO' \gset
select id as b_msa from branches where code = 'MSA' \gset

-- =================================================== 1–3 PRICING (anon) ===
set role anon;
select set_config('request.jwt.claim.sub', '', false);

select tests.ok('T1 3kg / KSh3,000 → 250', (calculate_quote(:'nbo', :'msa', 3, 3000)->>'total')::numeric = 250);
select tests.ok('T1 4kg / KSh4,500 → 250', (calculate_quote(:'nbo', :'msa', 4, 4500)->>'total')::numeric = 250);
select tests.ok('T2 6kg / KSh7,000 → 300', (calculate_quote(:'nbo', :'msa', 6, 7000)->>'total')::numeric = 300);
select tests.ok('T2 9kg / KSh9,000 → 300', (calculate_quote(:'nbo', :'msa', 9, 9000)->>'total')::numeric = 300);
select tests.ok('T2 4kg / KSh7,000 (fails tier-1 value) → 300', (calculate_quote(:'nbo', :'msa', 4, 7000)->>'total')::numeric = 300);
select tests.ok('Boundary 5kg exactly → tier 2 (strict <)', (calculate_quote(:'nbo', :'msa', 5, 1000)->>'total')::numeric = 300);
select tests.ok('Boundary KSh5,000 exactly → tier 2', (calculate_quote(:'nbo', :'msa', 1, 5000)->>'total')::numeric = 300);
select tests.ok('Over limits 12kg → custom quotation',
  (calculate_quote(:'nbo', :'msa', 12, 3000)->>'quotable')::boolean = false
  and calculate_quote(:'nbo', :'msa', 12, 3000)->>'message' = 'Your parcel requires a custom delivery quotation. Please contact Mzedu Swift.');
select tests.ok('Over limits KSh12,000 → custom quotation', calculate_quote(:'nbo', :'msa', 3, 12000)->'total' = 'null'::jsonb);
select tests.ok('Boundary 10kg exactly → custom', (calculate_quote(:'nbo', :'msa', 10, 100)->>'quotable')::boolean = false);
select tests.ok('Nairobi → Diani priced via South Coast route', (calculate_quote(:'nbo', :'diani', 2, 1000)->>'total')::numeric = 250);
select tests.ok('Unserviced pair (Mombasa→Wundanyi) → custom, reason route_not_serviced',
  calculate_quote(:'msa', :'wdy', 2, 1000)->>'reason' = 'route_not_serviced');
select tests.ok('Zero weight rejected', calculate_quote(:'nbo', :'msa', 0, 1000)->>'error' = 'invalid_weight');
select tests.ok('Quotation saved with QT reference', create_quotation(:'nbo', :'msa', 3, 3000, 'Shoes')->>'reference' ~ '^QT-\d{4}-\d{6}$');

-- ============================================ 4. SUCCESSFUL BOOKING (anon) ===
select create_booking(jsonb_build_object(
  'idempotency_key', '11111111-1111-1111-1111-111111111111',
  'sender', jsonb_build_object('name', 'Jane Wanjiru', 'phone', '0712 345 678', 'email', 'jane@example.com',
                               'pickup_location', 'Moi Avenue, Nairobi', 'origin_branch_id', :'b_nbo'),
  'receiver', jsonb_build_object('name', 'Ali Hassan', 'phone', '+254 798 765 432', 'destination_branch_id', :'b_msa'),
  'parcel', jsonb_build_object('description', 'Box of books', 'weight_kg', 3, 'declared_value', 3000, 'number_of_packages', 1),
  'payment_method', 'mpesa',
  'delivery_charge', 1)) as r1 \gset
select tests.ok('Booking succeeds', (:'r1'::jsonb->>'ok')::boolean, :'r1');
select tests.ok('Tracking number format MZS-YYYY-XXXXXX', :'r1'::jsonb->>'tracking_number' ~ '^MZS-\d{4}-\d{6}$');
select tests.ok('Client-supplied price ignored; server charge = 250', (:'r1'::jsonb->>'delivery_charge')::numeric = 250);
select :'r1'::jsonb->>'tracking_number' as trk, :'r1'::jsonb->>'booking_reference' as ref, :'r1'::jsonb->>'receipt_token' as tok \gset
select set_config('t.ref', :'ref', false) \g /dev/null

-- Duplicate submission (same idempotency key) → same booking, no new row.
select create_booking(jsonb_build_object(
  'idempotency_key', '11111111-1111-1111-1111-111111111111',
  'sender', jsonb_build_object('name', 'Jane Wanjiru', 'phone', '0712345678', 'pickup_location', 'x', 'origin_branch_id', :'b_nbo'),
  'receiver', jsonb_build_object('name', 'Ali Hassan', 'phone', '0798765432', 'destination_branch_id', :'b_msa'),
  'parcel', jsonb_build_object('description', 'Box of books', 'weight_kg', 3, 'declared_value', 3000),
  'payment_method', 'mpesa')) as r2 \gset
select tests.ok('Duplicate submission returns original', (:'r2'::jsonb->>'duplicate')::boolean and :'r2'::jsonb->>'tracking_number' = :'trk');

-- Custom-quote booking to Diani via Mombasa branch (destination ≠ branch town)
select create_booking(jsonb_build_object(
  'idempotency_key', '22222222-2222-2222-2222-222222222222',
  'sender', jsonb_build_object('name', 'Peter Otieno', 'phone', '0722000111', 'pickup_location', 'Westlands', 'origin_branch_id', :'b_nbo'),
  'receiver', jsonb_build_object('name', 'Lucy Mwangi', 'phone', '0733000222', 'destination_id', :'diani', 'destination_branch_id', :'b_msa'),
  'parcel', jsonb_build_object('description', 'Fridge', 'weight_kg', 40, 'declared_value', 45000),
  'payment_method', 'cash')) as r3 \gset
select tests.ok('Oversize booking accepted as custom-quote (no invented price)',
  (:'r3'::jsonb->>'requires_custom_quote')::boolean and :'r3'::jsonb->'delivery_charge' = 'null'::jsonb, :'r3');

-- ============================================== 5. FAILED BOOKING (anon) ===
select create_booking(jsonb_build_object(
  'idempotency_key', '33333333-3333-3333-3333-333333333333',
  'sender', jsonb_build_object('name', 'J', 'phone', '12345', 'pickup_location', 'Nairobi', 'origin_branch_id', :'b_nbo'),
  'receiver', jsonb_build_object('name', 'Ali', 'phone', '0798765432', 'destination_branch_id', :'b_nbo'),
  'parcel', jsonb_build_object('description', 'Box', 'weight_kg', -1, 'declared_value', 3000),
  'payment_method', 'bitcoin')) as r4 \gset
select tests.ok('Invalid booking rejected with field errors',
  not (:'r4'::jsonb->>'ok')::boolean and :'r4'::jsonb->'fields' ?& array['sender.phone','sender.name','parcel.weight_kg','payment_method','receiver.destination_branch_id'], :'r4');
select tests.ok('Malformed branch id handled gracefully',
  create_booking('{"idempotency_key":"44444444-4444-4444-4444-444444444444","sender":{"origin_branch_id":"not-a-uuid"}}')->>'ok' = 'false');
select tests.ok('Card refused while no provider configured',
  create_booking(jsonb_build_object('idempotency_key', gen_random_uuid(), 'payment_method', 'card'))->'fields' ? 'payment_method');

-- ======================================== 6–7. PUBLIC TRACKING (anon) ===
select tests.ok('Invalid tracking number → exact not-found message',
  track_parcel('MZS-2026-000000')->>'message' = 'We couldn''t find a parcel with this tracking number. Please check the number and try again.');
select track_parcel(lower(:'trk')) as t1 \gset
select tests.ok('Valid tracking (case-insensitive) found', (:'t1'::jsonb->>'found')::boolean and :'t1'::jsonb->>'status' = 'booking_received');
select tests.ok('Tracking exposes no names/phones/emails',
  :'t1'::text !~* '(Jane|Wanjiru|Ali Hassan|712345678|798765432|jane@)');
select tests.ok('Receipt by one-time token', (get_receipt_by_token(:'ref', :'tok')->>'ok')::boolean);
select tests.ok('Receipt wrong token refused', not (get_receipt_by_token(:'ref', 'deadbeef')->>'ok')::boolean);
select tests.ok('Receipt lookup by ref + receiver phone', (lookup_receipt(:'ref', '0798765432')->>'ok')::boolean);
select tests.ok('Receipt shows PAYMENT PENDING state', lookup_receipt(:'ref', '0712345678')#>>'{receipt,payment_status}' = 'pending');
select lookup_receipt(:'ref', '0700000001'), lookup_receipt(:'ref', '0700000002'), lookup_receipt(:'ref', '0700000003'),
       lookup_receipt(:'ref', '0700000004'), lookup_receipt(:'ref', '0700000005') \g /dev/null
select tests.ok('Receipt lookup rate-limited after 5 failures', lookup_receipt(:'ref', '0712345678')->>'error' = 'rate_limited');

-- ======================================= 8. UNAUTHORISED ACCESS (anon) ===
select tests.ok('Anon sees zero bookings', (select count(*) from bookings) = 0);
select tests.ok('Anon sees zero customers/payments', (select count(*) from customers) + (select count(*) from payments) = 0);
select tests.ok('Anon sees inactive-free public catalogue', (select count(*) from destinations) = 11 and (select count(*) from pricing_rules) = 2);
select tests.ok('Anon sees no unapproved testimonials', (select count(*) from testimonials) = 0);
do $$ begin
  perform update_parcel_status((select gen_random_uuid()), 'delivered');
  perform tests.ok('Anon cannot call update_parcel_status', false);
exception when insufficient_privilege then perform tests.ok('Anon cannot call update_parcel_status', true); end $$;
do $$ begin
  perform process_payment_callback('daraja', 'x', true, 'y', 1, '{}');
  perform tests.ok('Anon cannot fake a payment callback', false);
exception when insufficient_privilege then perform tests.ok('Anon cannot fake a payment callback', true); end $$;
do $$ begin
  insert into bookings (booking_reference) values ('HACK');
  perform tests.ok('Anon cannot insert bookings directly', false);
exception when others then perform tests.ok('Anon cannot insert bookings directly', true); end $$;
insert into contact_messages (name, email, message) values ('Visitor', 'v@example.com', 'Do you deliver to Kilifi?');
select tests.ok('Anon can submit contact form but not read it back', (select count(*) from contact_messages) = 0);
select log_site_event('{"event_id":"55555555-5555-5555-5555-555555555555","event_name":"page_view","page_path":"/","visitor_id":"66666666-6666-6666-6666-666666666666","session_id":"77777777-7777-7777-7777-777777777777","device_type":"mobile","properties":{"phone":"0712345678","destination":"Voi"}}');
select log_site_event('{"event_id":"55555555-5555-5555-5555-555555555555","event_name":"page_view","page_path":"/","visitor_id":"66666666-6666-6666-6666-666666666666","session_id":"77777777-7777-7777-7777-777777777777"}');
select log_site_event('{"event_id":"garbage"}');

-- ============================= 9–10. STAFF BRANCH ISOLATION + STATUS ===
reset role;
select id as parcel1 from parcels where tracking_number = :'trk' \gset
select set_config('t.parcel', :'parcel1', false) \g /dev/null
select tests.ok('Analytics deduped + PII property stripped',
  (select count(*) from site_analytics) = 1 and (select not (properties ? 'phone') from site_analytics limit 1));

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);  -- Taveta staff
select tests.ok('Taveta staff cannot see Nairobi→Mombasa bookings', (select count(*) from bookings) = 0);
select tests.ok('Taveta staff cannot see that customer', (select count(*) from customers) = 0);
do $$ begin
  perform update_parcel_status(current_setting('t.parcel')::uuid, 'in_transit');
  perform tests.ok('Taveta staff blocked from updating other-branch parcel', false);
exception when insufficient_privilege then perform tests.ok('Taveta staff blocked from updating other-branch parcel', true); end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);  -- Mombasa staff
select tests.ok('Mombasa (destination) staff can see the booking', (select count(*) from bookings) = 2);
do $$ begin
  perform review_booking((select booking_id from parcels where id = current_setting('t.parcel')::uuid), 'confirm');
  perform tests.ok('Plain staff cannot approve bookings', false);
exception when insufficient_privilege then perform tests.ok('Plain staff cannot approve bookings', true); end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);  -- super admin
select review_booking(b.id, 'confirm') from bookings b where booking_reference = :'ref' \g /dev/null
select tests.ok('Admin confirms booking → status + tracking event',
  (select status from bookings where booking_reference = :'ref') = 'confirmed'
  and (select count(*) from tracking_events where parcel_id = :'parcel1') = 2);
do $$ begin
  perform review_booking((select id from bookings where requires_custom_quote), 'confirm');
  perform tests.ok('Custom-quote booking cannot be confirmed without a charge', false);
exception when others then perform tests.ok('Custom-quote booking cannot be confirmed without a charge', sqlerrm like 'Set a custom%'); end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);  -- Mombasa staff
select update_parcel_status(:'parcel1', 'arrived_at_destination', null, 'Arrived safely', :'b_msa') \g /dev/null
select tests.ok('Staff status update appends history (not overwrite)',
  (select count(*) from tracking_events where parcel_id = :'parcel1') = 3
  and (select current_status from parcels where id = :'parcel1') = 'arrived_at_destination');
select tests.ok('Update recorded staff first name + location',
  (select recorded_by_name || '@' || location from tracking_events where parcel_id = :'parcel1' order by id desc limit 1) = 'Mary@Mombasa');
select tests.ok('Staff cannot read customer notifications (admin-only)', (select count(*) from notifications where audience = 'customer') = 0);

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
do $$ begin
  update parcels set current_status = 'delivered' where id = current_setting('t.parcel')::uuid;
  perform tests.ok('Direct status UPDATE blocked even for admin', false);
exception when insufficient_privilege then perform tests.ok('Direct status UPDATE blocked even for admin', true); end $$;
update tracking_events set status = 'delivered';
delete from tracking_events;
select tests.ok('RLS layer: admin UPDATE/DELETE on history touches 0 rows',
  (select count(*) from tracking_events where status = 'delivered') = 0 and (select count(*) from tracking_events) >= 4);
reset role;
select tests.ok('Customer notification queued for arrival',
  exists (select 1 from notifications where template = 'arrived_at_destination' and status = 'queued' and channel = 'sms'));
do $$ begin
  update tracking_events set status = 'delivered';
  perform tests.ok('Trigger layer: history immutable even for DB owner', false);
exception when others then perform tests.ok('Trigger layer: history immutable even for DB owner', sqlerrm like '%append-only%'); end $$;
set role authenticated;
select tests.ok('Admin sees audit trail', (select count(*) from audit_logs where action in ('booking_confirm', 'parcel_status_changed')) >= 2);
select tests.ok('Admin can read contact message', (select count(*) from contact_messages) = 1);
select tests.ok('Dashboard stats from real data',
  (dashboard_stats(now() - interval '1 day', now() + interval '1 minute')->>'total_bookings')::int = 2);

-- Pricing change reflects immediately in quotes
update pricing_rules set price = 280 where name = 'Tier 1';
select tests.ok('Admin price change applies immediately', (calculate_quote(:'nbo', :'msa', 3, 3000)->>'total')::numeric = 280);
update pricing_rules set price = 250 where name = 'Tier 1';
select tests.ok('Pricing change audited', (select count(*) from audit_logs where entity_type = 'pricing_rules' and action = 'update') = 2);

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', false);  -- finance
select tests.ok('Finance sees all payments', (select count(*) from payments) = 1);
do $$ begin
  update pricing_rules set price = 1;
  perform tests.ok('Finance cannot change pricing (0 rows)', (select price from pricing_rules where name = 'Tier 1') = 250);
end $$;

-- ===================================== 11. DUPLICATE PAYMENT CALLBACK ===
reset role;
set role service_role;
select attach_payment_checkout(b.id, 'daraja', 'ws_CO_TEST_1', '0712345678') from bookings b where booking_reference = :'ref' \g /dev/null
select process_payment_callback('daraja', 'ws_CO_TEST_1', true, 'SLK8X2ABC1', 250, '{"n":1}') as cb1 \gset
select process_payment_callback('daraja', 'ws_CO_TEST_1', true, 'SLK8X2ABC1', 250, '{"n":2}') as cb2 \gset
select tests.ok('First callback marks paid', :'cb1'::jsonb->>'outcome' = 'paid', :'cb1');
select tests.ok('Repeated callback ignored', :'cb2'::jsonb->>'outcome' = 'duplicate_ignored', :'cb2');
select tests.ok('Exactly one paid payment, booking marked paid',
  (select count(*) from payments where status = 'paid') = 1
  and (select payment_status from bookings where booking_reference = :'ref') = 'paid');
select tests.ok('Receipt now shows PAID with M-Pesa reference',
  booking_receipt_payload((select id from bookings where booking_reference = :'ref'))->>'payment_reference' = 'SLK8X2ABC1');
select tests.ok('Unknown checkout id does not mark anything paid',
  process_payment_callback('daraja', 'ws_CO_FAKE', true, 'ZZZ', 250, '{}')->>'outcome' = 'unknown_checkout');

-- ================================== TRACKING-NUMBER UNIQUENESS (load) ===
reset role;
set role anon;
select count(*) filter (where (r->>'ok')::boolean) as bulk_ok from (
  select create_booking(jsonb_build_object('idempotency_key', gen_random_uuid(),
    'sender', jsonb_build_object('name', 'Bulk Sender', 'phone', '07' || lpad(i::text, 8, '0'), 'pickup_location', 'CBD',
                                 'origin_branch_id', (select id from branches where code = 'NBO')),
    'receiver', jsonb_build_object('name', 'Bulk Receiver', 'phone', '0711111111', 'destination_branch_id', (select id from branches where code = 'VOITC')),
    'parcel', jsonb_build_object('description', 'Bulk parcel', 'weight_kg', 1, 'declared_value', 100),
    'payment_method', 'cash')) r from generate_series(1, 500) i) x \gset
reset role;
select tests.ok('500 bulk bookings all succeed with unique, well-formed tracking numbers',
  :bulk_ok = 500 and (select count(distinct tracking_number) = count(*) and bool_and(tracking_number ~ '^MZS-\d{4}-\d{6}$') from parcels));
update site_settings set value = '{"prefix":"MSW","include_year":false,"digits":8}' where key = 'tracking_format';
select tests.ok('Tracking format configurable', generate_tracking_number() ~ '^MSW-\d{8}$');

-- ================================================ ADMIN (migration 0006) ===
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);  -- Taveta staff
select tests.ok('Views respect RLS: Taveta staff sees 0 rows in booking_overview', (select count(*) from booking_overview where booking_reference = :'ref') = 0);
select tests.ok('Views respect RLS: Taveta staff sees 0 payments in payment_overview', (select count(*) from payment_overview) = 0);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);  -- Mombasa staff
select tests.ok('Mombasa staff sees the booking in booking_overview with tracking no.', (select tracking_number from booking_overview where booking_reference = :'ref') = :'trk');
do $$ begin
  perform admin_update_booking((select id from bookings where booking_reference = current_setting('t.ref')), '{"sender_name":"X"}');
  perform tests.ok('Plain staff cannot edit booking details', false);
exception when insufficient_privilege then perform tests.ok('Plain staff cannot edit booking details', true); end $$;
do $$ begin
  update profiles set is_active = false where id = '00000000-0000-0000-0000-00000000000c';
  perform tests.ok('Staff cannot deactivate accounts', (select is_active from profiles where id = '00000000-0000-0000-0000-00000000000c'));
exception when insufficient_privilege then perform tests.ok('Staff cannot deactivate accounts', true); end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);  -- super admin
do $$ begin
  perform admin_update_booking((select id from bookings where booking_reference = current_setting('t.ref')), '{"delivery_charge":1}');
  perform tests.ok('Edit function rejects non-editable fields (price)', false);
exception when others then perform tests.ok('Edit function rejects non-editable fields (price)', sqlerrm like 'Field delivery_charge cannot be edited%'); end $$;
select admin_update_booking(id, '{"receiver_email":"ali@example.com"}') from bookings where booking_reference = :'ref' \g /dev/null
select tests.ok('Admin edit applied + audited with old/new values',
  (select receiver_email from bookings where booking_reference = :'ref') = 'ali@example.com'
  and exists (select 1 from audit_logs where action = 'booking_edited' and new_data->>'receiver_email' = 'ali@example.com'));
select tests.ok('list_staff returns staff with roles and emails', jsonb_array_length(list_staff()) = 4 and list_staff()::text like '%msa.staff@test%');
select tests.ok('my_access reports super_admin role', my_access()->'roles'->0->>'role' = 'super_admin');
do $$ begin
  delete from user_roles where user_id = '00000000-0000-0000-0000-00000000000a' and role = 'super_admin';
  perform tests.ok('Last Super Admin cannot be removed', false);
exception when others then perform tests.ok('Last Super Admin cannot be removed', sqlerrm like 'At least one active Super Admin%'); end $$;
do $$ begin
  update profiles set is_active = false where id = '00000000-0000-0000-0000-00000000000a';
  perform tests.ok('Admin cannot deactivate own account', false);
exception when insufficient_privilege then perform tests.ok('Admin cannot deactivate own account', true); end $$;
update profiles set is_active = false where id = '00000000-0000-0000-0000-00000000000b';
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
select tests.ok('Deactivated staff instantly lose data access', (select count(*) from bookings) = 0 and not is_staff_member());
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
update profiles set is_active = true where id = '00000000-0000-0000-0000-00000000000b';
select tests.ok('Account deactivation audited', exists (select 1 from audit_logs where entity_type = 'profiles'));

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', false);  -- finance
select record_refund((select id from payments where status = 'paid' limit 1), 'Customer cancelled before dispatch') \g /dev/null
select tests.ok('Finance refund: payment refunded + booking synced',
  (select status from payments where provider_transaction_id = 'SLK8X2ABC1') = 'refunded'
  and (select payment_status from bookings where booking_reference = :'ref') = 'refunded');
select tests.ok('Finance cannot read audit logs (admin-only)', (select count(*) from audit_logs) = 0);
reset role;
select tests.ok('Refund audited', exists (select 1 from audit_logs where action = 'payment_refunded'));
set role authenticated;
select tests.ok('Branch performance computed from real bookings',
  (entity_performance('branch', now() - interval '1 day', now() + interval '1 minute') -> (select id::text from branches where code = 'NBO') ->> 'bookings')::int >= 1);

reset role;
select set_config('request.jwt.claim.sub', '', false);   -- no end-user context, like the SQL editor / service role
update profiles set is_active = false where id = '00000000-0000-0000-0000-00000000000c';
update profiles set is_active = true where id = '00000000-0000-0000-0000-00000000000c';
select tests.ok('DB owner / service role can repair account status (no end-user context)', (select is_active from profiles where id = '00000000-0000-0000-0000-00000000000c'));

-- ================================================ REPORTS / ANALYTICS (0007) ===
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);  -- super admin
select reports(now() - interval '1 day', now() + interval '1 minute') as rep \gset
select tests.ok('Reports: bookings_total matches DB (>=1) and sections present',
  (:'rep'::jsonb->>'bookings_total')::int >= 1 and :'rep'::jsonb ?& array['daily','weekly','monthly','delivery','by_route','revenue_by_branch','payments_by_status','top_customers','customers_new']);
select tests.ok('Reports: delivery success rate is null until a parcel closes (not fabricated)', :'rep'::jsonb->'delivery'->'success_rate' = 'null'::jsonb);
select tests.ok('Reports: revenue figures only count PAID payments',
  (:'rep'::jsonb->>'revenue_total')::numeric = coalesce((select sum(amount) from payments where status = 'paid'), 0));
select tests.ok('Analytics summary exposes booking sources + conversion fields', analytics_summary(now() - interval '1 day', now() + interval '1 minute') ?& array['booking_sources','booking_conversion_rate','funnel']);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);  -- Taveta staff
do $$ begin perform reports(now() - interval '1 day', now()); perform tests.ok('Staff cannot run reports', false);
exception when insufficient_privilege then perform tests.ok('Staff cannot run reports', true); end $$;
do $$ begin perform analytics_summary(now() - interval '1 day', now()); perform tests.ok('Staff cannot read analytics', false);
exception when insufficient_privilege then perform tests.ok('Staff cannot read analytics', true); end $$;
select tests.ok('Staff cannot read audit_overview', (select count(*) from audit_overview) = 0);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', false);  -- finance
select tests.ok('Finance can run reports', (reports(now() - interval '1 day', now() + interval '1 minute')->>'bookings_total')::int >= 1);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select tests.ok('Admin reads audit_overview with actor names', (select count(*) from audit_overview where actor_name is not null) > 0);
reset role;
insert into notifications (audience, channel, template, recipient, title, body, status) values ('customer', 'sms', 'x', '+254700000000', 't', 'b', 'not_configured') returning id as nid \gset
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select retry_notification(:'nid') \g /dev/null
select set_config('t.nid', :'nid', false) \g /dev/null
select tests.ok('Retry requeues an unsent notification', (select status from notifications where id = :'nid') = 'queued');
do $$ begin perform retry_notification(current_setting('t.nid')::uuid); perform tests.ok('Queued notification cannot be "retried"', false);
exception when others then perform tests.ok('Queued notification cannot be "retried"', sqlerrm like 'Only failed%'); end $$;

-- ---------------------------------------------------------------- report --
select n, case when passed then 'PASS' else 'FAIL' end as result, name,
       case when not passed then left(detail, 300) end as detail
from test_results order by n;
select count(*) filter (where passed) as passed, count(*) filter (where not passed) as failed from test_results;
