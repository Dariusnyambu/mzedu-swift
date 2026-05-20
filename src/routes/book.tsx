import { createFileRoute } from "@tanstack/react-router";
import { SiteLayout } from "@/components/SiteLayout";
import { useMemo, useState } from "react";
import { Package, User, MapPin, CreditCard, CheckCircle2, Copy } from "lucide-react";

export const Route = createFileRoute("/book")({
  head: () => ({
    meta: [
      { title: "Book a Parcel — Mzedu Swift" },
      { name: "description", content: "Book your parcel for delivery across Kenya with Mzedu Swift. Instant price estimate." },
      { property: "og:title", content: "Book a Parcel — Mzedu Swift" },
      { property: "og:description", content: "Book parcel delivery across Kenya in minutes." },
    ],
  }),
  component: Book,
});

const BRANCHES = ["Nairobi", "Voi — Town Centre", "Voi — JKUAT", "Voi — Highway", "Voi — Kaloleni", "Mombasa", "Taveta", "Wundanyi", "Bura"];

function calcPrice(weight: number) {
  if (!weight || weight <= 0) return 0;
  return weight <= 5 ? 250 : 300;
}

function genTracking() {
  const n = Math.floor(100000 + Math.random() * 900000);
  return `MZS-${new Date().getFullYear()}-${n}`;
}

function Book() {
  const [form, setForm] = useState({
    senderName: "", senderPhone: "", pickup: BRANCHES[0],
    receiverName: "", receiverPhone: "", destination: BRANCHES[1],
    weight: 1, description: "", parcelType: "Package", fragile: false,
    payment: "M-Pesa",
  });
  const [tracking, setTracking] = useState<string | null>(null);
  const price = useMemo(() => calcPrice(Number(form.weight)), [form.weight]);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setTracking(genTracking());
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  if (tracking) {
    return (
      <SiteLayout>
        <section className="container mx-auto px-4 py-20 max-w-2xl text-center">
          <div className="h-16 w-16 mx-auto rounded-full bg-gradient-brand text-white flex items-center justify-center shadow-brand mb-6">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <h1 className="text-4xl font-extrabold text-navy">Booking confirmed!</h1>
          <p className="text-muted-foreground mt-3">Your parcel is in good hands. Save your tracking number below.</p>
          <div className="mt-8 rounded-2xl border border-border bg-card p-6 text-left">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs uppercase tracking-wider text-muted-foreground">Tracking Number</div>
                <div className="font-display text-2xl font-extrabold text-navy">{tracking}</div>
              </div>
              <button
                onClick={() => navigator.clipboard.writeText(tracking)}
                className="rounded-full border border-border px-3 py-2 text-sm font-semibold hover:bg-muted inline-flex items-center gap-1.5"
              ><Copy className="h-3.5 w-3.5" /> Copy</button>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-4 text-sm">
              <Info label="From" value={form.pickup} />
              <Info label="To" value={form.destination} />
              <Info label="Weight" value={`${form.weight} kg`} />
              <Info label="Amount" value={`KES ${price}`} />
              <Info label="Payment" value={form.payment} />
              <Info label="Receiver" value={form.receiverName} />
            </div>
          </div>
          <div className="mt-6 flex gap-3 justify-center">
            <a href={`/track?t=${tracking}`} className="rounded-full bg-gradient-brand text-white px-6 py-3 font-semibold shadow-brand">Track parcel</a>
            <button onClick={() => setTracking(null)} className="rounded-full border border-border px-6 py-3 font-semibold">New booking</button>
          </div>
        </section>
      </SiteLayout>
    );
  }

  return (
    <SiteLayout>
      <section className="bg-gradient-hero text-white py-16">
        <div className="container mx-auto px-4">
          <div className="text-xs font-semibold uppercase tracking-[0.2em] text-orange mb-3">Book a Parcel</div>
          <h1 className="text-5xl font-extrabold">Send anything, anywhere on our network.</h1>
          <p className="text-white/80 mt-3">Fill in the details — we'll calculate the price instantly.</p>
        </div>
      </section>

      <section className="container mx-auto px-4 py-12">
        <form onSubmit={submit} className="grid lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-6">
            <Card icon={User} title="Sender details">
              <Grid>
                <Field label="Full name"><input required value={form.senderName} onChange={(e) => set("senderName", e.target.value)} className={inputCls} /></Field>
                <Field label="Phone"><input required type="tel" value={form.senderPhone} onChange={(e) => set("senderPhone", e.target.value)} className={inputCls} placeholder="07XX XXX XXX" /></Field>
                <Field label="Pickup branch"><Select value={form.pickup} onChange={(v) => set("pickup", v)} /></Field>
              </Grid>
            </Card>

            <Card icon={MapPin} title="Receiver details">
              <Grid>
                <Field label="Full name"><input required value={form.receiverName} onChange={(e) => set("receiverName", e.target.value)} className={inputCls} /></Field>
                <Field label="Phone"><input required type="tel" value={form.receiverPhone} onChange={(e) => set("receiverPhone", e.target.value)} className={inputCls} placeholder="07XX XXX XXX" /></Field>
                <Field label="Destination branch"><Select value={form.destination} onChange={(v) => set("destination", v)} /></Field>
              </Grid>
            </Card>

            <Card icon={Package} title="Parcel details">
              <Grid>
                <Field label="Weight (kg)">
                  <input required type="number" min={0.1} step={0.1} value={form.weight}
                    onChange={(e) => set("weight", Number(e.target.value))} className={inputCls} />
                </Field>
                <Field label="Parcel type">
                  <select value={form.parcelType} onChange={(e) => set("parcelType", e.target.value)} className={inputCls}>
                    {["Package", "Documents", "Electronics", "Clothing", "Food", "Other"].map((t) => <option key={t}>{t}</option>)}
                  </select>
                </Field>
                <Field label="Description" className="md:col-span-2">
                  <textarea value={form.description} onChange={(e) => set("description", e.target.value)} rows={3} className={inputCls} placeholder="What's inside?" />
                </Field>
                <label className="flex items-center gap-2 text-sm md:col-span-2">
                  <input type="checkbox" checked={form.fragile} onChange={(e) => set("fragile", e.target.checked)} className="h-4 w-4 accent-orange" />
                  Mark as fragile — handle with extra care
                </label>
              </Grid>
            </Card>

            <Card icon={CreditCard} title="Payment method">
              <div className="grid sm:grid-cols-3 gap-3">
                {["M-Pesa", "Cash", "Card"].map((p) => (
                  <button type="button" key={p} onClick={() => set("payment", p)}
                    className={`rounded-xl border p-4 text-left transition ${form.payment === p ? "border-orange bg-orange/5 shadow-brand" : "border-border hover:border-orange/40"}`}>
                    <div className="font-bold text-navy">{p}</div>
                    <div className="text-xs text-muted-foreground mt-1">
                      {p === "M-Pesa" ? "STK Push to your phone" : p === "Cash" ? "Pay at the branch" : "Visa / Mastercard"}
                    </div>
                  </button>
                ))}
              </div>
            </Card>
          </div>

          {/* Summary */}
          <aside className="lg:sticky lg:top-24 self-start">
            <div className="rounded-2xl bg-gradient-navy text-white p-6 shadow-soft">
              <div className="text-xs uppercase tracking-[0.2em] text-orange font-semibold">Estimated cost</div>
              <div className="font-display text-5xl font-extrabold mt-2">KES {price || "—"}</div>
              <div className="text-white/70 text-sm mt-1">{form.weight ? `For ${form.weight} kg` : "Enter weight to estimate"}</div>
              <div className="border-t border-white/15 my-5" />
              <ul className="space-y-2 text-sm text-white/85">
                <li className="flex justify-between"><span>From</span><span className="font-semibold">{form.pickup}</span></li>
                <li className="flex justify-between"><span>To</span><span className="font-semibold">{form.destination}</span></li>
                <li className="flex justify-between"><span>Payment</span><span className="font-semibold">{form.payment}</span></li>
              </ul>
              <button type="submit" className="mt-6 w-full rounded-full bg-gradient-brand text-white py-3.5 font-semibold shadow-brand">
                Confirm booking
              </button>
              <p className="text-xs text-white/60 mt-3 text-center">Standard ≤ 5 kg: KES 250 · Heavy &gt; 5 kg: KES 300</p>
            </div>
          </aside>
        </form>
      </section>
    </SiteLayout>
  );
}

const inputCls = "w-full rounded-xl border border-input bg-background px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring";

function Card({ icon: Icon, title, children }: { icon: React.ElementType; title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-6">
      <div className="flex items-center gap-3 mb-5">
        <div className="h-10 w-10 rounded-xl bg-orange/10 text-orange flex items-center justify-center"><Icon className="h-5 w-5" /></div>
        <h2 className="text-lg font-bold text-navy">{title}</h2>
      </div>
      {children}
    </div>
  );
}
function Grid({ children }: { children: React.ReactNode }) { return <div className="grid md:grid-cols-2 gap-4">{children}</div>; }
function Field({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return <label className={`block ${className}`}><span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">{label}</span><div className="mt-1.5">{children}</div></label>;
}
function Select({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return <select value={value} onChange={(e) => onChange(e.target.value)} className={inputCls}>{BRANCHES.map((b) => <option key={b}>{b}</option>)}</select>;
}
function Info({ label, value }: { label: string; value: string }) {
  return <div><div className="text-xs uppercase tracking-wider text-muted-foreground">{label}</div><div className="font-semibold text-navy">{value}</div></div>;
}
