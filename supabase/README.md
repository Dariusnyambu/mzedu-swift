# Mzedu Swift — Supabase backend

## 1. Create the project
1. Create a project at supabase.com (region closest to Kenya, e.g. `eu-central-1` or `af-south-1` if offered).
2. **Authentication → Providers → Email:** turn **off** "Allow new users to sign up". Staff accounts are
   created by administrators only.
3. Copy the Project URL and anon/publishable key into `.env` (see `../.env.example`).

## 2. Run the migrations (in order)
**Option A — Supabase CLI (recommended)**
```bash
npx supabase login
npx supabase link --project-ref YOUR-PROJECT-REF
npx supabase db push            # applies supabase/migrations/* in order
```
**Option B — SQL Editor:** paste and run each file in `migrations/` in filename order:
`…0100_foundation` → `…0200_operations` → `…0300_cms_analytics` → `…0400_security` → `…0500_seed`.

Never run anything from `tests/` on a real project — `00_supabase_local_stub.sql` fakes Supabase internals.

## Troubleshooting
| Symptom | Cause | Fix |
|---|---|---|
| Calculator / booking / receipt shows an error mentioning `gen_random_bytes` or `digest` (or "system problem") | You ran an earlier version of the migrations. Supabase keeps `pgcrypto` in the `extensions` schema, which the booking functions can't see. | Run `supabase/patches/001_pgcrypto_compat.sql` once in the SQL Editor. Fresh installs from the current migrations don't need it. |
| "This feature isn't fully set up yet" | A database function is missing: migrations weren't (fully) run. | Run all files in `supabase/migrations/` in order, then retry. |
| Everything shows empty (no routes, branches, prices) | Seed migration `…0500_seed.sql` wasn't run, or `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` are wrong. | Re-check `.env` and run the seed. |

Technical details of any failure are also written to the browser console (F12 → Console), with an error code shown to the customer.

## 3. Storage
Migration `0400` creates the public `site-media` bucket (5 MB, images only) with admin-only write
policies. Nothing else to configure. Upload real hero photography through the admin CMS (Phase 5),
or directly in Storage → `site-media/hero/…` and set `hero_slides.image_path`.

## 4. Create the first Super Admin (securely)
1. **Authentication → Users → Add user** (email + strong password, "Auto confirm").
2. In **SQL Editor** (runs as the database owner — not reachable from the website):
```sql
insert into public.user_roles (user_id, role)
select id, 'super_admin' from auth.users where email = 'owner@example.com';
update public.profiles set full_name = 'Owner Name'
where id = (select id from auth.users where email = 'owner@example.com');
```
After that, all other staff and roles are managed from `/admin` → Staff.

## 5. Edge Functions & secrets
```bash
npx supabase functions deploy mpesa-stk-push
npx supabase functions deploy mpesa-callback
npx supabase functions deploy dispatch-notifications
npx supabase functions deploy admin-invite-staff
npx supabase secrets set PUBLIC_FUNCTIONS_URL=https://YOUR-REF.functions.supabase.co ALLOWED_ORIGIN=https://your-domain SITE_URL=https://your-domain
```
Then add provider secrets when you have them (see `.env.example`):

| Integration | Needs | Until configured |
|---|---|---|
| M-Pesa STK (Daraja) | consumer key/secret, shortcode, passkey, callback secret | STK push returns `not_configured`; customers pay cash at branch; staff record payments manually |
| SMS (Africa's Talking) | API key, username, sender ID | notifications marked `not_configured` (never "sent") |
| Email (Resend) | API key, verified sender | same |
| WhatsApp | an authorised WhatsApp Business API provider | not available |
| Card | Pesapal (or similar) merchant account | card option disabled at the database level (`payment_config.card_enabled=false`) |

After Daraja is live, set `payment_config.mpesa_stk_enabled = true` in Admin → Settings.

**Schedule notifications:** Database → Cron → new job, every minute, HTTP POST to
`/functions/v1/dispatch-notifications` with header `Authorization: Bearer <service_role_key>`.

## 6. Testing locally
`tests/run_local.sh` (add `SUPABASE_LIKE=1` to reproduce hosted Supabase, where pgcrypto is in the `extensions` schema) rebuilds a scratch PostgreSQL database, applies a stub of Supabase's
`auth`/`storage` schemas, runs every migration and the 67-check suite in `tests/10_backend_tests.sql`
(under real `anon` / `authenticated` / `service_role` roles with RLS on).
```bash
sudo -u postgres ./supabase/tests/run_local.sh
```

## Key database API (call with `supabase.rpc(...)`)
| Function | Who | Purpose |
|---|---|---|
| `calculate_quote(origin, destination, weight, value)` | public | server-side price |
| `create_quotation(...)` | public | saved quotation with `QT-YYYY-XXXXXX` reference |
| `create_booking(payload)` | public | validated, idempotent booking → booking ref, tracking no., receipt token |
| `track_parcel(tracking)` | public | progress only, no personal data |
| `get_receipt_by_token(ref, token)` / `lookup_receipt(ref, phone)` | public | receipt data (rate-limited) |
| `update_parcel_status(...)` | staff (own branch) | the only way to change status; appends history |
| `review_booking(id, confirm/reject/cancel, reason)` | admin / branch manager | |
| `set_custom_charge`, `record_manual_payment`, `admin_get_receipt` | admin / finance / branch | |
| `dashboard_stats(from, to)`, `analytics_summary(from, to)` | staff / admin | real aggregates |
| `my_access()`, `list_staff()` | staff | current user's roles; staff directory |
| `admin_update_booking`, `admin_update_parcel`, `admin_update_customer` | admin / branch manager | audited edits (price, weight and value are never editable) |
| `record_refund(payment, reason)` | finance / admin | marks a paid payment refunded; original kept |
| `save_route(json)` | admin | route + ordered stops + serving branches in one transaction |
| `entity_performance('branch'\|'route', from, to)` | staff | per-branch / per-route counts |

Views `booking_overview`, `customer_overview`, `payment_overview` use `security_invoker`, so the caller's RLS applies:
branch staff only ever see rows for their own branches through them.

## Admin dashboard (`/admin`)
Sign-in uses Supabase Auth (email + password); the sidebar adapts to the user's role, and every rule is also enforced by RLS.
Staff are created by **Invite staff** (Edge Function `admin-invite-staff`, which re-checks the caller's authority before using the
service-role key). Deactivating an account removes all of its access immediately; the last active Super Admin can't be removed.
