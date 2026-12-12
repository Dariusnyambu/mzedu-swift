-- ============================================================================
-- Mzedu Swift — 0005 Initial configuration
-- Branches, contact details and existing route ETAs are carried over from the
-- current website. New destinations have NO invented branches or schedules;
-- administrators add those from the dashboard.
-- ============================================================================

insert into public.roles (role, label, description) values
  ('super_admin', 'Super Admin', 'Full system access, including administrators, staff, settings and finance.'),
  ('admin', 'Admin', 'Manages daily operations: bookings, parcels, customers, content and reports.'),
  ('branch_manager', 'Branch Manager', 'Manages one branch: its bookings, parcels and staff.'),
  ('staff', 'Staff', 'Views their branch''s bookings and updates parcel tracking.'),
  ('finance', 'Finance', 'Views and records payments; accesses financial reports.');

insert into public.destinations (name, slug, region, is_popular, sort_order) values
  ('Nairobi',   'nairobi',   'Nairobi',      true,  1),
  ('Voi',       'voi',       'Taita Taveta', true,  2),
  ('Mwatate',   'mwatate',   'Taita Taveta', false, 3),
  ('Taveta',    'taveta',    'Taita Taveta', true,  4),
  ('Wundanyi',  'wundanyi',  'Taita Taveta', false, 5),
  ('Bura',      'bura',      'Taita Taveta', false, 6),
  ('Mombasa',   'mombasa',   'Mombasa',      true,  7),
  ('Changamwe', 'changamwe', 'Mombasa',      false, 8),
  ('Bamburi',   'bamburi',   'Mombasa',      false, 9),
  ('Ukunda',    'ukunda',    'Kwale',        false, 10),
  ('Diani',     'diani',     'Kwale',        true,  11);

-- Branches as listed on the current website. Addresses/hours left for admin.
insert into public.branches (name, code, destination_id, address, phone, is_head_office)
select v.name, v.code, d.id, v.address, '0796166024', v.head
from (values
  ('Nairobi Head Office', 'NBO',  'nairobi',  'Nairobi CBD', true),
  ('Voi Town Centre',     'VOITC','voi',      'Town Centre, Voi', false),
  ('Voi JKUAT',           'VOIJK','voi',      'JKUAT, Voi', false),
  ('Voi Highway',         'VOIHW','voi',      'Highway, Voi', false),
  ('Voi Kaloleni',        'VOIKL','voi',      'Kaloleni, Voi', false),
  ('Mombasa',             'MSA',  'mombasa',  null, false),
  ('Wundanyi',            'WDY',  'wundanyi', null, false),
  ('Bura',                'BUR',  'bura',     null, false),
  ('Taveta',              'TVT',  'taveta',   null, false)
) v(name, code, slug, address, head)
join public.destinations d on d.slug = v.slug;

-- Routes. The four original routes keep the ETAs/frequency shown on the
-- current site; the coast extensions start with no ETA until an admin sets one.
with d as (select slug, id from public.destinations)
insert into public.routes (name, code, origin_destination_id, arrival_destination_id,
                           estimated_delivery_text, schedule_text, sort_order)
values
  ('Nairobi → Voi → Mombasa', 'R1', (select id from d where slug='nairobi'), (select id from d where slug='mombasa'),  '8–10 hrs',  'Daily',     1),
  ('Nairobi → Voi → Taveta',  'R2', (select id from d where slug='nairobi'), (select id from d where slug='taveta'),   '10–12 hrs', 'Daily',     2),
  ('Voi → Mwatate → Wundanyi','R3', (select id from d where slug='voi'),     (select id from d where slug='wundanyi'), 'Same day',  'Daily',     3),
  ('Voi → Bura',              'R4', (select id from d where slug='voi'),     (select id from d where slug='bura'),     'Same day',  'Scheduled', 4),
  ('Nairobi → South Coast (Ukunda, Diani)', 'R5', (select id from d where slug='nairobi'), (select id from d where slug='diani'),   null, null, 5),
  ('Nairobi → North Coast (Bamburi)',       'R6', (select id from d where slug='nairobi'), (select id from d where slug='bamburi'), null, null, 6);

insert into public.route_stops (route_id, destination_id, stop_order)
select r.id, d.id, s.ord
from (values
  ('R1','voi',1), ('R1','changamwe',2),
  ('R2','voi',1),
  ('R3','mwatate',1),
  ('R5','voi',1), ('R5','changamwe',2), ('R5','mombasa',3), ('R5','ukunda',4),
  ('R6','voi',1), ('R6','changamwe',2), ('R6','mombasa',3)
) s(code, slug, ord)
join public.routes r on r.code = s.code
join public.destinations d on d.slug = s.slug;

-- Branches serving each route (any branch located at one of its points).
insert into public.route_branches (route_id, branch_id)
select distinct r.id, b.id
from public.routes r
join public.branches b on b.destination_id in (
  select r.origin_destination_id union select r.arrival_destination_id
  union select destination_id from public.route_stops where route_id = r.id);

update public.routes r set
  origin_branch_id = (select id from public.branches b where b.destination_id = r.origin_destination_id order by is_head_office desc, name limit 1),
  arrival_branch_id = (select id from public.branches b where b.destination_id = r.arrival_destination_id order by name limit 1);

-- Official initial pricing (both conditions must hold; limits are strict "<").
insert into public.pricing_rules (name, description, max_weight_kg, max_declared_value, price, priority) values
  ('Tier 1', 'Below 5 KG and declared value below KSh 5,000',   5,  5000, 250, 100),
  ('Tier 2', 'Below 10 KG and declared value below KSh 10,000', 10, 10000, 300, 100);

insert into public.site_settings (key, value, is_public, description) values
  ('company_info', '{"name":"Mzedu Swift","tagline":"Speed You Trust","phone":"0796 166024","phone_e164":"+254796166024","whatsapp":"254796166024","email":"mzeduswift@gmail.com","address":"Nairobi, Kenya","website":null,"logo_path":null}', true, 'Company details used across the site, receipts and quotations'),
  ('business_hours', '{"text":null}', true, 'Business operating hours'),
  ('social_links', '{"facebook":null,"instagram":null,"x":null,"tiktok":null,"linkedin":null}', true, 'Social media links'),
  ('currency', '{"code":"KES","symbol":"KSh"}', true, 'Display currency'),
  ('quotation_validity_days', '7', true, 'Days a quotation remains valid'),
  ('tracking_show_description', 'true', false, 'Show parcel description on public tracking'),
  ('tracking_format', '{"prefix":"MZS","include_year":true,"digits":6}', false, 'Tracking number format'),
  ('notification_settings', '{"sms_enabled":true,"email_enabled":true,"whatsapp_enabled":false}', false, 'Customer notification channels'),
  ('payment_config', '{"mpesa_stk_enabled":false,"card_enabled":false,"cash_enabled":true,"provider":"daraja","paybill_display":null}', true, 'Non-secret payment configuration (secrets live in Edge Function env vars)'),
  ('seo_defaults', '{"title":"Mzedu Swift — Speed You Trust | Parcel Delivery Kenya","description":"Book, track and calculate parcel delivery across Nairobi, Voi, Mombasa, Taveta, Wundanyi, Bura, Diani and more.","og_image":null,"canonical_base":null,"indexing":true}', true, 'Default SEO metadata'),
  ('page_seo', '{}', true, 'Per-page SEO overrides keyed by path'),
  ('home_content', '{"slider_enabled":true,"sections":{"services":true,"destinations":true,"process":true,"why":true,"branches":true,"testimonials":true,"faqs":true}}', true, 'Homepage section toggles'),
  ('about_content', '{"headline":"We deliver more than parcels — we deliver trust.","intro":"Mzedu Swift was built to move parcels reliably across Kenya — connecting Nairobi to the coast, and small towns to the cities — with the same level of care a friend would give your package.","history":null,"mission":"To make parcel delivery across Kenya fast, affordable and stress-free for everyone.","vision":"To be Kenya''s most trusted courier — known for speed, reliability and human service.","values":"Trust, speed, transparency, and care for every parcel and every customer we serve."}', true, 'About page content');

insert into public.hero_slides (headline, description, image_alt, primary_cta_label, primary_cta_href, secondary_cta_label, secondary_cta_href, sort_order) values
  ('Your Parcels, Our Priority.', 'Reliable and convenient parcel delivery connecting people, businesses and destinations.', 'Courier van transporting parcels', 'Book a Parcel', '/book', 'Track Your Parcel', '/track', 1),
  ('Moving Goods. Connecting Destinations.', 'Count on Mzedu Swift to move your goods safely and efficiently across our delivery network.', 'Logistics lorry on a Kenyan highway', 'Explore Our Routes', '/routes', 'Calculate Delivery Cost', '/calculator', 2),
  ('Every Parcel Matters.', 'From collection to delivery, we make moving your parcels simple and convenient.', 'Delivery staff loading parcels', 'Send a Parcel', '/book', 'Track Your Delivery', '/track', 3),
  ('Your Delivery Journey Starts Here.', 'Get your delivery estimate, book your parcel and follow its journey with our tracking system.', 'Parcels organised for distribution', 'Calculate Cost', '/calculator', 'Book Now', '/book', 4);

insert into public.service_pages (slug, title, summary, icon, features, sort_order) values
  ('parcel-services', 'Parcel Services', 'Send documents and packages anywhere in our network with end-to-end tracking, careful handling and fair pricing.', 'Package', array['End-to-end tracking', 'Careful handling', 'Transparent pricing'], 1),
  ('booking-services', 'Booking Services', 'Book online in minutes, get an instant price and a downloadable receipt with your tracking number.', 'CalendarCheck', array['Online booking', 'Instant pricing', 'PDF receipts'], 2),
  ('route-services', 'Route Services', 'Delivery along our Nairobi–Voi–Coast corridor and Taita Taveta routes, with branch pickup and drop-off.', 'Route', array['Nairobi · Voi · Mombasa', 'Taveta · Mwatate · Wundanyi · Bura', 'Diani · Ukunda · Bamburi · Changamwe'], 3);

-- FAQs only describe how the system works — no promised timelines.
insert into public.faqs (question, answer, category, sort_order) values
  ('How much does delivery cost?', 'Parcels below 5 KG with a declared value below KSh 5,000 cost KSh 250. Parcels below 10 KG with a declared value below KSh 10,000 cost KSh 300. Both conditions must be met. Anything larger needs a custom quotation — use the cost calculator or contact us.', 'pricing', 1),
  ('How do I track my parcel?', 'Enter the tracking number from your booking receipt (for example MZS-2026-123456) on the Track page. You''ll see every update recorded by our branches.', 'tracking', 2),
  ('How can I pay?', 'You can pay with M-Pesa or in cash at the branch. Your receipt always shows whether payment is still pending or has been received.', 'payments', 3),
  ('I lost my booking receipt. Can I get it again?', 'Yes. On the Track page choose "Retrieve receipt" and enter your booking reference with the sender''s or receiver''s phone number.', 'booking', 4),
  ('Is a quotation the same as a booking?', 'No. A quotation is an estimate only. Your parcel is booked once you submit the booking form and receive a booking reference and tracking number.', 'booking', 5),
  ('Which places do you deliver to?', 'Nairobi, Voi, Mwatate, Taveta, Wundanyi, Bura, Mombasa, Changamwe, Bamburi, Ukunda and Diani. See the Routes page for the current list.', 'general', 6);

-- Testimonials from the current site are imported UNAPPROVED: an admin must
-- confirm they are genuine before they appear publicly.
insert into public.testimonials (customer_name, location, quote, rating, is_approved, sort_order) values
  ('Amina K.', 'Mombasa', 'Mzedu Swift delivered my parcel from Nairobi to Mombasa overnight. Tracking was spot on.', 5, false, 1),
  ('Brian M.', 'Voi', 'Reliable booking service every week. The team is friendly and prices are fair.', 5, false, 2),
  ('Grace W.', 'Wundanyi', 'Finally, a courier that actually serves Wundanyi reliably. Highly recommend.', 5, false, 3);
