import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteLayout } from "@/components/SiteLayout";
import { motion } from "framer-motion";
import {
  Package, CalendarCheck, Route as RouteIcon, Truck, ShieldCheck, Zap,
  MapPin, Phone, ArrowRight, CheckCircle2, Star,
} from "lucide-react";
import heroImg from "@/assets/hero-courier.jpg";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Mzedu Swift — Speed You Trust | Parcel Delivery Kenya" },
      { name: "description", content: "Book and track parcels across Nairobi, Voi, Mombasa, Taveta, Wundanyi and Bura. Fast, reliable, secure courier service." },
      { property: "og:title", content: "Mzedu Swift — Speed You Trust" },
      { property: "og:description", content: "Kenya's trusted parcel & booking courier. Fast. Reliable. Secure." },
    ],
  }),
  component: Home,
});

const fadeUp = {
  initial: { opacity: 0, y: 24 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "-80px" },
  transition: { duration: 0.6, ease: [0.22, 1, 0.36, 1] as const },
};

function Home() {
  return (
    <SiteLayout>
      {/* HERO */}
      <section className="relative overflow-hidden bg-gradient-hero text-white">
        <div className="absolute inset-0 opacity-30 [background:radial-gradient(circle_at_20%_80%,#FF6A0033,transparent_50%)]" />
        <div className="container relative mx-auto px-4 py-20 lg:py-28 grid lg:grid-cols-2 gap-12 items-center">
          <motion.div {...fadeUp} className="space-y-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/5 px-4 py-1.5 text-xs font-semibold tracking-wider uppercase">
              <Zap className="h-3.5 w-3.5 text-orange" /> Speed You Trust
            </div>
            <h1 className="font-display text-5xl lg:text-7xl font-extrabold leading-[1.02]">
              Fast. Reliable.<br />
              <span className="text-orange">Secure delivery.</span>
            </h1>
            <p className="text-lg text-white/80 max-w-xl">
              We deliver more than parcels — we deliver trust. Book, track, and ship across Kenya
              with Mzedu Swift's nationwide network.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link to="/book" className="inline-flex items-center gap-2 rounded-full bg-gradient-brand px-6 py-3.5 font-semibold shadow-brand hover:opacity-95 transition">
                Book a Parcel <ArrowRight className="h-4 w-4" />
              </Link>
              <Link to="/track" className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/5 px-6 py-3.5 font-semibold hover:bg-white/10 transition">
                Track Parcel
              </Link>
              <Link to="/contact" className="inline-flex items-center gap-2 rounded-full px-6 py-3.5 font-semibold text-white/85 hover:text-orange transition">
                Become a Partner →
              </Link>
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-2 pt-4 text-sm text-white/75">
              {["Nairobi", "Voi", "Mombasa", "Taveta", "Wundanyi", "Bura"].map((c) => (
                <span key={c} className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-orange" /> {c}
                </span>
              ))}
            </div>
          </motion.div>

          <motion.div {...fadeUp} transition={{ duration: 0.7, delay: 0.1 }} className="relative">
            <div className="absolute -inset-6 bg-gradient-brand opacity-20 blur-3xl rounded-full" />
            <div className="relative rounded-3xl overflow-hidden border border-white/10 shadow-2xl">
              <img src={heroImg} alt="Mzedu Swift courier delivering a parcel" className="w-full h-[480px] object-cover" />
            </div>
            <div className="absolute -bottom-6 -left-6 bg-white text-navy rounded-2xl shadow-soft p-4 flex items-center gap-3 max-w-[260px]">
              <div className="h-11 w-11 rounded-xl bg-orange/10 flex items-center justify-center">
                <Truck className="h-5 w-5 text-orange" />
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Live tracking</div>
                <div className="font-semibold text-sm">MZS-2026-000245</div>
                <div className="text-xs text-orange font-semibold">In transit • Voi</div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* QUICK TRACK */}
      <section className="relative -mt-10 z-10">
        <div className="container mx-auto px-4">
          <div className="bg-white rounded-2xl shadow-soft border border-border p-5 md:p-6 flex flex-col md:flex-row gap-3 md:items-center">
            <div className="flex-1">
              <div className="text-xs font-semibold uppercase tracking-wider text-orange">Track Your Parcel</div>
              <div className="font-display font-bold text-navy text-lg">Enter your tracking number</div>
            </div>
            <form action="/track" className="flex gap-2 flex-1">
              <input
                name="t"
                placeholder="e.g. MZS-2026-000245"
                className="flex-1 rounded-full border border-input bg-background px-5 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              />
              <button className="rounded-full bg-gradient-brand px-6 py-3 text-sm font-semibold text-white shadow-brand">
                Track
              </button>
            </form>
          </div>
        </div>
      </section>

      {/* SERVICES */}
      <section className="container mx-auto px-4 py-20">
        <motion.div {...fadeUp} className="text-center max-w-2xl mx-auto mb-12">
          <div className="text-xs font-semibold uppercase tracking-[0.2em] text-orange mb-3">Our Services</div>
          <h2 className="text-4xl lg:text-5xl font-extrabold text-navy">Everything you need to ship across Kenya</h2>
        </motion.div>
        <div className="grid md:grid-cols-3 gap-6">
          {[
            { icon: Package, title: "Parcel Services", desc: "Same-day & next-day parcel delivery with full tracking and insurance options." },
            { icon: CalendarCheck, title: "Booking Services", desc: "Reserve pickups in advance. Schedule once, ship reliably." },
            { icon: RouteIcon, title: "Route Services", desc: "Door-to-door coverage on our key Kenyan routes and rural branches." },
          ].map((s, i) => (
            <motion.div key={s.title} {...fadeUp} transition={{ duration: 0.5, delay: i * 0.08 }}
              className="group rounded-2xl border border-border bg-card p-7 hover:shadow-brand hover:-translate-y-1 transition">
              <div className="h-12 w-12 rounded-xl bg-gradient-brand text-white flex items-center justify-center mb-5 shadow-brand">
                <s.icon className="h-6 w-6" />
              </div>
              <h3 className="text-xl font-bold text-navy mb-2">{s.title}</h3>
              <p className="text-muted-foreground">{s.desc}</p>
            </motion.div>
          ))}
        </div>
      </section>

      {/* ROUTES */}
      <section className="bg-gradient-navy text-white py-20">
        <div className="container mx-auto px-4">
          <motion.div {...fadeUp} className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
            <div>
              <div className="text-xs font-semibold uppercase tracking-[0.2em] text-orange mb-3">Our Routes</div>
              <h2 className="text-4xl lg:text-5xl font-extrabold">Trusted lanes across Kenya</h2>
            </div>
            <Link to="/routes" className="text-orange font-semibold hover:underline">View all routes →</Link>
          </motion.div>
          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              { n: 1, name: "Nairobi → Voi → Mombasa", eta: "8–10 hrs" },
              { n: 2, name: "Taveta", eta: "Daily departures" },
              { n: 3, name: "Taita → Wundanyi", eta: "Same day" },
              { n: 4, name: "Bura", eta: "Scheduled runs" },
            ].map((r, i) => (
              <motion.div key={r.n} {...fadeUp} transition={{ duration: 0.5, delay: i * 0.07 }}
                className="rounded-2xl bg-white/5 border border-white/10 p-6 hover:bg-white/10 transition">
                <div className="flex items-center gap-3 mb-4">
                  <div className="h-10 w-10 rounded-xl bg-gradient-brand flex items-center justify-center font-bold shadow-brand">{r.n}</div>
                  <MapPin className="h-4 w-4 text-orange" />
                </div>
                <div className="font-bold text-lg leading-tight mb-1">{r.name}</div>
                <div className="text-sm text-white/70">{r.eta}</div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* PRICING */}
      <section className="container mx-auto px-4 py-20">
        <motion.div {...fadeUp} className="text-center mb-12">
          <div className="text-xs font-semibold uppercase tracking-[0.2em] text-orange mb-3">Simple Pricing</div>
          <h2 className="text-4xl lg:text-5xl font-extrabold text-navy">Pay only for the weight you ship</h2>
        </motion.div>
        <div className="grid md:grid-cols-2 gap-6 max-w-4xl mx-auto">
          {[
            { tag: "Standard", weight: "Up to 5 KG", price: "250", desc: "Perfect for documents, small packages and everyday parcels." },
            { tag: "Heavy", weight: "Over 5 KG", price: "300", desc: "For larger boxes, bulk items and business shipments." },
          ].map((p) => (
            <div key={p.tag} className="rounded-3xl border border-border bg-card p-8 hover:shadow-brand transition">
              <div className="inline-block rounded-full bg-orange/10 text-orange px-3 py-1 text-xs font-bold uppercase tracking-wider">{p.tag}</div>
              <div className="mt-4 text-navy font-bold text-xl">{p.weight}</div>
              <div className="my-4 flex items-end gap-1">
                <span className="text-5xl font-extrabold text-navy">KES {p.price}</span>
              </div>
              <p className="text-muted-foreground">{p.desc}</p>
              <Link to="/book" className="mt-6 inline-flex items-center gap-2 text-orange font-semibold hover:underline">
                Book at this rate <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          ))}
        </div>
      </section>

      {/* WHY US */}
      <section className="container mx-auto px-4 pb-20">
        <div className="rounded-3xl bg-gradient-brand text-white p-10 lg:p-14 shadow-brand grid md:grid-cols-3 gap-8">
          {[
            { icon: Zap, title: "Fast Delivery", desc: "Optimized routes get your parcel there quicker." },
            { icon: ShieldCheck, title: "Secure & Insured", desc: "Every parcel tracked end-to-end with care." },
            { icon: Truck, title: "Wide Coverage", desc: "From Nairobi to the coast and beyond." },
          ].map((f) => (
            <div key={f.title} className="space-y-3">
              <f.icon className="h-8 w-8" />
              <h3 className="font-bold text-xl">{f.title}</h3>
              <p className="text-white/85">{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* TESTIMONIALS */}
      <section className="container mx-auto px-4 pb-20">
        <motion.div {...fadeUp} className="text-center mb-12">
          <div className="text-xs font-semibold uppercase tracking-[0.2em] text-orange mb-3">Trusted by Customers</div>
          <h2 className="text-4xl lg:text-5xl font-extrabold text-navy">What our customers say</h2>
        </motion.div>
        <div className="grid md:grid-cols-3 gap-6">
          {[
            { name: "Amina K.", role: "Mombasa", text: "Mzedu Swift delivered my parcel from Nairobi to Mombasa overnight. Tracking was spot on." },
            { name: "Brian M.", role: "Voi", text: "Reliable booking service every week. The team is friendly and prices are fair." },
            { name: "Grace W.", role: "Wundanyi", text: "Finally, a courier that actually serves Wundanyi reliably. Highly recommend." },
          ].map((t) => (
            <div key={t.name} className="rounded-2xl border border-border bg-card p-6">
              <div className="flex gap-1 text-orange mb-3">{Array.from({ length: 5 }).map((_, i) => <Star key={i} className="h-4 w-4 fill-current" />)}</div>
              <p className="text-foreground/85 mb-4">"{t.text}"</p>
              <div className="text-sm font-semibold text-navy">{t.name} · <span className="text-muted-foreground font-normal">{t.role}</span></div>
            </div>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="container mx-auto px-4 pb-20">
        <div className="rounded-3xl bg-gradient-navy text-white p-10 lg:p-14 flex flex-col lg:flex-row items-center justify-between gap-8 shadow-soft">
          <div>
            <h3 className="text-3xl lg:text-4xl font-extrabold">Ready to ship with Mzedu Swift?</h3>
            <p className="text-white/80 mt-2">Call 0796 166024 or book online in under a minute.</p>
          </div>
          <div className="flex gap-3">
            <Link to="/book" className="rounded-full bg-gradient-brand px-6 py-3.5 font-semibold shadow-brand">Book Now</Link>
            <a href="tel:0796166024" className="rounded-full border border-white/25 bg-white/5 px-6 py-3.5 font-semibold flex items-center gap-2">
              <Phone className="h-4 w-4" /> Call us
            </a>
          </div>
        </div>
      </section>
    </SiteLayout>
  );
}
