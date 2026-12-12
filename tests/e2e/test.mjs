import chromium from "@sparticuz/chromium";
import puppeteer from "puppeteer-core";
import { execSync } from "node:child_process";
import fs from "node:fs";

const BASE = process.env.BASE;
const DL = "/tmp/e2e/downloads"; fs.rmSync(DL, { recursive: true, force: true }); fs.mkdirSync(DL, { recursive: true });
const SHOTS = "/tmp/e2e/shots"; fs.mkdirSync(SHOTS, { recursive: true });
const sql = (q) => execSync(`su postgres -c "psql -d mze2e -tAc \\"${q.replace(/"/g, '\\\\\\"')}\\""`).toString().trim();
const results = [];
const ok = (name, cond, detail = "") => { results.push({ name, pass: !!cond, detail }); console.log(`${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : "  — " + detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({ executablePath: await chromium.executablePath(), args: [...chromium.args, "--window-size=1366,900"], headless: true, defaultViewport: { width: 1366, height: 900 } });
const consoleErrors = [];
async function newPage(ctx = browser) {
  const p = await ctx.newPage();
  p.on("pageerror", (e) => consoleErrors.push(`${p.url()}: ${e.message}`));
  const cdp = await p.createCDPSession();
  await cdp.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: DL });
  return p;
}
const text = (p) => p.evaluate(() => document.body.innerText);
async function waitText(p, t, timeout = 15000) {
  await p.waitForFunction((t) => document.body.innerText.includes(t), { timeout }, t).catch(() => {});
  return (await text(p)).includes(t);
}
async function selectByText(p, sel, label) {
  const v = await p.$eval(sel, (el, label) => [...el.options].find((o) => o.textContent.trim() === label)?.value, label);
  if (!v) throw new Error(`option ${label} missing in ${sel}`);
  await p.select(sel, v);
}
async function typeInto(p, sel, val) { await p.click(sel, { count: 3 }); await p.type(sel, String(val)); }
async function waitDownload(prefix, timeout = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const f = fs.readdirSync(DL).find((x) => x.startsWith(prefix) && x.endsWith(".pdf"));
    if (f) { await sleep(500); return `${DL}/${f}`; }
    await sleep(300);
  }
  return null;
}
const pdfText = (f) => execSync(`pdftotext -layout "${f}" -`).toString();

try {
  // ---------------------------------------------------------------- HOME
  const p = await newPage();
  await p.goto(`${BASE}/`, { waitUntil: "networkidle0", timeout: 60000 });
  ok("Home: hero slider shows first DB slide", await waitText(p, "Your Parcels, Our Priority."));
  const dots = await p.$$('[role="tab"][aria-label^="Go to slide"]');
  ok("Home: 4 active slides with pagination dots", dots.length === 4, `dots=${dots.length}`);
  await p.screenshot({ path: `${SHOTS}/home-desktop.png` });
  ok("Home: slider auto-advances", await waitText(p, "Moving Goods. Connecting Destinations.", 10000));
  await p.click('[aria-label="Next slide"]');
  ok("Home: next arrow advances manually", await waitText(p, "Every Parcel Matters.", 4000));
  await sleep(8000);
  ok("Home: auto-advance pauses after user interaction", (await text(p)).includes("Every Parcel Matters."));
  await p.click('[aria-label="Go to slide 1: Your Parcels, Our Priority."]');
  ok("Home: pagination dot jumps to slide", await waitText(p, "Your Parcels, Our Priority.", 4000));
  const home = await text(p);
  ok("Home: popular destinations from DB (Diani, Mombasa)", home.includes("Diani") && home.includes("Mombasa"));
  ok("Home: services from DB", home.includes("Parcel Services") && home.includes("Booking Services"));
  ok("Home: FAQs from DB", home.includes("How much does delivery cost?"));
  ok("Home: unapproved testimonials NOT shown", !home.includes("Amina K."));
  ok("Home: no fabricated live-tracking card", !home.includes("MZS-2026-000245"));
  ok("Home: rates rendered from pricing_rules", home.includes("KSh 250") && home.includes("KSh 300"));

  // --------------------------------------------------- CALCULATOR (tiers)
  const c = await newPage();
  await c.goto(`${BASE}/calculator`, { waitUntil: "networkidle0" });
  await c.waitForSelector("#calc-origin option:nth-child(3)");
  async function calc(from, to, w, v) {
    await selectByText(c, "#calc-origin", from); await selectByText(c, "#calc-dest", to);
    await typeInto(c, "#calc-w", w); await typeInto(c, "#calc-v", v);
    const prev = await c.evaluate(() => (document.body.innerText.match(/Ref (QT-\d{4}-\d{6})/) || [])[1] ?? "");
    await c.click('button[type="submit"]');
    await c.waitForFunction((prev) => { const m = document.body.innerText.match(/Ref (QT-\d{4}-\d{6})/); return m && m[1] !== prev; }, { timeout: 15000 }, prev);
    await sleep(300);
    return text(c);
  }
  let t = await calc("Nairobi", "Mombasa", 3, 3000);
  ok("Calc: 3 KG / KSh 3,000 → KSh 250 (Tier 1)", t.includes("KSh 250") && t.includes("Tier 1"));
  t = await calc("Nairobi", "Mombasa", 4, 4500);
  ok("Calc: 4 KG / KSh 4,500 → KSh 250", /Estimated cost[\s\S]*KSh 250/i.test(t));
  t = await calc("Nairobi", "Mombasa", 6, 7000);
  ok("Calc: 6 KG / KSh 7,000 → KSh 300 (Tier 2)", /Estimated cost[\s\S]*KSh 300/i.test(t) && t.includes("Tier 2"));
  t = await calc("Nairobi", "Diani", 9, 9000);
  ok("Calc: 9 KG / KSh 9,000 Nairobi→Diani → KSh 300", /Estimated cost[\s\S]*KSh 300/i.test(t));
  t = await calc("Nairobi", "Mombasa", 12, 3000);
  ok("Calc: 12 KG → custom quotation message", t.includes("Your parcel requires a custom delivery quotation. Please contact Mzedu Swift."));
  ok("Calc: quotations persisted in DB", Number(sql("select count(*) from quotations")) >= 5);
  // validation
  await c.goto(`${BASE}/calculator`, { waitUntil: "networkidle0" });
  await c.click('button[type="submit"]');
  ok("Calc: client validation messages", await waitText(c, "Choose a pickup location", 3000));
  // PDF quotation
  t = await calc("Nairobi", "Mombasa", 3, 3000);
  const qref = (t.match(/QT-\d{4}-\d{6}/) || [])[0];
  await c.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "PDF").click());
  const qpdf = await waitDownload("Mzedu-Swift-Quotation");
  ok("Calc: quotation PDF downloaded", !!qpdf);
  if (qpdf) {
    const qt = pdfText(qpdf);
    ok("Quotation PDF content (ref, route, 250, validity, contact)", qt.includes(qref) && qt.includes("Nairobi") && qt.includes("Mombasa") && qt.includes("KSh 250") && qt.includes("Valid until") && qt.includes("0796 166024"), qt.slice(0, 400));
    execSync(`pdftoppm -png -r 60 -singlefile "${qpdf}" ${SHOTS}/quotation`);
  }
  // Book This Parcel hand-off
  await c.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.includes("Book This Parcel")).click());
  await c.waitForFunction(() => location.pathname === "/book", { timeout: 10000 });
  await c.waitForFunction(() => document.querySelector("#f-originBranch")?.value, { timeout: 10000 }).catch(() => {});
  const pre2 = await c.evaluate(() => {
    const g = (id) => document.getElementById(id); const st = (id) => g(id)?.selectedOptions?.[0]?.textContent;
    return { w: g("f-weight").value, v: g("f-value").value, ob: st("f-originBranch"), db: st("f-destinationBranch"), d: st("f-destination") };
  });
  ok("Book: prefilled from quotation", pre2.w === "3" && pre2.v === "3000" && pre2.ob === "Nairobi Head Office" && pre2.d === "Mombasa" && pre2.db === "Mombasa", JSON.stringify(pre2));
  ok("Book: live server price shown (KSh 250)", await waitText(c, "KSh 250"));

  // ------------------------------------------------------ FAILED BOOKING
  const before = Number(sql("select count(*) from bookings"));
  await typeInto(c, "#f-senderName", "Jane Wanjiru");
  await typeInto(c, "#f-senderPhone", "12345");
  await c.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.includes("Review booking")).click());
  ok("Book: invalid phone blocked client-side", await waitText(c, "Enter a valid Kenyan phone number", 3000));
  ok("Book: failed submission created no booking", Number(sql("select count(*) from bookings")) === before);

  // ----------------------------------------------------- SUCCESSFUL BOOKING
  await typeInto(c, "#f-senderPhone", "0712 345 678");
  await typeInto(c, "#f-senderEmail", "jane@example.com");
  await typeInto(c, "#f-pickupLocation", "Moi Avenue, Nairobi");
  await typeInto(c, "#f-receiverName", "Ali Hassan");
  await typeInto(c, "#f-receiverPhone", "0798765432");
  await typeInto(c, "#f-description", "Box of school books");
  await c.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.includes("Review booking")).click());
  ok("Book: review step shows summary", await waitText(c, "Review and confirm your booking.", 5000) && (await text(c)).includes("Ali Hassan"));
  await c.screenshot({ path: `${SHOTS}/book-review.png`, fullPage: true });
  await c.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.includes("Confirm booking")).click());
  await c.waitForFunction(() => location.pathname === "/receipt", { timeout: 20000 });
  const confirmed = await waitText(c, "Booking saved successfully.", 15000);
  const rt = await text(c);
  const trk = (rt.match(/MZS-\d{4}-\d{6}/) || [])[0];
  const bref = (rt.match(/BKG-\d{4}-\d{6}/) || [])[0];
  ok("Booking: confirmation page after real save", confirmed && !!trk && !!bref, rt.slice(0, 300));
  ok("Booking: saved in DB with server price 250 & pending payment",
    sql(`select delivery_charge||'|'||payment_status||'|'||status from bookings where booking_reference='${bref}'`) === "250.00|pending|pending_review");
  ok("Booking: tracking number unique in DB", sql(`select count(*) from parcels where tracking_number='${trk}'`) === "1");
  ok("Booking: confirmation shows PAYMENT PENDING (not PAID)", rt.includes("PAYMENT PENDING") && !/\bPAID\b/.test(rt.replace("PAYMENT PENDING", "")));
  ok("Booking: URL contains no receipt token", !c.url().includes("token"), c.url());
  await c.screenshot({ path: `${SHOTS}/receipt-page.png`, fullPage: true });

  // Receipt PDF
  await c.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.includes("Download PDF Receipt")).click());
  const rpdf = await waitDownload("Mzedu-Swift-Receipt");
  ok("Receipt: PDF downloaded", !!rpdf);
  if (rpdf) {
    const tx = pdfText(rpdf);
    const need = [bref, trk, "Jane Wanjiru", "+254712345678", "Ali Hassan", "+254798765432", "Box of school books", "3 KG", "KSh 3,000", "KSh 250", "M-Pesa", "PAYMENT PENDING", "Nairobi Head Office", "Mombasa"];
    const missing = need.filter((n) => !tx.includes(n));
    ok("Receipt PDF has booking/sender/receiver/parcel/payment details", !missing.length, `missing: ${missing.join(", ")}`);
    ok("Receipt PDF never says PAID for unpaid booking", !/TOTAL PAID/.test(tx));
    const imgs = execSync(`pdfimages -list "${rpdf}" | tail -n +3 | wc -l`).toString().trim();
    ok("Receipt PDF embeds logo + QR image", Number(imgs) >= 2, `images=${imgs}`);
    execSync(`pdftoppm -png -r 80 -singlefile "${rpdf}" ${SHOTS}/receipt-pdf`);
    // Decode the QR from the rendered page and check it points to tracking.
    try {
      const qr = execSync(`python3 /tmp/e2e/qr.py ${SHOTS}/receipt-pdf.png`).toString().trim();
      ok("Receipt QR encodes the parcel's tracking URL", qr.endsWith(`/track?t=${trk}`), qr);
    } catch (e) { ok("Receipt QR encodes the parcel's tracking URL", false, String(e).slice(0, 200)); }
  }
  // duplicate submission (back + resubmit same key isn't reachable after nav; verify server idempotency already covered)

  // ---------------------------------------------------------- TRACKING
  const tp = await newPage();
  await tp.goto(`${BASE}/track?t=MZS-2026-000000`, { waitUntil: "networkidle0" });
  ok("Track: invalid number → exact message", await waitText(tp, "We couldn't find a parcel with this tracking number. Please check the number and try again."));
  await tp.goto(`${BASE}/track?t=${trk}`, { waitUntil: "networkidle0" });
  ok("Track: real parcel shows Booking Received", await waitText(tp, "Booking Received"));
  const t1 = await text(tp);
  ok("Track: no sender/receiver personal data shown", !/Jane|Wanjiru|Ali Hassan|712345678|798765432/.test(t1));
  ok("Track: ETA not invented", t1.includes("Not yet scheduled"));
  // Staff update through the real API path as the Mombasa staff user (JWT → RLS → function)
  const staffJwt = execSync("node /tmp/e2e/jwt.mjs authenticated 00000000-0000-0000-0000-00000000000b").toString().trim();
  const pid = sql(`select id from parcels where tracking_number='${trk}'`);
  const upd = execSync(`curl -s -X POST localhost:54321/rest/v1/rpc/update_parcel_status -H "Authorization: Bearer ${staffJwt}" -H "Content-Type: application/json" -d '{"p_parcel":"${pid}","p_status":"arrived_at_destination","p_description":"Arrived at Mombasa branch","p_branch":"${sql("select id from branches where code='MSA'")}"}'`).toString();
  ok("Track: staff status update via API succeeds", upd.includes('"ok"'), upd);
  const otherJwt = execSync("node /tmp/e2e/jwt.mjs authenticated 00000000-0000-0000-0000-00000000000c").toString().trim();
  const deny = execSync(`curl -s -X POST localhost:54321/rest/v1/rpc/update_parcel_status -H "Authorization: Bearer ${otherJwt}" -H "Content-Type: application/json" -d '{"p_parcel":"${pid}","p_status":"delivered"}'`).toString();
  ok("Track: other-branch staff update rejected via API", /Not authorised/.test(deny), deny);
  const anonBookings = execSync(`curl -s localhost:54321/rest/v1/bookings -H "Authorization: Bearer ${process.env.ANON}"`).toString();
  ok("API: anon GET /bookings returns []", anonBookings.trim() === "[]", anonBookings.slice(0, 200));
  await tp.reload({ waitUntil: "networkidle0" });
  const t2 = await text(tp);
  ok("Track: timeline shows real update + history", t2.includes("Arrived at Destination Branch") && t2.includes("Arrived at Mombasa branch") && t2.includes("Booking Received") && t2.includes("Mary"));
  const lit = await tp.$$eval('[aria-label="Delivery progress"] li', (lis) => lis.filter((li) => li.firstElementChild.className.includes("bg-gradient-brand")).map((li) => li.innerText.trim()));
  ok("Track: progress bar lights only recorded stages (no implied Dispatched/In Transit)", JSON.stringify(lit) === JSON.stringify(["Booking Received", "Arrived at Destination"]), JSON.stringify(lit));
  await tp.screenshot({ path: `${SHOTS}/track.png`, fullPage: true });

  // ------------------------------------------- RECEIPT RETRIEVAL (new device)
  const rp = await newPage(); // a fresh tab has no sessionStorage token, like a new device
  await rp.goto(`${BASE}/receipt?ref=${bref}`, { waitUntil: "networkidle0" });
  ok("Retrieve: new device sees lookup form, not the receipt", await waitText(rp, "Retrieve receipt") && !(await text(rp)).includes("Jane Wanjiru"));
  await typeInto(rp, "#lk-phone", "0700000000");
  await rp.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.includes("Retrieve receipt")).click());
  ok("Retrieve: wrong phone refused", await waitText(rp, "couldn't find a booking matching"));
  await typeInto(rp, "#lk-phone", "0798765432");
  await rp.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.includes("Retrieve receipt")).click());
  ok("Retrieve: receiver phone unlocks receipt", await waitText(rp, "Jane Wanjiru"));
  await rp.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.includes("Download PDF Receipt")).click());
  ok("Retrieve: PDF downloadable again", !!(await waitDownload(`Mzedu-Swift-Receipt-${bref}`)));
  await rp.close();

  // ------------------------------------------------------------ CONTACT
  const cp = await newPage();
  await cp.goto(`${BASE}/contact`, { waitUntil: "networkidle0" });
  await typeInto(cp, "#c-name", "Peter Otieno");
  await typeInto(cp, "#c-phone", "0722000111");
  await typeInto(cp, "#c-msg", "Do you deliver to Kilifi?");
  await cp.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.includes("Send message")).click());
  ok("Contact: success shown after real insert", await waitText(cp, "Message received"));
  ok("Contact: saved in DB + admin notification", sql("select count(*) from contact_messages where name='Peter Otieno'") === "1" && sql("select count(*) from notifications where template='new_contact_message'") === "1");

  // ---------------------------------------------------- ALL PAGES / LINKS
  for (const path of ["/", "/about", "/services", "/routes", "/branches", "/book", "/track", "/calculator", "/contact", "/privacy", "/terms", "/receipt"]) {
    const r = await p.goto(`${BASE}${path}`, { waitUntil: "networkidle0" });
    const h1 = await p.$eval("h1", (e) => e.innerText).catch(() => "");
    ok(`Page ${path} → ${r.status()} with heading`, r.status() === 200 && h1.length > 0, `${r.status()} h1=${h1}`);
  }
  const rp2 = await text(p);
  await p.goto(`${BASE}/routes`, { waitUntil: "networkidle0" });
  const routesT = await text(p);
  ok("Routes: all 11 destinations listed from DB", ["Nairobi","Voi","Mwatate","Taveta","Wundanyi","Bura","Mombasa","Changamwe","Bamburi","Ukunda","Diani"].every((d) => routesT.includes(d)));
  ok("Routes: new coast routes have no invented ETA", routesT.includes("Ask us about delivery times"));
  // admin change reflects on public site
  sql("update routes set status='temporarily_unavailable' where code='R4'");
  await p.reload({ waitUntil: "networkidle0" });
  ok("Routes: admin status change reflects publicly", (await text(p)).includes("Temporarily unavailable"));
  sql("update routes set status='active' where code='R4'");
  const links = await p.$$eval("header a, footer a", (as) => [...new Set(as.map((a) => a.getAttribute("href")).filter((h) => h && h.startsWith("/")))]);
  const bad = [];
  for (const l of links) { const r = await fetch(`${BASE}${l}`); if (r.status !== 200) bad.push(`${l}:${r.status}`); }
  ok(`Nav: all ${links.length} header/footer links resolve`, !bad.length, bad.join(","));

  // ----------------------------------------------------------- MOBILE
  const m = await newPage();
  await m.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  for (const path of ["/", "/book", "/calculator", `/track?t=${trk}`, "/contact", "/routes"]) {
    await m.goto(`${BASE}${path}`, { waitUntil: "networkidle0" });
    await sleep(400);
    const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(`Mobile 390px ${path}: no horizontal overflow`, over <= 1, `overflow=${over}px`);
    if (path === "/" || path === "/book") await m.screenshot({ path: `${SHOTS}/mobile${path === "/" ? "-home" : "-book"}.png` });
  }
  await m.goto(`${BASE}/`, { waitUntil: "networkidle0" });
  await m.click('[aria-label="Open menu"]');
  ok("Mobile: menu opens with Track link", await waitText(m, "Track a Parcel", 3000));

  // ---------------------------------------------------------- ANALYTICS
  await sleep(1500);
  const ev = Object.fromEntries(sql("select event_name||'='||count(*) from site_analytics group by event_name").split("\n").filter(Boolean).map((x) => x.split("=")));
  ok("Analytics: page views, calculator, booking start/complete, quotation, tracking, contact recorded",
    ["page_view","calculator_used","booking_started","booking_completed","quotation_downloaded","tracking_search","contact_submitted"].every((k) => Number(ev[k]) > 0), JSON.stringify(ev));
  ok("Analytics: exactly one booking_completed", ev.booking_completed === "1", JSON.stringify(ev));
  ok("Analytics: no PII in stored properties", sql("select count(*) from site_analytics where properties::text ~* '(jane|0712|wanjiru|hassan)'") === "0");
  ok("No uncaught page errors", consoleErrors.length === 0, consoleErrors.slice(0, 5).join(" | "));
} catch (e) {
  ok("Test runner crashed", false, e.stack);
} finally {
  await browser.close();
  const f = results.filter((r) => !r.pass);
  console.log(`\n=== ${results.length - f.length} passed, ${f.length} failed ===`);
  fs.writeFileSync("/tmp/e2e/results.json", JSON.stringify(results, null, 1));
}
