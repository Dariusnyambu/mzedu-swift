import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { ArrowLeft, ArrowRight, CheckCircle2, Package, User, MapPin, Wallet, Info, PencilLine } from "lucide-react";
import { SiteLayout } from "@/components/SiteLayout";
import { ErrorNote, Field, NotConnectedNotice, PageHero, Spinner, inputCls } from "@/components/site/ui";
import { useBranches, useDestinations, useSetting } from "@/lib/queries";
import { rpc, supabase, supabaseConfigured } from "@/lib/supabase";
import { formatKES, formatKg, PAYMENT_METHOD_LABEL } from "@/lib/format";
import { trackEvent } from "@/lib/analytics";
import type { BookingResult, PaymentMethod, Quote } from "@/lib/types";
import { cn } from "@/lib/utils";

type Search = { origin?: string; destination?: string; weight?: string; value?: string; description?: string; quote?: string };
const str = (v: unknown) => (typeof v === "string" && v.length < 600 ? v : typeof v === "number" ? String(v) : undefined);

export const Route = createFileRoute("/book")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    origin: str(s.origin), destination: str(s.destination), weight: str(s.weight), value: str(s.value),
    description: str(s.description), quote: str(s.quote),
  }),
  head: () => ({ meta: [
    { title: "Book a Parcel — Mzedu Swift" },
    { name: "description", content: "Book your parcel online in minutes. Instant pricing, booking receipt and tracking number." },
  ] }),
  component: BookPage,
});

const KE_PHONE = /^(?:\+?254|0)?[17]\d{8}$/;
const phone = z.string().transform((v) => v.replace(/[\s-]/g, "")).refine((v) => KE_PHONE.test(v), "Enter a valid Kenyan phone number");
const optEmail = z.string().trim().refine((v) => v === "" || z.string().email().safeParse(v).success, "Enter a valid email or leave it blank");

const schema = z.object({
  senderName: z.string().trim().min(2, "Enter the sender's full name").max(120),
  senderPhone: phone, senderEmail: optEmail,
  pickupLocation: z.string().trim().min(2, "Enter the pickup location").max(200),
  originBranch: z.string().uuid("Choose a pickup branch"),
  receiverName: z.string().trim().min(2, "Enter the receiver's full name").max(120),
  receiverPhone: phone, receiverEmail: optEmail,
  destination: z.string().uuid("Choose a destination"),
  destinationBranch: z.string().uuid("Choose a delivery branch"),
  deliveryAddress: z.string().trim().max(300),
  description: z.string().trim().min(3, "Describe the parcel contents").max(500),
  weight: z.coerce.number({ invalid_type_error: "Enter the weight" }).gt(0, "Weight must be more than 0 KG").max(10000),
  value: z.coerce.number({ invalid_type_error: "Enter the declared value" }).min(0, "Value can't be negative"),
  packages: z.coerce.number().int("Whole number").min(1, "At least 1").max(500),
  instructions: z.string().trim().max(500),
  paymentMethod: z.enum(["mpesa", "cash", "card"], { errorMap: () => ({ message: "Choose a payment method" }) }),
}).refine((v) => v.originBranch !== v.destinationBranch, { path: ["destinationBranch"], message: "Delivery branch must differ from the pickup branch" });

type FormState = Record<keyof z.input<typeof schema>, string>;
type Errors = Partial<Record<keyof FormState, string>>;

// Maps server field keys (create_booking) to form keys.
const SERVER_FIELD: Record<string, keyof FormState> = {
  "sender.name": "senderName", "sender.phone": "senderPhone", "sender.email": "senderEmail", "sender.pickup_location": "pickupLocation",
  "sender.origin_branch_id": "originBranch", "receiver.name": "receiverName", "receiver.phone": "receiverPhone", "receiver.email": "receiverEmail",
  "receiver.destination_id": "destination", "receiver.destination_branch_id": "destinationBranch", "parcel.description": "description",
  "parcel.weight_kg": "weight", "parcel.declared_value": "value", "parcel.number_of_packages": "packages", payment_method: "paymentMethod",
};

function BookPage() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const { data: branches = [] } = useBranches();
  const { data: destinations = [] } = useDestinations();
  const payCfg = useSetting<{ card_enabled: boolean; mpesa_stk_enabled: boolean }>("payment_config", { card_enabled: false, mpesa_stk_enabled: false }).value;

  const [f, setF] = useState<FormState>({
    senderName: "", senderPhone: "", senderEmail: "", pickupLocation: "", originBranch: "",
    receiverName: "", receiverPhone: "", receiverEmail: "", destination: search.destination ?? "", destinationBranch: "", deliveryAddress: "",
    description: search.description ?? "", weight: search.weight ?? "", value: search.value ?? "", packages: "1", instructions: "",
    paymentMethod: "mpesa",
  });
  const [errors, setErrors] = useState<Errors>({});
  const [chargeCodes, setChargeCodes] = useState<string[]>([]);
  // Optional add-ons an admin has switched on (e.g. fragile handling); never applied unless the customer ticks them.
  const { data: extras = [] } = useQuery({
    queryKey: ["special_charges"], staleTime: 60_000, enabled: supabaseConfigured,
    queryFn: async () => {
      const { data, error } = await supabase.from("special_charges").select("code,name,description,amount").eq("is_active", true).order("name");
      if (error) throw error; return data as { code: string; name: string; description: string | null; amount: number }[];
    },
  });
  const [step, setStep] = useState<"details" | "review">("details");
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const idempotencyKey = useRef<string>("");
  const started = useRef(false);

  // Prefill branches from the calculator's destination ids once data loads.
  useEffect(() => {
    if (!branches.length) return;
    setF((cur) => ({
      ...cur,
      originBranch: cur.originBranch || (search.origin ? branches.find((b) => b.destination_id === search.origin)?.id ?? "" : ""),
      destinationBranch: cur.destinationBranch || (cur.destination ? branches.find((b) => b.destination_id === cur.destination)?.id ?? "" : ""),
    }));
  }, [branches, search.origin]);

  const set = (k: keyof FormState, v: string) => {
    if (!started.current) { started.current = true; trackEvent("booking_started", { source: search.quote ? "calculator" : "direct" }); }
    setF((cur) => {
      const next = { ...cur, [k]: v };
      // Choosing a destination suggests the branch in that town, if there is one.
      if (k === "destination") next.destinationBranch = branches.find((b) => b.destination_id === v)?.id ?? (cur.destinationBranch || "");
      return next;
    });
    setErrors((e) => ({ ...e, [k]: undefined }));
  };

  const originBranch = branches.find((b) => b.id === f.originBranch);
  const destBranch = branches.find((b) => b.id === f.destinationBranch);
  const dest = destinations.find((d) => d.id === f.destination);
  const weight = Number(f.weight), value = Number(f.value);
  const canQuote = !!originBranch && !!f.destination && weight > 0 && f.value !== "" && value >= 0;

  // Live, server-calculated price (the server recalculates again on submit).
  const quoteQ = useQuery({
    queryKey: ["quote", originBranch?.destination_id, f.destination, weight, value, chargeCodes],
    enabled: canQuote && supabaseConfigured,
    staleTime: 30_000,
    queryFn: () => rpc<Quote>("calculate_quote", { p_origin: originBranch!.destination_id, p_destination: f.destination, p_weight: weight, p_value: value, p_charge_codes: chargeCodes }),
  });
  const quote = canQuote ? quoteQ.data : undefined;

  function validate() {
    const r = schema.safeParse(f);
    if (r.success) { setErrors({}); return true; }
    const errs: Errors = {};
    for (const i of r.error.issues) errs[i.path[0] as keyof FormState] ??= i.message;
    setErrors(errs);
    document.getElementById(`f-${Object.keys(errs)[0]}`)?.focus();
    return false;
  }

  function toReview(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);
    if (!validate()) return;
    if (quote && !quote.ok) { setServerError(quote.message ?? "This delivery can't be booked online."); return; }
    setStep("review");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function submit() {
    if (submitting) return;
    setSubmitting(true); setServerError(null);
    if (!idempotencyKey.current) idempotencyKey.current = crypto.randomUUID();
    try {
      const res = await rpc<BookingResult>("create_booking", { p: {
        idempotency_key: idempotencyKey.current,
        quotation_reference: search.quote ?? null,
        charge_codes: chargeCodes,
        sender: { name: f.senderName, phone: f.senderPhone, email: f.senderEmail, pickup_location: f.pickupLocation, origin_branch_id: f.originBranch },
        receiver: { name: f.receiverName, phone: f.receiverPhone, email: f.receiverEmail, destination_id: f.destination,
                    destination_branch_id: f.destinationBranch, delivery_address: f.deliveryAddress },
        parcel: { description: f.description, weight_kg: weight, declared_value: value, number_of_packages: Number(f.packages), special_instructions: f.instructions },
        payment_method: f.paymentMethod,
      } });
      if (!res.ok) {
        if (res.fields) {
          const errs: Errors = {};
          for (const [k, msg] of Object.entries(res.fields)) errs[SERVER_FIELD[k] ?? "description"] = msg;
          setErrors(errs); setStep("details");
        }
        setServerError(res.message ?? "We couldn't save your booking. Please try again.");
        return;
      }
      if (res.receipt_token) sessionStorage.setItem(`mzs_receipt_${res.booking_reference}`, res.receipt_token);
      trackEvent("booking_completed", { destination: dest?.name ?? "" }, `bk:${res.booking_reference}`);
      navigate({ to: "/receipt", search: { ref: res.booking_reference!, new: true } });
    } catch (err) {
      // Network failure: keep the same idempotency key so a retry can't create a duplicate booking.
      setServerError(`${(err as Error).message} Your booking was not confirmed — please try again.`);
    } finally { setSubmitting(false); }
  }

  const methods: { id: PaymentMethod; note: string; disabled?: boolean }[] = [
    { id: "mpesa", note: payCfg.mpesa_stk_enabled ? "Pay from your phone after booking" : "Pay via M-Pesa at the branch" },
    { id: "cash", note: "Pay when you drop off the parcel" },
    { id: "card", note: payCfg.card_enabled ? "Pay by card after booking" : "Not available yet", disabled: !payCfg.card_enabled },
  ];

  const input = (k: keyof FormState, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <input id={`f-${k}`} className={inputCls} value={f[k]} onChange={(e) => set(k, e.target.value)} aria-invalid={!!errors[k]} {...props} />
  );

  return (
    <SiteLayout>
      <PageHero eyebrow="Book a parcel" title={step === "details" ? "Send your parcel in minutes." : "Review and confirm your booking."}>
        <ol className="mt-6 flex gap-2 text-sm" aria-label="Booking steps">
          {["Parcel details", "Review & confirm", "Receipt"].map((s, i) => (
            <li key={s} className={cn("rounded-full px-4 py-1.5 font-semibold", i === (step === "details" ? 0 : 1) ? "bg-orange text-white" : "bg-white/10 text-white/70")}>{i + 1}. {s}</li>
          ))}
        </ol>
      </PageHero>

      <section className="container mx-auto px-4 py-12 grid lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-6">
          <NotConnectedNotice />
          {serverError ? <ErrorNote>{serverError}</ErrorNote> : null}

          {step === "details" ? (
            <form onSubmit={toReview} noValidate className="space-y-6">
              <Card icon={User} title="Sender">
                <Field label="Full name" error={errors.senderName} htmlFor="f-senderName">{input("senderName", { autoComplete: "name" })}</Field>
                <Field label="Phone number" error={errors.senderPhone} htmlFor="f-senderPhone">{input("senderPhone", { type: "tel", autoComplete: "tel", placeholder: "07XX XXX XXX" })}</Field>
                <Field label="Email (optional)" error={errors.senderEmail} htmlFor="f-senderEmail">{input("senderEmail", { type: "email", autoComplete: "email" })}</Field>
                <Field label="Pickup location" error={errors.pickupLocation} htmlFor="f-pickupLocation" hint="Where the parcel is coming from">{input("pickupLocation", { placeholder: "e.g. Moi Avenue, Nairobi" })}</Field>
                <Field label="Pickup branch" error={errors.originBranch} htmlFor="f-originBranch" className="sm:col-span-2">
                  <select id="f-originBranch" className={inputCls} value={f.originBranch} onChange={(e) => set("originBranch", e.target.value)} aria-invalid={!!errors.originBranch}>
                    <option value="">Select the branch where you'll drop off</option>
                    {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                </Field>
              </Card>

              <Card icon={MapPin} title="Receiver">
                <Field label="Full name" error={errors.receiverName} htmlFor="f-receiverName">{input("receiverName")}</Field>
                <Field label="Phone number" error={errors.receiverPhone} htmlFor="f-receiverPhone">{input("receiverPhone", { type: "tel", placeholder: "07XX XXX XXX" })}</Field>
                <Field label="Email (optional)" error={errors.receiverEmail} htmlFor="f-receiverEmail">{input("receiverEmail", { type: "email" })}</Field>
                <Field label="Destination" error={errors.destination} htmlFor="f-destination">
                  <select id="f-destination" className={inputCls} value={f.destination} onChange={(e) => set("destination", e.target.value)} aria-invalid={!!errors.destination}>
                    <option value="">Select destination</option>
                    {destinations.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                </Field>
                <Field label="Delivery branch" error={errors.destinationBranch} htmlFor="f-destinationBranch"
                  hint={dest && !branches.some((b) => b.destination_id === dest.id) ? `No branch in ${dest.name} yet — choose the collection branch` : "Where the receiver collects the parcel"}>
                  <select id="f-destinationBranch" className={inputCls} value={f.destinationBranch} onChange={(e) => set("destinationBranch", e.target.value)} aria-invalid={!!errors.destinationBranch}>
                    <option value="">Select delivery branch</option>
                    {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                </Field>
                <Field label="Delivery address / landmark (optional)" htmlFor="f-deliveryAddress">{input("deliveryAddress")}</Field>
              </Card>

              <Card icon={Package} title="Parcel">
                <Field label="Description of contents" error={errors.description} htmlFor="f-description" className="sm:col-span-2">{input("description", { placeholder: "e.g. Clothes in a sealed carton" })}</Field>
                <Field label="Weight (KG)" error={errors.weight} htmlFor="f-weight">{input("weight", { type: "number", min: 0, step: 0.1, inputMode: "decimal" })}</Field>
                <Field label="Declared value (KSh)" error={errors.value} htmlFor="f-value">{input("value", { type: "number", min: 0, inputMode: "numeric" })}</Field>
                <Field label="Number of packages" error={errors.packages} htmlFor="f-packages">{input("packages", { type: "number", min: 1, max: 500 })}</Field>
                <Field label="Special handling (optional)" htmlFor="f-instructions">{input("instructions", { placeholder: "e.g. Fragile, keep upright" })}</Field>
                {extras.length ? (
                  <fieldset className="sm:col-span-2 space-y-2"><legend className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1">Optional services</legend>
                    {extras.map((x) => (
                      <label key={x.code} className="flex items-start gap-3 rounded-xl border border-border p-3 cursor-pointer hover:border-orange/50">
                        <input type="checkbox" className="mt-1" checked={chargeCodes.includes(x.code)}
                          onChange={(e) => setChargeCodes(e.target.checked ? [...chargeCodes, x.code] : chargeCodes.filter((c) => c !== x.code))} />
                        <span className="flex-1"><span className="font-medium">{x.name}</span>{x.description ? <span className="block text-xs text-muted-foreground">{x.description}</span> : null}</span>
                        <span className="font-semibold text-sm">+{formatKES(x.amount)}</span>
                      </label>))}
                  </fieldset>
                ) : null}
              </Card>

              <Card icon={Wallet} title="Payment method">
                <div className="sm:col-span-2 grid sm:grid-cols-3 gap-3" role="radiogroup" aria-label="Payment method">
                  {methods.map((m) => (
                    <label key={m.id} className={cn("rounded-2xl border p-4 cursor-pointer transition",
                      f.paymentMethod === m.id ? "border-orange bg-orange/5 ring-2 ring-orange/30" : "border-border hover:border-orange/50",
                      m.disabled && "opacity-50 cursor-not-allowed")}>
                      <input type="radio" name="pay" value={m.id} className="sr-only" disabled={m.disabled}
                        checked={f.paymentMethod === m.id} onChange={() => set("paymentMethod", m.id)} />
                      <div className="font-semibold text-navy dark:text-white">{PAYMENT_METHOD_LABEL[m.id]}</div>
                      <div className="text-xs text-muted-foreground mt-1">{m.note}</div>
                    </label>
                  ))}
                </div>
                {errors.paymentMethod ? <p className="text-xs text-destructive">{errors.paymentMethod}</p> : null}
              </Card>

              <button type="submit" className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-full bg-gradient-brand px-8 py-4 font-semibold text-white shadow-brand">
                Review booking <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          ) : (
            <div className="space-y-6">
              <Review title="Sender" onEdit={() => setStep("details")} rows={[
                ["Name", f.senderName], ["Phone", f.senderPhone], ["Email", f.senderEmail || "—"], ["Pickup location", f.pickupLocation], ["Pickup branch", originBranch?.name],
              ]} />
              <Review title="Receiver" onEdit={() => setStep("details")} rows={[
                ["Name", f.receiverName], ["Phone", f.receiverPhone], ["Email", f.receiverEmail || "—"], ["Destination", dest?.name], ["Delivery branch", destBranch?.name],
                ...(f.deliveryAddress ? [["Address / landmark", f.deliveryAddress] as [string, string]] : []),
              ]} />
              <Review title="Parcel & payment" onEdit={() => setStep("details")} rows={[
                ["Contents", f.description], ["Weight", formatKg(weight)], ["Declared value", formatKES(value)], ["Packages", f.packages],
                ...(chargeCodes.length ? [["Optional services", extras.filter((x) => chargeCodes.includes(x.code)).map((x) => x.name).join(", ")] as [string, string]] : []),
                ...(f.instructions ? [["Special handling", f.instructions] as [string, string]] : []), ["Payment method", PAYMENT_METHOD_LABEL[f.paymentMethod as PaymentMethod]],
              ]} />
              <p className="text-sm text-muted-foreground flex gap-2"><Info className="h-4 w-4 shrink-0 mt-0.5" /> By confirming you agree to our <Link to="/terms" className="text-orange underline">Terms &amp; Conditions</Link>. The final charge is calculated by our system when you submit.</p>
              <div className="flex flex-col-reverse sm:flex-row gap-3">
                <button onClick={() => setStep("details")} disabled={submitting} className="rounded-full border border-border px-6 py-3.5 font-semibold inline-flex items-center justify-center gap-2"><ArrowLeft className="h-4 w-4" /> Edit details</button>
                <button onClick={submit} disabled={submitting || !supabaseConfigured} className="rounded-full bg-gradient-brand px-8 py-3.5 font-semibold text-white shadow-brand inline-flex items-center justify-center gap-2 disabled:opacity-70">
                  {submitting ? <Spinner /> : <CheckCircle2 className="h-4 w-4" />} {submitting ? "Saving your booking…" : "Confirm booking"}
                </button>
              </div>
            </div>
          )}
        </div>

        <aside className="lg:sticky lg:top-24 self-start rounded-3xl bg-gradient-navy text-white p-7 shadow-soft" aria-live="polite">
          <div className="text-xs uppercase tracking-[0.2em] text-orange font-semibold">Delivery charge</div>
          {!canQuote ? (
            <p className="mt-3 text-white/80">Choose the pickup branch, destination, weight and declared value to see your price.</p>
          ) : quoteQ.isFetching && !quote ? (
            <div className="mt-4 flex items-center gap-2 text-white/80"><Spinner /> Calculating…</div>
          ) : quote && !quote.ok ? (
            <p className="mt-3 text-white/90">{quote.message}</p>
          ) : quote?.quotable ? (
            <>
              <div className="font-display text-5xl font-extrabold mt-2">{formatKES(quote.total)}</div>
              <div className="text-sm text-white/75 mt-1">{quote.tier?.name} · under {formatKg(quote.tier?.max_weight_kg)} and {formatKES(quote.tier?.max_declared_value)}</div>
              {quote.charges?.length ? <div className="text-sm text-white/75 mt-1">Includes: {formatKES(quote.base_price)} delivery{quote.charges.map((c) => ` + ${formatKES(c.amount)} ${c.name}`).join("")}</div> : null}
              {quote.route?.estimated_delivery_text ? <div className="text-sm text-white/75 mt-1">Typical delivery: {quote.route.estimated_delivery_text}</div> : null}
            </>
          ) : quote ? (
            <p className="mt-3 text-white/90 font-semibold">Your parcel requires a custom delivery quotation. You can still book — we&rsquo;ll contact you with the price before processing.</p>
          ) : quoteQ.isError ? <p className="mt-3 text-white/80">Couldn&rsquo;t load the price right now.</p> : null}
          <ul className="mt-6 space-y-2 text-sm text-white/80 border-t border-white/15 pt-5">
            <li>✓ Instant booking reference &amp; tracking number</li>
            <li>✓ Downloadable PDF receipt</li>
            <li>✓ Track every update online</li>
          </ul>
          {search.quote ? <p className="mt-4 text-xs text-white/60">Quotation {search.quote}</p> : null}
        </aside>
      </section>
    </SiteLayout>
  );
}

function Card({ icon: Icon, title, children }: { icon: typeof User; title: string; children: React.ReactNode }) {
  return (
    <fieldset className="rounded-3xl border border-border bg-card p-6 md:p-7">
      <legend className="sr-only">{title}</legend>
      <div className="flex items-center gap-2 mb-5"><Icon className="h-5 w-5 text-orange" /><h2 className="font-bold text-navy dark:text-white text-lg">{title}</h2></div>
      <div className="grid sm:grid-cols-2 gap-4">{children}</div>
    </fieldset>
  );
}

function Review({ title, rows, onEdit }: { title: string; rows: [string, string | undefined][]; onEdit: () => void }) {
  return (
    <div className="rounded-3xl border border-border bg-card p-6">
      <div className="flex items-center justify-between mb-3">
        <h2 className="font-bold text-navy dark:text-white">{title}</h2>
        <button onClick={onEdit} className="text-sm text-orange font-semibold inline-flex items-center gap-1"><PencilLine className="h-3.5 w-3.5" /> Edit</button>
      </div>
      <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
        {rows.map(([k, v]) => <div key={k} className="flex justify-between sm:block gap-4"><dt className="text-muted-foreground">{k}</dt><dd className="font-medium text-right sm:text-left break-words">{v || "—"}</dd></div>)}
      </dl>
    </div>
  );
}
