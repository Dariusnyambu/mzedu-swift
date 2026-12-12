# Browser end-to-end tests (78 public + 117 admin checks)

Runs the real app (Vite dev server) against a real PostgREST + PostgreSQL built from
`supabase/migrations`, driven by headless Chromium (`@sparticuz/chromium` + `puppeteer-core`).
Covers the hero slider, calculator tiers, quotation PDF, booking (success + failure),
receipt PDF content + QR decode, secure receipt retrieval, tracking, staff/branch API
permissions, contact form, routes CMS reflection, analytics, all nav links, and 390px mobile overflow.

Setup used in development (Linux):
- PostgreSQL 16, `pdftotext`/`pdftoppm`/`pdfimages` (poppler), Python with `opencv-python`
- PostgREST 12 binary at `/tmp/postgrest`, config at `/tmp/pgrst.conf` (JWT secret matches `jwt.mjs`)
- `npm i @sparticuz/chromium@131 puppeteer-core@23` in this folder
Then `sudo ./run.sh`.

Run a suite with `TEST=test.mjs sudo ./run.sh` (public site) or `TEST=admin.mjs sudo ./run.sh` (admin dashboard).
`proxy.mjs` also stands in for Supabase Auth (GoTrue) so the real login form works; it is test-only.
`admin.mjs` seeds 33 bookings through the public API, then drives the dashboard as Super Admin, Admin,
Finance and branch Staff (plus a no-role and a deactivated account), checking both the UI and the database.
