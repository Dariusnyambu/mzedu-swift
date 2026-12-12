import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { CheckCircle2, Download, Printer, PackageSearch, Home, Smartphone, ShieldCheck, AlertTriangle, Clock } from "lucide-react";
import { toast } from "sonner";
import { SiteLayout } from "@/components/SiteLayout";
import { ErrorNote, Field, PageHero, Pill, Skeleton, Spinner, inputCls } from "@/components/site/ui";
import { rpc, supabase } from "@/lib/supabase";
import { useCompany, useSetting } from "@/lib/queries";
import { BOOKING_STATUS_LABEL, PAYMENT_METHOD_LABEL, PAYMENT_STATUS_LABEL, formatDateTime, formatKES, formatKg } from "@/lib/format";
import type { Receipt } from "@/lib/types";

type Search = { ref?: string; new?: boolean };

export const Route = createFileRoute("/receipt")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    ref: typeof s.ref === "string" ? s.ref.toUpperCase().slice(0, 40) : undefined,
    new: s.new === true || s.new === "true" ? true : undefined,
  }),
  head: () => ({ meta: [{ title: "Booking Receipt — Mzedu Swift" }, { name: "robots", content: "noindex" }] }),
  component: ReceiptPage,
});

type Lookup = { ok: boolean; error?: string; message?: string; receipt?: Receipt };

function ReceiptPage() {
  const { ref, new: isNew } = Route.useSearch();
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!ref);

  // The one-time token from booking lives only in this browser tab's session storage —
  // receipts are never reachable from a guessable public URL.
  useEffect(() => {
    if (!ref) { setLoading(false); return; }
    const t = sessionStorage.getItem(`mzs_receipt_${ref}`);
    if (!t) { setLoading(false); return; }
    setToken(t);
    rpc<Lookup>("get_receipt_by_token", { p_reference: ref, p_token: t })
      .then((r) => { if (r.ok && r.receipt) setReceipt(r.receipt); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [ref]);

  return (
    <SiteLayout>
      <PageHero eyebrow={receipt && isNew ? "Booking confirmed" : "Booking receipt"}
        title={receipt ? (isNew ? "Your parcel is booked." : `Receipt for ${receipt.booking_reference}`) : "Retrieve your booking receipt"} />
      <section className="container mx-auto px-4 py-12 max-w-4xl">
        {loading ? <Skeleton className="h-96" />
          : receipt ? <ReceiptView r={receipt} token={token} isNew={!!isNew} onRefresh={setReceipt} />
          : <LookupForm initialRef={ref} onFound={setReceipt} />}
      </section>
    </SiteLayout>
  );
}

function LookupForm({ initialRef, onFound }: { initialRef?: string; onFound: (r: Receipt) => void }) {
  const [refNo, setRef] = useState(initialRef ?? "");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    if (!refNo.trim() || !phone.trim()) { setErr("Enter the booking reference and a phone number."); return; }
    setBusy(true);
    try {
      const r = await rpc<Lookup>("lookup_receipt", { p_reference: refNo.trim(), p_phone: phone.trim() });
      if (r.ok && r.receipt) onFound(r.receipt); else setErr(r.message ?? "Booking not found.");
    } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  }
  return (
    <form onSubmit={submit} className="rounded-3xl border border-border bg-card p-6 md:p-8 max-w-xl mx-auto space-y-4">
      <div className="flex items-start gap-3">
        <ShieldCheck className="h-6 w-6 text-orange shrink-0" />
        <p className="text-sm text-muted-foreground">For your privacy, enter the booking reference from your receipt together with the <strong>sender&rsquo;s or receiver&rsquo;s phone number</strong>.</p>
      </div>
      <Field label="Booking reference" htmlFor="lk-ref"><input id="lk-ref" className={inputCls} value={refNo} onChange={(e) => setRef(e.target.value.toUpperCase())} placeholder="BKG-2026-123456" /></Field>
      <Field label="Phone number" htmlFor="lk-phone"><input id="lk-phone" type="tel" className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="07XX XXX XXX" /></Field>
      {err ? <ErrorNote>{err}</ErrorNote> : null}
      <button disabled={busy} className="w-full rounded-full bg-gradient-brand py-3.5 font-semibold text-white shadow-brand inline-flex items-center justify-center gap-2">
        {busy ? <Spinner /> : null} Retrieve receipt
      </button>
    </form>
  );
}

function ReceiptView({ r, token, isNew, onRefresh }: { r: Receipt; token: string | null; isNew: boolean; onRefresh: (r: Receipt) => void }) {
  const company = useCompany();
  const navigate = useNavigate();
  const payCfg = useSetting<{ mpesa_stk_enabled: boolean }>("payment_config", { mpesa_stk_enabled: false }).value;
  const [busy, setBusy] = useState<"download" | "print" | "pay" | null>(null);
  const [payPhone, setPayPhone] = useState(r.sender.phone);
  const closed = r.status === "cancelled" || r.status === "rejected";
  const canPayOnline = !closed && token && payCfg.mpesa_stk_enabled && r.payment_method === "mpesa" && r.payment_status === "pending" && !r.requires_custom_quote;

  async function pdf(kind: "download" | "print") {
    setBusy(kind);
    try {
      const m = await import("@/lib/pdf");
      await (kind === "download" ? m.downloadReceipt : m.printReceipt)(r, company);
    } catch { toast.error("Couldn't create the PDF. Please try again."); } finally { setBusy(null); }
  }

  async function payNow() {
    setBusy("pay");
    try {
      const { data, error } = await supabase.functions.invoke("mpesa-stk-push", { body: { booking_reference: r.booking_reference, receipt_token: token, phone: payPhone } });
      if (error || !data?.ok) throw new Error(data?.message ?? "Couldn't start the M-Pesa payment.");
      toast.success(data.message);
      // Poll for the verified callback (never assume success from the button press).
      for (let i = 0; i < 12; i++) {
        await new Promise((res) => setTimeout(res, 5000));
        const x = await rpc<Lookup>("get_receipt_by_token", { p_reference: r.booking_reference, p_token: token });
        if (x.receipt && x.receipt.payment_status !== "pending") { onRefresh(x.receipt); toast.success(PAYMENT_STATUS_LABEL[x.receipt.payment_status]); break; }
      }
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  }

  const tone = closed ? "danger" : r.payment_status === "paid" ? "success" : r.payment_status === "pending" ? "warning" : "danger";
  return (
    <div className="space-y-6">
      {isNew && !closed ? (
        <div className="rounded-3xl bg-emerald-50 border border-emerald-200 p-5 flex gap-3 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100 dark:border-emerald-800">
          <CheckCircle2 className="h-6 w-6 shrink-0" />
          <div><div className="font-bold">Booking saved successfully.</div><p className="text-sm">Download your receipt now — you&rsquo;ll need the booking reference when you drop off the parcel.</p></div>
        </div>
      ) : null}

      <div className="rounded-3xl border border-border bg-card overflow-hidden shadow-soft">
        <div className="bg-gradient-navy text-white p-6 md:p-8 grid sm:grid-cols-3 gap-6">
          <div><div className="text-xs uppercase tracking-wider text-white/60">Tracking number</div><div className="font-display text-2xl font-extrabold text-orange break-all">{r.tracking_number}</div></div>
          <div><div className="text-xs uppercase tracking-wider text-white/60">Booking reference</div><div className="font-bold text-lg">{r.booking_reference}</div><div className="text-xs text-white/60">Receipt {r.receipt_number}</div></div>
          <div className="sm:text-right"><div className="text-xs uppercase tracking-wider text-white/60">{r.payment_status === "paid" ? "Total paid" : "Amount payable"}</div>
            <div className="font-display text-2xl font-extrabold">{r.requires_custom_quote ? "To be confirmed" : formatKES(r.delivery_charge)}</div>
            <div className="mt-1"><Pill tone={tone}>{closed ? BOOKING_STATUS_LABEL[r.status] : PAYMENT_STATUS_LABEL[r.payment_status].toUpperCase()}</Pill></div></div>
        </div>
        <div className="p-6 md:p-8 grid md:grid-cols-3 gap-6 text-sm">
          <Block title="Sender" rows={[["Name", r.sender.name], ["Phone", r.sender.phone], ["Pickup", r.sender.pickup_location], ["Branch", r.sender.branch]]} />
          <Block title="Receiver" rows={[["Name", r.receiver.name], ["Phone", r.receiver.phone], ["Destination", r.receiver.destination], ["Branch", r.receiver.branch]]} />
          <Block title="Parcel" rows={[["Contents", r.parcel.description], ["Weight", formatKg(r.parcel.weight_kg)], ["Declared value", formatKES(r.parcel.declared_value)], ["Packages", String(r.parcel.number_of_packages)]]} />
        </div>
        <div className="px-6 md:px-8 pb-6 md:pb-8 grid sm:grid-cols-4 gap-4 text-sm border-t border-border pt-5">
          <Kv k="Booked" v={formatDateTime(r.created_at)} />
          <Kv k="Booking status" v={BOOKING_STATUS_LABEL[r.status]} />
          <Kv k="Payment method" v={PAYMENT_METHOD_LABEL[r.payment_method]} />
          <Kv k="Transaction ref." v={r.payment_reference ?? "—"} />
        </div>
      </div>

      {r.requires_custom_quote && !closed ? (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 flex gap-2 dark:bg-amber-950/40 dark:text-amber-100"><AlertTriangle className="h-5 w-5 shrink-0" />
          Your parcel needs a custom delivery quotation. We&rsquo;ll contact you with the price before processing — nothing is charged until you agree.</div>
      ) : r.payment_status === "pending" && !closed ? (
        <div className="rounded-2xl border border-border bg-card p-5 text-sm">
          <div className="flex items-center gap-2 font-bold text-navy dark:text-white"><Clock className="h-4 w-4 text-orange" /> Payment pending</div>
          {canPayOnline ? (
            <div className="mt-3 flex flex-col sm:flex-row gap-3">
              <input aria-label="M-Pesa phone number" className={inputCls + " sm:max-w-xs"} value={payPhone} onChange={(e) => setPayPhone(e.target.value)} />
              <button onClick={payNow} disabled={!!busy} className="rounded-full bg-[#1f9d3a] px-6 py-2.5 font-semibold text-white inline-flex items-center justify-center gap-2">
                {busy === "pay" ? <Spinner /> : <Smartphone className="h-4 w-4" />} Pay {formatKES(r.delivery_charge)} with M-Pesa</button>
            </div>
          ) : (
            <p className="mt-2 text-muted-foreground">Pay {formatKES(r.delivery_charge)} {r.payment_method === "cash" ? "in cash" : "by M-Pesa"} at {r.sender.branch} when you drop off the parcel. Your receipt will update once payment is recorded.</p>
          )}
        </div>
      ) : null}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <button onClick={() => pdf("download")} disabled={!!busy} className="rounded-2xl bg-gradient-brand text-white py-3.5 font-semibold shadow-brand inline-flex items-center justify-center gap-2">
          {busy === "download" ? <Spinner /> : <Download className="h-4 w-4" />} Download PDF Receipt</button>
        <button onClick={() => pdf("print")} disabled={!!busy} className="rounded-2xl border border-border bg-card py-3.5 font-semibold inline-flex items-center justify-center gap-2">
          {busy === "print" ? <Spinner /> : <Printer className="h-4 w-4" />} Print Receipt</button>
        <button onClick={() => navigate({ to: "/track", search: { t: r.tracking_number } })} className="rounded-2xl border border-border bg-card py-3.5 font-semibold inline-flex items-center justify-center gap-2">
          <PackageSearch className="h-4 w-4" /> Track This Parcel</button>
        <Link to="/" className="rounded-2xl border border-border bg-card py-3.5 font-semibold inline-flex items-center justify-center gap-2"><Home className="h-4 w-4" /> Return Home</Link>
      </div>
      <p className="text-xs text-muted-foreground text-center">Lost this page? Retrieve your receipt any time from <Link to="/receipt" className="text-orange underline">Retrieve a Receipt</Link> with your booking reference and phone number.</p>
    </div>
  );
}

function Block({ title, rows }: { title: string; rows: [string, string][] }) {
  return (
    <div>
      <div className="text-xs font-semibold uppercase tracking-wider text-orange mb-2">{title}</div>
      <dl className="space-y-1.5">{rows.map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="text-muted-foreground">{k}</dt><dd className="font-medium text-right break-words">{v}</dd></div>)}</dl>
    </div>
  );
}
const Kv = ({ k, v }: { k: string; v: string }) => <div><div className="text-xs text-muted-foreground">{k}</div><div className="font-semibold">{v}</div></div>;
