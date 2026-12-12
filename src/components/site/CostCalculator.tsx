import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { Calculator, Download, Printer, Share2, ArrowRight, Info, CheckCircle2, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { rpc } from "@/lib/supabase";
import { useCompany, useDestinations, usePricing } from "@/lib/queries";
import { formatDate, formatKES, formatKg, waHref } from "@/lib/format";
import { trackEvent } from "@/lib/analytics";
import type { Quote } from "@/lib/types";
import { Field, ErrorNote, NotConnectedNotice, Spinner, inputCls } from "./ui";
import { cn } from "@/lib/utils";

const schema = z.object({
  origin: z.string().uuid("Choose a pickup location"),
  destination: z.string().uuid("Choose a destination"),
  weight: z.coerce.number({ invalid_type_error: "Enter the weight" }).gt(0, "Weight must be more than 0 KG").max(10000, "Too heavy for online quoting"),
  value: z.coerce.number({ invalid_type_error: "Enter the declared value" }).min(0, "Value can't be negative"),
  description: z.string().trim().max(500).optional(),
  length: z.coerce.number().min(0).optional(), width: z.coerce.number().min(0).optional(), height: z.coerce.number().min(0).optional(),
}).refine((v) => v.origin !== v.destination, { path: ["destination"], message: "Destination must differ from pickup" });

type Form = Record<"origin" | "destination" | "weight" | "value" | "description" | "length" | "width" | "height", string>;
const EMPTY: Form = { origin: "", destination: "", weight: "", value: "", description: "", length: "", width: "", height: "" };

export function CostCalculator({ variant = "full" }: { variant?: "full" | "compact" }) {
  const { data: destinations = [], isLoading } = useDestinations();
  const { data: tiers = [] } = usePricing();
  const company = useCompany();
  const navigate = useNavigate();
  const [form, setForm] = useState<Form>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [quote, setQuote] = useState<Quote | null>(null);
  const [busy, setBusy] = useState(false);
  const [pdfBusy, setPdfBusy] = useState<"download" | "print" | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const set = (k: keyof Form, v: string) => { setForm((f) => ({ ...f, [k]: v })); setErrors((e) => ({ ...e, [k]: undefined })); };

  async function calculate(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);
    const parsed = schema.safeParse(form);
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [i.path[0], i.message])));
      return;
    }
    const v = parsed.data;
    const dims = v.length || v.width || v.height ? { length_cm: v.length, width_cm: v.width, height_cm: v.height } : null;
    setBusy(true);
    try {
      const q = await rpc<Quote>("create_quotation", {
        p_origin: v.origin, p_destination: v.destination, p_weight: v.weight, p_value: v.value,
        p_description: v.description || null, p_dimensions: dims,
      });
      if (!q.ok) { setServerError(q.message ?? "We couldn't calculate this delivery."); setQuote(null); return; }
      setQuote(q);
      trackEvent("calculator_used", { origin: q.origin?.name ?? "", destination: q.destination?.name ?? "", quotable: !!q.quotable });
    } catch (err) {
      setServerError((err as Error).message);
    } finally { setBusy(false); }
  }

  async function pdf(kind: "download" | "print") {
    if (!quote) return;
    setPdfBusy(kind);
    try {
      const m = await import("@/lib/pdf");
      await (kind === "download" ? m.downloadQuotation : m.printQuotation)(quote, company, form.description);
      if (kind === "download") trackEvent("quotation_downloaded", { destination: quote.destination?.name ?? "" });
    } catch { toast.error("Couldn't create the PDF. Please try again."); }
    finally { setPdfBusy(null); }
  }

  async function share() {
    if (!quote) return;
    const text = `Mzedu Swift quotation ${quote.reference}: ${quote.origin?.name} to ${quote.destination?.name}, ${formatKg(quote.weight_kg)} — ${quote.quotable ? formatKES(quote.total) : "custom quotation required"}.`;
    const url = `${location.origin}/calculator`;
    try {
      if (navigator.share) await navigator.share({ title: "Mzedu Swift quotation", text, url });
      else { await navigator.clipboard.writeText(`${text} ${url}`); toast.success("Quotation details copied"); }
    } catch { /* user cancelled */ }
  }

  function book() {
    if (!quote) return;
    trackEvent("click_book_parcel", { source: "calculator" });
    navigate({ to: "/book", search: {
      origin: form.origin, destination: form.destination, weight: form.weight, value: form.value,
      description: form.description || undefined, quote: quote.reference,
    } });
  }

  const compact = variant === "compact";
  return (
    <div className={cn("grid gap-6", !compact && "lg:grid-cols-5")}>
      <form onSubmit={calculate} noValidate className={cn("rounded-3xl border border-border bg-card p-6 md:p-8 shadow-soft", !compact && "lg:col-span-3")}>
        <div className="flex items-center gap-3 mb-6">
          <div className="h-11 w-11 rounded-xl bg-gradient-brand text-white flex items-center justify-center shadow-brand"><Calculator className="h-5 w-5" /></div>
          <div>
            <h2 className="text-xl font-bold text-navy dark:text-white">Delivery cost calculator</h2>
            <p className="text-sm text-muted-foreground">Prices are calculated by our system using current rates.</p>
          </div>
        </div>
        <div className="mb-5"><NotConnectedNotice /></div>
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Pickup location" error={errors.origin} htmlFor="calc-origin">
            <select id="calc-origin" className={inputCls} value={form.origin} onChange={(e) => set("origin", e.target.value)} aria-invalid={!!errors.origin} disabled={isLoading}>
              <option value="">{isLoading ? "Loading…" : "Select pickup"}</option>
              {destinations.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </Field>
          <Field label="Destination" error={errors.destination} htmlFor="calc-dest">
            <select id="calc-dest" className={inputCls} value={form.destination} onChange={(e) => set("destination", e.target.value)} aria-invalid={!!errors.destination} disabled={isLoading}>
              <option value="">{isLoading ? "Loading…" : "Select destination"}</option>
              {destinations.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </Field>
          <Field label="Parcel weight (KG)" error={errors.weight} htmlFor="calc-w">
            <input id="calc-w" inputMode="decimal" type="number" min="0" step="0.1" placeholder="e.g. 3" className={inputCls}
              value={form.weight} onChange={(e) => set("weight", e.target.value)} aria-invalid={!!errors.weight} />
          </Field>
          <Field label="Declared goods value (KSh)" error={errors.value} htmlFor="calc-v">
            <input id="calc-v" inputMode="numeric" type="number" min="0" step="1" placeholder="e.g. 3000" className={inputCls}
              value={form.value} onChange={(e) => set("value", e.target.value)} aria-invalid={!!errors.value} />
          </Field>
          {!compact ? (
            <>
              <Field label="Parcel description" className="sm:col-span-2" htmlFor="calc-d" hint="Optional — e.g. clothes, documents, phone accessories">
                <input id="calc-d" maxLength={500} className={inputCls} value={form.description} onChange={(e) => set("description", e.target.value)} />
              </Field>
              <Field label="Dimensions (cm, optional)" className="sm:col-span-2">
                <div className="grid grid-cols-3 gap-2">
                  {(["length", "width", "height"] as const).map((k) => (
                    <input key={k} aria-label={`${k} in cm`} type="number" min="0" placeholder={k[0].toUpperCase() + k.slice(1)}
                      className={inputCls} value={form[k]} onChange={(e) => set(k, e.target.value)} />
                  ))}
                </div>
              </Field>
            </>
          ) : null}
        </div>
        {serverError ? <div className="mt-4"><ErrorNote>{serverError}</ErrorNote></div> : null}
        <button type="submit" disabled={busy}
          className="mt-6 w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-full bg-gradient-brand px-7 py-3.5 font-semibold text-white shadow-brand disabled:opacity-70">
          {busy ? <Spinner /> : <Calculator className="h-4 w-4" />} {busy ? "Calculating…" : "Calculate Cost"}
        </button>
      </form>

      <div className={cn(!compact && "lg:col-span-2")} aria-live="polite">
        {quote ? (
          <div className="rounded-3xl bg-gradient-navy text-white p-6 md:p-8 shadow-soft h-full flex flex-col">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs uppercase tracking-[0.2em] text-orange font-semibold">{quote.quotable ? "Estimated cost" : "Custom quotation"}</div>
              <div className="text-xs text-white/60">Ref {quote.reference}</div>
            </div>
            {quote.quotable ? (
              <>
                <div className="font-display text-5xl font-extrabold mt-2">{formatKES(quote.total)}</div>
                <div className="mt-2 inline-flex items-center gap-1.5 text-sm text-white/80"><CheckCircle2 className="h-4 w-4 text-orange" /> {quote.tier?.name}: under {formatKg(quote.tier?.max_weight_kg)} and under {formatKES(quote.tier?.max_declared_value)}</div>
              </>
            ) : (
              <p className="mt-3 text-lg font-semibold">Your parcel requires a custom delivery quotation. Please contact Mzedu Swift.</p>
            )}
            <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-3 text-sm border-t border-white/15 pt-5">
              <div><dt className="text-white/60">From</dt><dd className="font-semibold">{quote.origin?.name}</dd></div>
              <div><dt className="text-white/60">To</dt><dd className="font-semibold">{quote.destination?.name}</dd></div>
              <div><dt className="text-white/60">Weight</dt><dd className="font-semibold">{formatKg(quote.weight_kg)}</dd></div>
              <div><dt className="text-white/60">Declared value</dt><dd className="font-semibold">{formatKES(quote.declared_value)}</dd></div>
              {quote.route?.estimated_delivery_text ? <div className="col-span-2"><dt className="text-white/60">Typical delivery time</dt><dd className="font-semibold">{quote.route.estimated_delivery_text}</dd></div> : null}
              <div className="col-span-2"><dt className="text-white/60">Valid until</dt><dd className="font-semibold">{formatDate(quote.valid_until)}</dd></div>
            </dl>
            <p className="mt-4 text-xs text-white/60 flex gap-1.5"><Info className="h-3.5 w-3.5 shrink-0 mt-0.5" /> A quotation is an estimate, not a booking.</p>
            <div className="mt-auto pt-6 grid grid-cols-3 gap-2">
              <button onClick={() => pdf("download")} disabled={!!pdfBusy} className="rounded-xl bg-white/10 hover:bg-white/15 py-2.5 text-xs font-semibold inline-flex flex-col items-center gap-1">
                {pdfBusy === "download" ? <Spinner /> : <Download className="h-4 w-4" />} PDF
              </button>
              <button onClick={() => pdf("print")} disabled={!!pdfBusy} className="rounded-xl bg-white/10 hover:bg-white/15 py-2.5 text-xs font-semibold inline-flex flex-col items-center gap-1">
                {pdfBusy === "print" ? <Spinner /> : <Printer className="h-4 w-4" />} Print
              </button>
              <button onClick={share} className="rounded-xl bg-white/10 hover:bg-white/15 py-2.5 text-xs font-semibold inline-flex flex-col items-center gap-1">
                <Share2 className="h-4 w-4" /> Share
              </button>
            </div>
            {quote.quotable ? (
              <button onClick={book} className="mt-3 w-full rounded-full bg-gradient-brand py-3.5 font-semibold shadow-brand inline-flex items-center justify-center gap-2">
                Book This Parcel <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <a href={waHref(company.whatsapp, `Hello Mzedu Swift, I need a custom quotation (ref ${quote.reference}).`)} target="_blank" rel="noreferrer"
                onClick={() => trackEvent("click_whatsapp", { source: "calculator" })}
                className="mt-3 w-full rounded-full bg-[#25D366] py-3.5 font-semibold inline-flex items-center justify-center gap-2">
                <MessageCircle className="h-4 w-4" /> Request a quote on WhatsApp
              </a>
            )}
          </div>
        ) : (
          <div className="rounded-3xl border border-dashed border-border p-6 md:p-8 h-full">
            <h3 className="font-bold text-navy dark:text-white">Current delivery rates</h3>
            <p className="text-sm text-muted-foreground mt-1">Both the weight and the declared value must be within a tier.</p>
            <ul className="mt-5 space-y-3">
              {tiers.map((t) => (
                <li key={t.id} className="rounded-2xl bg-muted/60 p-4 flex items-center justify-between gap-3">
                  <div className="text-sm"><div className="font-semibold text-navy dark:text-white">{t.name}</div>
                    <div className="text-muted-foreground">Under {formatKg(t.max_weight_kg)} · under {formatKES(t.max_declared_value)}</div></div>
                  <div className="font-display text-xl font-extrabold text-orange">{formatKES(t.price)}</div>
                </li>
              ))}
              <li className="rounded-2xl bg-muted/60 p-4 text-sm text-muted-foreground">Larger or higher-value parcels get a custom quotation.</li>
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
