import chromium from "@sparticuz/chromium";
import puppeteer from "puppeteer-core";
import { execSync } from "node:child_process";
import fs from "node:fs";

const BASE = process.env.BASE, ANON = process.env.ANON, API = "http://localhost:54321/rest/v1";
const DL = "/tmp/e2e/dl-admin"; fs.rmSync(DL, { recursive: true, force: true }); fs.mkdirSync(DL, { recursive: true });
const SHOTS = "/tmp/e2e/shots"; fs.mkdirSync(SHOTS, { recursive: true });
const sql = (q) => execSync(`su postgres -c "psql -d mze2e -tAc \\"${q.replace(/"/g, '\\\\\\"')}\\""`).toString().trim();
const results = [];
const ok = (name, cond, detail = "") => { results.push({ name, pass: !!cond }); console.log(`${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : "  — " + String(detail).slice(0, 400)}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PASS = "Test-pass-123";

// ---------------------------------------------------------------- seed data via the PUBLIC API
const branchId = (code) => sql(`select id from branches where code='${code}'`);
const destId = (slug) => sql(`select id from destinations where slug='${slug}'`);
async function book(i, o) {
  const r = await fetch(`${API}/rpc/create_booking`, { method: "POST", headers: { apikey: ANON, Authorization: `Bearer ${ANON}`, "content-type": "application/json" }, body: JSON.stringify({ p: {
    idempotency_key: crypto.randomUUID(),
    sender: { name: o.sender ?? `Sender ${i}`, phone: `07${String(10000000 + i)}`, pickup_location: "CBD", origin_branch_id: branchId(o.from ?? "NBO") },
    receiver: { name: o.receiver ?? `Receiver ${i}`, phone: "0798765432", destination_id: destId(o.dest ?? "mombasa"), destination_branch_id: branchId(o.to ?? "MSA") },
    parcel: { description: o.desc ?? `Parcel ${i}`, weight_kg: o.w ?? 2, declared_value: o.v ?? 1000, number_of_packages: 1 }, payment_method: o.pay ?? "cash" } }) });
  return (await r.json());
}

const browser = await puppeteer.launch({ executablePath: await chromium.executablePath(), args: [...chromium.args, "--window-size=1440,900"], headless: true, defaultViewport: { width: 1440, height: 900 } });
const pageErrors = [];
// One long-lived browser-level session owns download permission (closing a page-level session resets it).
const bsession = await browser.target().createCDPSession();
await bsession.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: DL });
async function clickTab(p, label) {
  const h = await p.evaluateHandle((label) => [...document.querySelectorAll('[role="tab"]')].find((t) => t.innerText.trim().startsWith(label)), label);
  await h.asElement().click(); await sleep(400);
}
async function newPage() {
  const p = await browser.newPage();
  p.on("pageerror", (e) => pageErrors.push(`${p.url()}: ${e.message}`));
  p.on("console", async (m) => { if (m.type() !== "error" || /Failed to load resource|requires a `DialogTitle`/.test(m.text())) return;
    const parts = await Promise.all(m.args().map((a) => a.evaluate((e) => (e && e.stack) || String(e)).catch(() => "?"))); pageErrors.push(`console: ${parts.join(" ").slice(0, 900)}`); });
  p.on("dialog", (d) => d.accept());
  return p;
}
const text = (p) => p.evaluate(() => document.body.innerText);
async function waitText(p, t, timeout = 12000) { await p.waitForFunction((t) => document.body.innerText.includes(t), { timeout }, t).catch(() => {}); return (await text(p)).includes(t); }
async function waitGone(p, t, timeout = 8000) { await p.waitForFunction((t) => !document.body.innerText.includes(t), { timeout }, t).catch(() => {}); return !(await text(p)).includes(t); }
const topSel = `(() => { const d = [...document.querySelectorAll('[role="dialog"],[role="alertdialog"]')].filter(e => e.offsetParent !== null || getComputedStyle(e).position === 'fixed'); return d[d.length - 1] ?? document.body; })()`;
async function clickBtn(p, label, scope = "top") {
  const done = await p.evaluate((label, scope, topSel) => {
    const root = scope === "top" ? eval(topSel) : document.body;
    const els = [...root.querySelectorAll("button,a")].filter((b) => !b.disabled && b.offsetParent !== null);
    const el = els.find((b) => b.innerText.trim() === label) ?? els.find((b) => b.innerText.trim().includes(label)) ?? els.find((b) => (b.getAttribute("aria-label") || "") === label);
    if (!el) return false; el.click(); return true;
  }, label, scope, topSel);
  if (!done) throw new Error(`button "${label}" not found`);
}
async function field(p, label) {
  const h = await p.evaluateHandle((label, topSel) => { const root = eval(topSel); const l = [...root.querySelectorAll("label")].find((x) => x.querySelector("span")?.innerText.trim().startsWith(label)); return l?.querySelector("input,select,textarea") ?? null; }, label, topSel);
  const el = h.asElement(); if (!el) throw new Error(`field "${label}" not found; dialog text: ${(await p.evaluate((t) => eval(t).innerText.slice(0, 300), topSel))}`); return el;
}
async function fill(p, label, v) { const el = await field(p, label); await el.click({ clickCount: 3 }); await el.press("Backspace"); await el.type(String(v)); }
async function pick(p, label, optionText) {
  const el = await field(p, label);
  const val = await el.evaluate((s, t) => [...s.options].find((o) => o.textContent.trim().startsWith(t))?.value, optionText);
  if (val === undefined) throw new Error(`option "${optionText}" not in "${label}"`); await el.select(val);
}
async function login(p, email, pass = PASS) {
  await p.goto(`${BASE}/admin/login`, { waitUntil: "networkidle0" });
  await p.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await p.goto(`${BASE}/admin/login`, { waitUntil: "networkidle0" });
  await p.type("#login-email", email); await p.type("#login-password", pass);
  await clickBtn(p, "Sign in", "body");
}
async function goto(p, path) { await p.goto(`${BASE}${path}`, { waitUntil: "networkidle0" }); }
async function waitDownload(prefix, ext = ".pdf", timeout = 20000) {
  const t0 = Date.now(); while (Date.now() - t0 < timeout) { const f = fs.readdirSync(DL).find((x) => x.startsWith(prefix) && x.endsWith(ext)); if (f) { await sleep(600); return `${DL}/${f}`; } await sleep(300); } return null;
}
const pdfText = (f) => execSync(`pdftotext -layout "${f}" -`).toString();
const navLabels = (p) => p.$$eval('[data-sidebar="content"] [data-sidebar="menu-button"]', (els) => els.map((e) => e.innerText.trim()).filter(Boolean));

try {
  // ---- seed: 30 normal + special rows through the public booking RPC
  let n = 0;
  for (; n < 24; n++) await book(n, { from: "NBO", to: "MSA", dest: "mombasa" });
  for (; n < 28; n++) await book(n, { from: "NBO", to: "VOITC", dest: "voi", pay: "mpesa" });
  for (; n < 30; n++) await book(n, { from: "VOITC", to: "TVT", dest: "taveta" });
  const evil = await book(100, { sender: "=HYPERLINK(\"http://evil\")", from: "NBO", to: "MSA" });
  const big = await book(101, { sender: "Big Sender", w: 40, v: 45000, desc: "Fridge", from: "NBO", to: "MSA", dest: "diani" });
  const small = await book(102, { sender: "Alice Admin-Test", receiver: "Bob Receiver", from: "NBO", to: "MSA", w: 3, v: 3000, desc: "Books for admin test" });
  ok("Seed: 33 bookings created through the public API", Number(sql("select count(*) from bookings")) === 33 && evil.ok && big.requires_custom_quote && small.ok);

  // ---- fixtures: admin/no-role users (b,c,d,a already? created below if missing)
  sql(`insert into auth.users (id,email,raw_user_meta_data) values ('00000000-0000-0000-0000-00000000000a','super@test','{"full_name":"Sam Super"}'),('00000000-0000-0000-0000-00000000000d','finance@test','{"full_name":"Fiona Finance"}'),('00000000-0000-0000-0000-00000000000e','admin@test','{"full_name":"Ada Admin"}'),('00000000-0000-0000-0000-00000000000f','nobody@test','{"full_name":"No Role"}') on conflict do nothing`);
  sql(`insert into user_roles (user_id, role) values ('00000000-0000-0000-0000-00000000000a','super_admin'),('00000000-0000-0000-0000-00000000000d','finance'),('00000000-0000-0000-0000-00000000000e','admin') on conflict do nothing`);

  const p = await newPage();

  // ================================================================ AUTH
  await goto(p, "/admin/bookings");
  await p.waitForFunction(() => location.pathname === "/admin/login", { timeout: 10000 }).catch(() => {});
  ok("Auth: unauthenticated /admin/bookings redirects to login", new URL(p.url()).pathname === "/admin/login", p.url());
  await p.type("#login-email", "super@test"); await p.type("#login-password", "wrong-password");
  await clickBtn(p, "Sign in", "body");
  ok("Auth: wrong password shows error, stays on login", await waitText(p, "Incorrect email or password.") && new URL(p.url()).pathname === "/admin/login");
  await login(p, "nobody@test");
  ok("Auth: valid account without staff role is refused", await waitText(p, "No staff access") && (await text(p)).includes("isn't assigned a staff role"));
  await login(p, "super@test");
  ok("Auth: super admin signs in → dashboard", await waitText(p, "Welcome back, Sam") && new URL(p.url()).pathname === "/admin");
  const nav = await navLabels(p);
  ok("Auth: super admin sees every module", ["Overview", "Bookings", "Parcels", "Customers", "Payments", "Branches", "Routes", "Pricing", "Staff & roles"].every((x) => nav.includes(x)), nav.join(","));

  // ================================================================ OVERVIEW
  const dbTotal = sql("select count(*) from bookings");
  await p.waitForFunction(() => document.querySelectorAll(".recharts-surface").length >= 4, { timeout: 15000 }).catch(() => {});
  const ov = await text(p);
  ok("Overview: charts rendered from real data", (await p.$$(".recharts-surface")).length >= 5);
  ok("Overview: total bookings card equals database count", new RegExp(`Bookings \\(period\\)\\s*\\n?\\s*${dbTotal}\\b`).test(ov), ov.slice(0, 300));
  ok("Overview: revenue card visible to super admin; pending payments shown", ov.includes("Revenue received") && ov.includes("Pending payments"));
  ok("Overview: popular destination chart includes Mombasa", ov.includes("Most popular destinations") && ov.includes("Mombasa"));
  await p.screenshot({ path: `${SHOTS}/admin-overview.png`, fullPage: true });
  await p.select('select[aria-label="Date range"]', "today");
  await sleep(1200);
  ok("Overview: date filter 'Today' reloads without error", !(await text(p)).includes("Couldn't load statistics"));
  await p.select('select[aria-label="Date range"]', "custom");
  ok("Overview: custom range reveals date inputs", !!(await p.$('input[aria-label="From"]')));

  // ================================================================ BOOKINGS
  await goto(p, "/admin/bookings");
  await waitText(p, "BKG-");
  const rows1 = await p.$$eval("tbody tr", (r) => r.length);
  ok("Bookings: first page shows 25 rows of 33", rows1 === 25 && (await text(p)).includes("1–25 of 33"));
  await clickBtn(p, "Next page", "body").catch(() => p.click('button[aria-label="Next page"]'));
  ok("Bookings: pagination → page 2 shows remaining 8", await waitText(p, "26–33 of 33") && (await p.waitForFunction(() => document.querySelectorAll("tbody tr").length === 8, { timeout: 6000 }).then(() => true).catch(() => false)), (await text(p)).match(/\d+–\d+ of \d+/)?.[0]);
  await p.click('button[aria-label="Previous page"]');
  const trk = small.tracking_number, bref = small.booking_reference;
  const search = await p.$('input[aria-label="Booking ref, tracking no., name, phone"]');
  await search.type(trk);
  await waitText(p, "1–1 of 1");
  ok("Bookings: search by tracking number", (await p.$$eval("tbody tr", (r) => r.length)) === 1 && (await text(p)).includes(bref));
  await search.click({ clickCount: 3 }); await search.type("alice admin"); await waitText(p, "1–1 of 1");
  ok("Bookings: search by customer name (case-insensitive)", (await text(p)).includes(bref));
  await search.click({ clickCount: 3 }); await search.type("0798765432"); await sleep(700);
  ok("Bookings: search by phone matches receiver phone", (await text(p)).includes("1–25 of 33"));
  await search.click({ clickCount: 3 }); await search.press("Backspace"); await sleep(600);
  await p.select('select[aria-label="Destination"]', destId("diani")); await waitText(p, "1–1 of 1");
  ok("Bookings: filter by destination (Diani)", (await text(p)).includes(big.booking_reference));
  await p.select('select[aria-label="Destination"]', ""); await sleep(500);
  await p.select('select[aria-label="Branch"]', branchId("TVT")); await waitText(p, "1–2 of 2");
  ok("Bookings: filter by branch (either end)", (await p.$$eval("tbody tr", (r) => r.length)) === 2);
  await p.select('select[aria-label="Branch"]', ""); await sleep(400);
  await p.select('select[aria-label="Payment status"]', "pending"); await sleep(600);
  await p.select('select[aria-label="Booking status"]', "confirmed"); await sleep(800);
  ok("Bookings: status filter with no matches shows empty state", await waitText(p, "No matching records"));
  await p.select('select[aria-label="Booking status"]', ""); await p.select('select[aria-label="Payment status"]', ""); await sleep(500);
  await p.click("thead th:nth-child(7) button"); await sleep(700);
  const sortedAsc = await p.$eval("thead th:nth-child(7)", (e) => e.getAttribute("aria-sort"));
  ok("Bookings: column sorting toggles aria-sort", sortedAsc === "descending" || sortedAsc === "ascending", sortedAsc);

  // --- CSV export
  await clickBtn(p, "Export CSV", "body");
  const csvFile = await waitDownload("mzedu-bookings", ".csv");
  ok("Bookings: CSV exported", !!csvFile);
  if (csvFile) {
    const csv = fs.readFileSync(csvFile, "utf8");
    ok("CSV: header + 33 data rows (all pages, not just visible)", csv.split("\r\n").filter(Boolean).length === 34 && csv.includes("Tracking number"), csv.split("\r\n").length);
    ok("CSV: formula injection neutralised (=HYPERLINK → '=HYPERLINK)", csv.includes(`"'=HYPERLINK`) || csv.includes("'=HYPERLINK"), csv.slice(0, 200));
  }

  // --- open detail sheet, approve flow
  await goto(p, `/admin/bookings?id=${small.booking_id ?? sql(`select id from bookings where booking_reference='${bref}'`)}`);
  ok("Bookings: deep link opens detail sheet", await waitText(p, "Books for admin test") && (await text(p)).includes("Pending Review"));
  await p.screenshot({ path: `${SHOTS}/admin-booking-sheet.png` });
  await clickBtn(p, "Approve", "body"); await sleep(300);
  await clickBtn(p, "Approve");
  await waitGone(p, "Approve this booking?");
  await sleep(800);
  ok("Booking approve: status confirmed in DB + tracking event + audit", sql(`select status from bookings where booking_reference='${bref}'`) === "confirmed"
    && sql(`select count(*) from tracking_events te join parcels p on p.id=te.parcel_id where p.tracking_number='${trk}'`) === "2"
    && Number(sql("select count(*) from audit_logs where action='booking_confirm'")) === 1);
  ok("Booking approve: sheet now shows Confirmed", (await text(p)).includes("Confirmed"));

  // edit
  await clickBtn(p, "Edit", "body");
  await fill(p, "Receiver email", "bob@example.com");
  await clickBtn(p, "Save changes");
  await sleep(900);
  ok("Booking edit: saved + audited with old/new", sql(`select receiver_email from bookings where booking_reference='${bref}'`) === "bob@example.com" && Number(sql("select count(*) from audit_logs where action='booking_edited'")) === 1);

  // record cash payment
  await clickBtn(p, "Record payment", "body");
  ok("Payment dialog warns to record only real payments", (await text(p)).includes("Only record a payment you have actually received"));
  await clickBtn(p, "Record as paid");
  await sleep(900);
  ok("Booking payment: recorded as paid in DB", sql(`select payment_status from bookings where booking_reference='${bref}'`) === "paid");

  // status update through UI
  await clickBtn(p, "Update status", "body");
  await pick(p, "New status", "Dispatched");
  await pick(p, "Branch", "Nairobi Head Office");
  await fill(p, "Note for the customer", "Left Nairobi on the 6am truck");
  await clickBtn(p, "Save update");
  await sleep(1000);
  ok("Status update via UI: parcel dispatched + history appended (3 events)", sql(`select current_status from parcels where tracking_number='${trk}'`) === "dispatched"
    && sql(`select count(*) from tracking_events te join parcels p on p.id=te.parcel_id where p.tracking_number='${trk}'`) === "3");
  const pub = await newPage(); await goto(pub, `/track?t=${trk}`);
  ok("Status update appears on PUBLIC tracking with note + staff first name", await waitText(pub, "Left Nairobi on the 6am truck") && (await text(pub)).includes("Sam") && (await text(pub)).includes("Dispatched"));
  await pub.close();
  ok("Notification queued for customer dispatch (sms, not marked sent)", sql(`select status from notifications where template='dispatched' and channel='sms' limit 1`) === "queued");

  // admin receipt PDFs
  await p.bringToFront();
  await clickBtn(p, "Receipt PDF", "body");
  const rpdf = await waitDownload(`Mzedu-Swift-Receipt-${bref}`);
  ok("Admin: receipt PDF downloads", !!rpdf);
  if (rpdf) { const t = pdfText(rpdf); ok("Admin receipt: shows PAID with method, no 'PAYMENT PENDING'", t.includes("TOTAL PAID") && t.includes("Cash at branch") && !t.includes("PAYMENT PENDING"), t.slice(0, 500)); }
  await clickBtn(p, "Parcel label", "body");
  const lpdf = await waitDownload(`Label-${trk}`);
  ok("Admin: parcel label PDF downloads", !!lpdf);
  if (lpdf) { const t = pdfText(lpdf); ok("Label: tracking no., receiver, destination, weight", t.includes(trk) && t.includes("Bob Receiver") && t.includes("Mombasa") && t.includes("3 KG"), t);
    execSync(`pdftoppm -png -r 70 -singlefile "${lpdf}" ${SHOTS}/label`);
    try { const qr = execSync(`python3 /tmp/e2e/qr.py ${SHOTS}/label.png`).toString().trim(); ok("Label QR encodes tracking URL", qr.endsWith(`/track?t=${trk}`), qr); } catch (e) { ok("Label QR encodes tracking URL", false, e); } }
  await clickBtn(p, "Delivery note", "body");
  const dpdf = await waitDownload(`Delivery-Note-${trk}`);
  ok("Admin: delivery note PDF downloads with signature fields", !!dpdf && pdfText(dpdf).includes("Signature"));
  const before = fs.readdirSync(DL).length;
  await clickBtn(p, "Regenerate receipt", "body"); await sleep(2500);
  ok("Admin: regenerate receipt stamps booking + audit", sql(`select receipt_regenerated_at is not null from bookings where booking_reference='${bref}'`) === "t" && Number(sql("select count(*) from audit_logs where action='receipt_regenerated'")) === 1);

  // tabs
  await clickTab(p, "Tracking");
  ok("Sheet: tracking tab shows full history", (await text(p)).includes("Booking Confirmed") && (await text(p)).includes("Booking Received"));
  await clickTab(p, "Activity");
  ok("Sheet: activity tab shows audit trail", (await text(p)).includes("booking confirm") && (await text(p)).includes("receipt regenerated"));

  // reject needs a reason; cancel works
  const other = (await book(200, { from: "NBO", to: "MSA" }));
  await goto(p, `/admin/bookings?id=${sql(`select id from bookings where booking_reference='${other.booking_reference}'`)}`);
  await waitText(p, other.booking_reference);
  await clickBtn(p, "Reject", "body"); await sleep(300);
  await clickBtn(p, "Reject booking");
  ok("Reject without reason is blocked", (await text(p)).includes("Enter a reason") && sql(`select status from bookings where booking_reference='${other.booking_reference}'`) === "pending_review");
  await field(p, "Reason (required").then((el) => el.type("Duplicate booking"));
  await clickBtn(p, "Reject booking"); await sleep(900);
  ok("Reject with reason: rejected, parcel cancelled, reason stored", sql(`select status||'|'||status_reason from bookings where booking_reference='${other.booking_reference}'`) === "rejected|Duplicate booking"
    && sql(`select current_status from parcels p join bookings b on b.id=p.booking_id where b.booking_reference='${other.booking_reference}'`) === "cancelled");
  const pub2 = await newPage(); await goto(pub2, `/track?t=${other.tracking_number}`);
  ok("Rejected booking shows Cancelled on public tracking", await waitText(pub2, "Cancelled")); await pub2.close(); await p.bringToFront();

  // custom quote
  await goto(p, `/admin/bookings?id=${sql(`select id from bookings where booking_reference='${big.booking_reference}'`)}`);
  await waitText(p, big.booking_reference);
  const approveDisabled = await p.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Approve")?.disabled);
  ok("Custom-quote booking: Approve disabled until a charge is set", approveDisabled === true && (await text(p)).includes("Custom quotation needed"));
  await clickBtn(p, "Set charge", "body"); await fill(p, "Charge (KSh)", "1800"); await clickBtn(p, "Set charge"); await sleep(900);
  ok("Custom charge saved; payment row created; audited", sql(`select delivery_charge||'|'||requires_custom_quote from bookings where booking_reference='${big.booking_reference}'`) === "1800.00|false"
    && sql(`select count(*) from payments p join bookings b on b.id=p.booking_id where b.booking_reference='${big.booking_reference}'`) === "1");

  // ================================================================ PARCELS
  await goto(p, "/admin/parcels");
  await waitText(p, "MZS-");
  ok("Parcels: tracking-number column + parcel status badges", (await text(p)).includes("Tracking no.") && (await text(p)).includes("Booking Received"));
  await p.select('select[aria-label="Parcel status"]', "dispatched"); await waitText(p, "1–1 of 1");
  ok("Parcels: filter by parcel status", (await text(p)).includes(trk));
  await goto(p, `/admin/parcels?q=${trk}`);
  await waitText(p, "1–1 of 1");
  ok("Parcels: ?q= search deep-link", (await p.$$eval("tbody tr", (r) => r.length)) === 1);
  await p.click("tbody tr"); await waitText(p, "Tracking (3)");
  ok("Parcels: row opens on the Tracking tab", (await text(p)).includes("Left Nairobi on the 6am truck"));
  // delivery attempt, then delivered, then closed-parcel rule
  await clickBtn(p, "Update status", "body"); await pick(p, "New status", "Delivery Attempted"); await fill(p, "Note for the customer", "Receiver not reachable"); await clickBtn(p, "Save update"); await sleep(900);
  ok("Record delivery attempt: counter incremented", sql(`select delivery_attempts from parcels where tracking_number='${trk}'`) === "1");
  await clickBtn(p, "Update status", "body"); await pick(p, "New status", "Delivered"); await clickBtn(p, "Save update"); await sleep(900);
  ok("Mark delivered: parcel delivered, booking completed, delivered_at set", sql(`select p.current_status||'|'||b.status||'|'||(p.delivered_at is not null) from parcels p join bookings b on b.id=p.booking_id where p.tracking_number='${trk}'`) === "delivered|completed|true");
  await waitText(p, "Correct status");
  const labels = await p.$$eval('[role="dialog"] button', (bs) => bs.map((b) => b.innerText.trim()));
  ok("Closed parcel: 'Update status' replaced by admin-only 'Correct status'", !labels.includes("Update status") && labels.includes("Correct status"));
  // global search
  await p.keyboard.press("Escape"); await sleep(400);
  const gs = await p.$('input[aria-label="Global search"]'); await gs.type(big.tracking_number); await gs.press("Enter");
  await p.waitForFunction(() => location.pathname === "/admin/parcels", { timeout: 8000 }).catch(() => {});
  ok("Global search: MZS number → Parcels page filtered", new URL(p.url()).pathname === "/admin/parcels" && await waitText(p, "1–1 of 1"));

  // ================================================================ NOTIFICATIONS
  await p.click('button[aria-label^="Notifications"]'); await sleep(500);
  const nt = await text(p);
  ok("Notifications bell lists new bookings + contact messages", nt.includes("New booking BKG-") );
  const unreadBefore = Number(sql("select count(*) from notifications where audience='admin' and read_at is null"));
  await clickBtn(p, "Mark all read", "body"); await sleep(800);
  ok("Mark all read persists in DB", unreadBefore > 0 && Number(sql("select count(*) from notifications where audience='admin' and read_at is null")) === 0);
  await p.keyboard.press("Escape");

  // ================================================================ CUSTOMERS
  await goto(p, "/admin/customers"); await waitText(p, "Alice Admin-Test");
  ok("Customers: list with booking counts + totals", (await text(p)).includes("Alice Admin-Test") && (await text(p)).includes("Total paid"));
  const cs = await p.$('input[aria-label="Name, phone or email"]'); await cs.type("alice"); await sleep(700);
  ok("Customers: search by name", (await p.$$eval("tbody tr", (r) => r.length)) === 1);
  await p.click("tbody tr"); await waitText(p, "Booking & parcel history");
  ok("Customer profile: booking history + payment history", (await text(p)).includes(bref) && (await text(p)).includes("Payment history") && (await text(p)).includes("KSh 250"));
  await p.click('[role="dialog"] input[type="checkbox"]'); await fill(p, "Reason", "Duplicate of another record"); await clickBtn(p, "Save", "top");
  await sleep(900);
  ok("Customer flagged with reason + audited", sql("select is_flagged||'|'||flag_reason from customers where full_name='Alice Admin-Test'") === "true|Duplicate of another record" && Number(sql("select count(*) from audit_logs where action='customer_updated'")) === 1);
  await p.keyboard.press("Escape");
  await clickBtn(p, "Export CSV", "body"); ok("Customers: CSV export", !!(await waitDownload("mzedu-customers", ".csv")));

  // ================================================================ PAYMENTS
  await goto(p, "/admin/payments"); await waitText(p, "Revenue received");
  const pt = await text(p);
  ok("Payments: totals reflect paid cash payment (KSh 250) and pending items", pt.includes("KSh 250") && pt.includes("Pending") && pt.includes("M-Pesa STK push") && pt.includes("Not configured"));
  await clickBtn(p, "Refund", "body"); await sleep(300);
  await clickBtn(p, "Record refund"); ok("Refund requires a reason", (await text(p)).includes("Enter a reason"));
  await field(p, "Reason (required)").then((el) => el.type("Customer cancelled")); await clickBtn(p, "Record refund"); await sleep(900);
  ok("Refund recorded: payment refunded, booking refunded, audited", sql(`select p.status||'|'||b.payment_status from payments p join bookings b on b.id=p.booking_id where b.booking_reference='${bref}' and p.status='refunded'`) === "refunded|refunded"
    && Number(sql("select count(*) from audit_logs where action='payment_refunded'")) === 1, sql("select string_agg(p.status||'/'||p.method||'/'||b.booking_reference, ' ; ') from payments p join bookings b on b.id=p.booking_id where p.status<>'pending'") + " | text:" + (await text(p)).slice(0, 200));
  await clickBtn(p, "Export CSV", "body"); ok("Payments: CSV export", !!(await waitDownload("mzedu-payments", ".csv")));

  // ================================================================ BRANCHES
  await goto(p, "/admin/branches"); await waitText(p, "Nairobi Head Office");
  ok("Branches: cards with real performance numbers", (await text(p)).includes("Booked") && (await text(p)).includes("staff assigned"));
  await clickBtn(p, "Add branch", "body");
  await fill(p, "Branch name", "Diani Beach"); await fill(p, "Code", "DNI"); await pick(p, "Town", "Diani"); await fill(p, "Physical address", "Diani Beach Road"); await fill(p, "Operating hours", "Mon–Sat 8am–6pm");
  await clickBtn(p, "Save"); await sleep(1000);
  ok("Branch created in DB", sql("select address||'|'||is_active from branches where code='DNI'") === "Diani Beach Road|true");
  const pubB = await newPage(); await goto(pubB, "/branches");
  ok("New branch appears on PUBLIC branches page automatically", await waitText(pubB, "Diani Beach") && (await text(pubB)).includes("Mon–Sat 8am–6pm"));
  await p.bringToFront();
  await p.evaluate(() => { const card = [...document.querySelectorAll("div")].find((d) => d.innerText.startsWith("Diani Beach") && d.querySelector("button")); [...card.querySelectorAll("button")].find((b) => b.innerText.trim() === "Deactivate").click(); });
  await sleep(1000);
  ok("Branch deactivated in DB", sql("select is_active from branches where code='DNI'") === "f");
  await pubB.reload({ waitUntil: "networkidle0" });
  ok("Deactivated branch disappears from public site", !(await text(pubB)).includes("Diani Beach")); await pubB.close(); await p.bringToFront();

  // ================================================================ ROUTES
  await goto(p, "/admin/routes"); await waitText(p, "Nairobi → Voi → Mombasa");
  ok("Routes: all routes with stops, estimates, performance", (await text(p)).includes("R4") || (await text(p)).includes("Voi → Bura"));
  await p.evaluate(() => { const sel = document.querySelector('select[aria-label="Status of Voi → Bura"]'); sel.value = "temporarily_unavailable"; sel.dispatchEvent(new Event("change", { bubbles: true })); });
  await p.select('select[aria-label="Status of Voi → Bura"]', "temporarily_unavailable"); await sleep(1000);
  ok("Route status change saved", sql("select status from routes where code='R4'") === "temporarily_unavailable");
  const pubR = await newPage(); await goto(pubR, "/routes"); ok("Route unavailability reflected on public Routes page", await waitText(pubR, "Temporarily unavailable"));
  const calcQ = await fetch(`${API}/rpc/calculate_quote`, { method: "POST", headers: { apikey: ANON, Authorization: `Bearer ${ANON}`, "content-type": "application/json" }, body: JSON.stringify({ p_origin: destId("voi"), p_destination: destId("bura"), p_weight: 2, p_value: 1000 }) }).then((r) => r.json());
  ok("Unavailable route can't be priced/booked", calcQ.error === "route_unavailable"); await pubR.close(); await p.bringToFront();
  await p.select('select[aria-label="Status of Voi → Bura"]', "active"); await sleep(800);
  await clickBtn(p, "Add route", "body");
  await fill(p, "Route name", "Mombasa → Ukunda Shuttle"); await fill(p, "Code", "R9"); await pick(p, "Departs from", "Mombasa"); await pick(p, "Arrives at", "Ukunda"); await fill(p, "Delivery estimate", "Next day");
  await clickBtn(p, "Save"); await sleep(1200);
  ok("Route created via transactional save_route (and stops/branches replaced)", sql("select estimated_delivery_text from routes where code='R9'") === "Next day");
  const q9 = await fetch(`${API}/rpc/calculate_quote`, { method: "POST", headers: { apikey: ANON, Authorization: `Bearer ${ANON}`, "content-type": "application/json" }, body: JSON.stringify({ p_origin: destId("mombasa"), p_destination: destId("ukunda"), p_weight: 2, p_value: 1000 }) }).then((r) => r.json());
  ok("New route immediately prices parcels (Mombasa→Ukunda = KSh 250)", q9.total === 250);
  await clickBtn(p, "Delete", "body").catch(() => {});
  await p.evaluate(() => { const card = [...document.querySelectorAll("div")].find((d) => d.innerText.startsWith("Mombasa → Ukunda Shuttle") && d.querySelector("button")); [...card.querySelectorAll("button")].find((b) => b.innerText.trim() === "Delete").click(); });
  await sleep(400); await clickBtn(p, "Delete route"); await sleep(1000);
  ok("Unused route can be deleted", sql("select count(*) from routes where code='R9'") === "0");
  await p.evaluate(() => { const card = [...document.querySelectorAll("div")].find((d) => d.innerText.startsWith("Nairobi → Voi → Mombasa") && d.querySelector("button")); [...card.querySelectorAll("button")].find((b) => b.innerText.trim() === "Delete").click(); });
  await sleep(400); await clickBtn(p, "Delete route"); await sleep(1200);
  ok("Route with bookings can't be deleted (told to deactivate)", sql("select count(*) from routes where code='R1'") === "1" && await waitText(p, "Deactivate it instead"));

  // ================================================================ PRICING
  await goto(p, "/admin/pricing"); await waitText(p, "Tier 1");
  ok("Pricing: both official tiers shown with strict limits", (await text(p)).includes("KSh 250") && (await text(p)).includes("KSh 300") && (await text(p)).includes("In effect"));
  await p.evaluate(() => { const r = [...document.querySelectorAll("tbody tr")].find((x) => x.innerText.includes("Tier 1")); [...r.querySelectorAll("button")].find((b) => b.innerText.includes("Edit")).click(); });
  await sleep(300); await fill(p, "Price (KSh)", "280"); await clickBtn(p, "Save"); await sleep(1000);
  const pubC = await newPage(); await goto(pubC, "/calculator");
  await pubC.select("#calc-origin", destId("nairobi")); await pubC.select("#calc-dest", destId("mombasa")); await pubC.type("#calc-w", "3"); await pubC.type("#calc-v", "3000"); await pubC.click('button[type="submit"]');
  ok("Pricing edit reflects IMMEDIATELY in public calculator (KSh 280)", await waitText(pubC, "KSh 280"));
  await pubC.close(); await p.bringToFront();
  ok("Pricing change audited", Number(sql("select count(*) from audit_logs where entity_type='pricing_rules' and action='update'")) >= 1);
  await p.evaluate(() => { const r = [...document.querySelectorAll("tbody tr")].find((x) => x.innerText.includes("Tier 1")); [...r.querySelectorAll("button")].find((b) => b.innerText.includes("Edit")).click(); });
  await sleep(300); await fill(p, "Price (KSh)", "250"); await clickBtn(p, "Save"); await sleep(800);
  // invalid input blocked
  await clickBtn(p, "Add tier", "body"); await fill(p, "Tier name", "Bad"); await clickBtn(p, "Save");
  ok("Pricing: invalid tier (no limits) blocked with message", (await text(p)).includes("Enter a name, positive limits and a price")); await p.keyboard.press("Escape"); await sleep(300);
  // special charge
  await clickBtn(p, "Add charge", "body"); await fill(p, "Code", "fragile"); await fill(p, "Name shown to customers", "Fragile handling"); await fill(p, "Amount (KSh)", "100");
  await p.click('[role="dialog"] input[type="checkbox"]'); await clickBtn(p, "Save"); await sleep(900);
  ok("Special charge created & switched on", sql("select amount||'|'||is_active from special_charges where code='fragile'") === "100.00|true");
  const pubK = await newPage(); await goto(pubK, "/book"); 
  ok("Active special charge offered as optional add-on in public booking form", await waitText(pubK, "Fragile handling") && (await text(pubK)).includes("+KSh 100")); await pubK.close(); await p.bringToFront();
  const withCharge = await fetch(`${API}/rpc/calculate_quote`, { method: "POST", headers: { apikey: ANON, Authorization: `Bearer ${ANON}`, "content-type": "application/json" }, body: JSON.stringify({ p_origin: destId("nairobi"), p_destination: destId("mombasa"), p_weight: 2, p_value: 1000, p_charge_codes: ["fragile"] }) }).then((r) => r.json());
  ok("Server adds the selected charge (250 + 100 = 350)", withCharge.total === 350);
  // price tester
  await p.evaluate(() => { const f = [...document.querySelectorAll("form")].find((x) => x.innerText.includes("Test pricing")); window.__f = f; });
  const tester = await p.evaluateHandle(() => window.__f);
  await (await tester.$('select[aria-label="From"]')).select(destId("nairobi")); await (await tester.$('select[aria-label="To"]')).select(destId("mombasa"));
  await (await tester.$('input[aria-label="Weight"]')).type("12"); await (await tester.$('input[aria-label="Value"]')).type("1000");
  await (await tester.$("button")).click(); await sleep(900);
  ok("Pricing tester reports custom quotation for 12 KG", (await text(p)).includes("Custom quotation (outside all tiers)"));

  // ================================================================ STAFF
  await goto(p, "/admin/staff"); await waitText(p, "Staff & roles");
  const st = await text(p);
  ok("Staff: lists staff with roles and branches", st.includes("Mary Mombasa") && st.includes("Staff · Mombasa") && st.includes("Super Admin") && st.includes("Finance"));
  ok("Staff: delete of last Super Admin role is refused by the database", await (async () => {
    await p.click('button[aria-label="Remove Super Admin role"]'); await sleep(300); await clickBtn(p, "Remove role"); return waitText(p, "At least one active Super Admin");
  })());
  await p.keyboard.press("Escape"); await sleep(300);
  await p.evaluate(() => { const row = [...document.querySelectorAll("div")].find((d) => d.innerText.startsWith("Tom Taveta") && d.querySelector("button")); [...row.querySelectorAll("button")].find((b) => b.innerText.trim() === "Deactivate").click(); });
  await sleep(300); await clickBtn(p, "Deactivate"); await sleep(1000);
  ok("Staff account deactivated", sql("select is_active from profiles where id='00000000-0000-0000-0000-00000000000c'") === "f");
  await clickBtn(p, "Invite staff", "body"); await fill(p, "Full name", "Zed Zulu"); await fill(p, "Email", "zed@example.com"); await clickBtn(p, "Save");
  ok("Invite uses the Edge Function (unavailable in local test → clear error, no partial user)", (await waitText(p, "Branch") ) && sql("select count(*) from profiles where email='zed@example.com'") === "0");
  await p.keyboard.press("Escape");

  // ================================================================ ROLE-BASED ACCESS
  await p.evaluate(() => { localStorage.clear(); }); 
  await login(p, "tvt.staff@test");
  ok("Deactivated staff can sign in but get 'deactivated' screen and no data", await waitText(p, "No staff access") && (await text(p)).includes("deactivated"));
  sql("update profiles set is_active=true where id='00000000-0000-0000-0000-00000000000c'");
  await login(p, "tvt.staff@test");
  await waitText(p, "Welcome back");
  ok("Branch staff nav limited to Overview/Bookings/Parcels", JSON.stringify(await navLabels(p)) === JSON.stringify(["Overview", "Bookings", "Parcels"]), (await navLabels(p)).join(","));
  const ovS = await text(p);
  ok("Branch staff overview hides revenue", !ovS.includes("Revenue received"));
  await goto(p, "/admin/bookings"); await waitText(p, "BKG-");
  ok("Taveta staff sees ONLY bookings touching Taveta (2 of 36)", (await text(p)).includes("1–2 of 2"), (await text(p)).slice(0, 200));
  await goto(p, "/admin/pricing");
  ok("Direct URL to Pricing denied for staff", await waitText(p, "You don't have access to this section"));
  await goto(p, "/admin/payments"); ok("Direct URL to Payments denied for staff", await waitText(p, "You don't have access to this section"));
  await goto(p, `/admin/bookings?id=${big.booking_id ?? sql(`select id from bookings where booking_reference='${big.booking_reference}'`)}`);
  ok("Staff opening another branch's booking by ID sees no data", await waitText(p, "exist or you"));
  const tvtJwt = await p.evaluate(() => JSON.parse(localStorage.getItem("mzedu-auth")).access_token);
  const apiTry = await fetch(`${API}/bookings?select=id`, { headers: { apikey: ANON, Authorization: `Bearer ${tvtJwt}` } }).then((r) => r.json());
  ok("Direct REST call as Taveta staff: bookings table returns only their branch rows (2)", apiTry.length === 2, JSON.stringify(apiTry).slice(0, 100));
  const priceWrite = await fetch(`${API}/pricing_rules?name=eq.Tier%201`, { method: "PATCH", headers: { apikey: ANON, Authorization: `Bearer ${tvtJwt}`, "content-type": "application/json", Prefer: "return=representation" }, body: JSON.stringify({ price: 1 }) }).then((r) => r.json());
  ok("Direct REST write to pricing by staff changes nothing", Array.isArray(priceWrite) && priceWrite.length === 0 && sql("select price from pricing_rules where name='Tier 1'") === "250.00");
  await goto(p, "/admin/bookings"); await waitText(p, "BKG-"); await p.click("tbody tr"); await waitText(p, "Update status").catch(() => {}); 
  const staffBtns = await p.$$eval('[role="dialog"] button', (bs) => bs.map((b) => b.innerText.trim()));
  ok("Staff booking sheet: can update status, cannot approve/cancel/edit", staffBtns.includes("Route & ETA") && !staffBtns.includes("Approve") && !staffBtns.includes("Cancel") && !staffBtns.includes("Edit"), staffBtns.join("|"));
  await p.keyboard.press("Escape");

  await login(p, "finance@test"); await waitText(p, "Welcome back");
  const fn = await navLabels(p);
  ok("Finance sees Payments + Customers, not network admin", fn.includes("Payments") && fn.includes("Customers") && !fn.includes("Pricing") && !fn.includes("Branches"), fn.join(","));
  ok("Finance overview shows revenue", (await text(p)).includes("Revenue received"));
  await goto(p, `/admin/bookings?id=${sql("select id from bookings where status='pending_review' and payment_status='pending' and not requires_custom_quote limit 1")}`); await waitText(p, "Record payment");
  const finBtns = await p.$$eval('[role="dialog"] button', (bs) => bs.map((b) => b.innerText.trim()));
  ok("Finance can record payment but not approve/cancel bookings", finBtns.includes("Record payment") && !finBtns.includes("Approve") && !finBtns.includes("Cancel"), finBtns.join("|"));
  await p.keyboard.press("Escape");

  await login(p, "admin@test"); await waitText(p, "Welcome back");
  const an = await navLabels(p);
  ok("Admin sees all operational modules", ["Bookings", "Pricing", "Branches", "Routes", "Staff & roles"].every((x) => an.includes(x)));
  await goto(p, "/admin/staff");
  await p.evaluate(() => { const row = [...document.querySelectorAll("div")].find((d) => d.innerText.startsWith("Sam Super") && d.querySelector("button")); [...row.querySelectorAll("button")].find((b) => b.innerText.trim() === "Deactivate")?.click(); }); await sleep(300);
  await clickBtn(p, "Deactivate").catch(() => {}); await sleep(900);
  ok("Admin cannot deactivate a Super Admin (database rule)", sql("select is_active from profiles where id='00000000-0000-0000-0000-00000000000a'") === "t");

  // ================================================================ MOBILE + SIGN OUT
  await login(p, "super@test"); await waitText(p, "Welcome back");
  await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  for (const path of ["/admin", "/admin/bookings", "/admin/parcels", "/admin/payments", "/admin/branches", "/admin/pricing", "/admin/staff"]) {
    await goto(p, path); await sleep(700);
    const over = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(`Mobile 390px ${path}: no page-level horizontal overflow`, over <= 1, `overflow=${over}`);
  }
  await goto(p, "/admin"); await p.screenshot({ path: `${SHOTS}/admin-mobile.png` });
  await p.click('button[aria-label="Toggle sidebar"]'); await sleep(500);
  ok("Mobile: sidebar opens as a drawer with navigation", (await text(p)).includes("Bookings") && (await text(p)).includes("Staff & roles"));
  await p.keyboard.press("Escape");
  await p.setViewport({ width: 1440, height: 900 });
  await goto(p, "/admin"); await p.waitForSelector('[aria-label="Account menu"]', { visible: true, timeout: 8000 });
  await p.click('[aria-label="Account menu"]'); await sleep(400);
  const so = await p.evaluateHandle(() => [...document.querySelectorAll('[role="menuitem"]')].find((e) => e.innerText.trim() === "Sign out")); await so.asElement().click();
  await p.waitForFunction(() => location.pathname === "/admin/login", { timeout: 8000 }).catch(() => {});
  ok("Sign out returns to login", new URL(p.url()).pathname === "/admin/login");
  await goto(p, "/admin/payments"); await p.waitForFunction(() => location.pathname === "/admin/login", { timeout: 8000 }).catch(() => {});
  ok("After sign out, protected pages redirect to login again", new URL(p.url()).pathname === "/admin/login");
  ok("No uncaught page errors", pageErrors.length === 0, pageErrors.slice(0, 4).join(" | "));
} catch (e) { await (await browser.pages()).at(-1)?.screenshot({ path: `${SHOTS}/admin-crash.png` }).catch(() => {}); ok("Admin test runner crashed", false, e.stack); console.log("PAGE ERRORS:", pageErrors.slice(0, 6)); }
finally {
  await browser.close();
  const f = results.filter((r) => !r.pass);
  console.log(`\n=== ${results.length - f.length} passed, ${f.length} failed ===`);
}
