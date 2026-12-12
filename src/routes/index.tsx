import { fetchSeo, seoHead } from "@/lib/seo";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { motion } from "framer-motion";
import { useState } from "react";
import { serviceIcon } from "@/lib/icons";
import {
  ArrowRight, MapPin, Phone, Search, ClipboardList, PackageCheck, Truck, BadgeCheck,
  Route as RouteIcon, ReceiptText, Smartphone, Building2, MessageCircle, Quote as QuoteIcon, Star,
} from "lucide-react";
import { SiteLayout } from "@/components/SiteLayout";
import { HeroSlider } from "@/components/site/HeroSlider";
import { CostCalculator } from "@/components/site/CostCalculator";
import { SectionHeading, Skeleton } from "@/components/site/ui";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { useBranches, useCompany, useDestinations, useFaqs, useServices, useSetting, useTestimonials } from "@/lib/queries";
import { telHref, waHref } from "@/lib/format";
import { trackEvent } from "@/lib/analytics";

export const Route = createFileRoute("/")({
  loader: () => fetchSeo(),
  head: ({ loaderData }) => seoHead("/", { title: "Mzedu Swift — Parcel Delivery Across Kenya | Book, Track & Price Online", description: "Book parcels online, calculate delivery costs instantly and track every step. Nairobi, Voi, Taveta, Wundanyi, Bura, Mombasa, Diani and more." }, loaderData),
  component: Home,
});

const fadeUp = {
  initial: { opacity: 0, y: 20 }, whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "-60px" }, transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] as const },
};

type Sections = { slider_enabled: boolean; sections: Record<string, boolean> };

function Home() {
  const cfg = useSetting<Sections>("home_content", { slider_enabled: true, sections: {} }).value;
  const on = (k: string) => cfg.sections?.[k] !== false;
  return (
    <SiteLayout>
      <HeroSlider limit={cfg.slider_enabled === false ? 1 : undefined} />
      <QuickTrack />
      {on("services") && <Services />}
      <section className="container mx-auto px-4 py-20" id="calculator">
        <SectionHeading eyebrow="Instant pricing" title="What will it cost to send?" intro="Enter your route, weight and declared value for an instant quotation you can download or book straight away." />
        <CostCalculator variant="compact" />
      </section>
      {on("destinations") && <Destinations />}
      {on("process") && <Process />}
      {on("why") && <Why />}
      {on("branches") && <BranchesPreview />}
      {on("testimonials") && <Testimonials />}
      {on("faqs") && <Faqs />}
      <ContactCta />
    </SiteLayout>
  );
}

function QuickTrack() {
  const [code, setCode] = useState("");
  const navigate = useNavigate();
  return (
    <section className="relative -mt-12 z-20">
      <div className="container mx-auto px-4">
        <form onSubmit={(e) => { e.preventDefault(); if (code.trim()) navigate({ to: "/track", search: { t: code.trim().toUpperCase() } }); }}
          className="bg-card rounded-2xl shadow-soft border border-border p-4 md:p-5 flex flex-col md:flex-row gap-3 md:items-center">
          <div className="md:w-64 shrink-0">
            <div className="text-xs font-semibold uppercase tracking-wider text-orange">Track your parcel</div>
            <div className="font-display font-bold text-navy dark:text-white">Enter your tracking number</div>
          </div>
          <label className="sr-only" htmlFor="quick-track">Tracking number</label>
          <input id="quick-track" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="e.g. MZS-2026-123456" autoComplete="off"
            className="flex-1 rounded-full border border-input bg-background px-5 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring" />
          <button className="rounded-full bg-gradient-brand px-7 py-3 text-sm font-semibold text-white shadow-brand inline-flex items-center justify-center gap-2">
            <Search className="h-4 w-4" /> Track
          </button>
        </form>
      </div>
    </section>
  );
}

function LucideByName({ name, className }: { name: string; className?: string }) {
  const I = serviceIcon(name);
  return <I className={className} />;
}

function Services() {
  const { data = [], isLoading } = useServices();
  return (
    <section className="container mx-auto px-4 pt-24 pb-4">
      <SectionHeading eyebrow="Our services" title="Everything you need to send a parcel" />
      <div className="grid md:grid-cols-3 gap-6">
        {isLoading ? [0, 1, 2].map((i) => <Skeleton key={i} className="h-56" />) : data.map((s, i) => (
          <motion.div key={s.id} {...fadeUp} transition={{ ...fadeUp.transition, delay: i * 0.06 }}
            className="rounded-2xl border border-border bg-card p-7 hover:shadow-soft hover:-translate-y-0.5 transition">
            <div className="h-12 w-12 rounded-xl bg-gradient-brand text-white flex items-center justify-center mb-5 shadow-brand">
              <LucideByName name={s.icon} className="h-6 w-6" />
            </div>
            <h3 className="text-xl font-bold text-navy dark:text-white mb-2">{s.title}</h3>
            <p className="text-muted-foreground">{s.summary}</p>
          </motion.div>
        ))}
      </div>
      <div className="text-center mt-8"><Link to="/services" className="text-orange font-semibold hover:underline">All services →</Link></div>
    </section>
  );
}

function Destinations() {
  const { data = [], isLoading } = useDestinations();
  const popular = data.filter((d) => d.is_popular);
  const others = data.filter((d) => !d.is_popular);
  return (
    <section className="bg-gradient-navy text-white py-20">
      <div className="container mx-auto px-4">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
          <SectionHeading light center={false} eyebrow="Where we deliver" title="Popular destinations" intro="From Nairobi through Taita Taveta to the North and South Coast." />
          <Link to="/routes" className="text-orange font-semibold hover:underline shrink-0 mb-10">View all routes →</Link>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {isLoading ? [0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-28 bg-white/10" />) : popular.map((d) => (
            <div key={d.id} className="rounded-2xl bg-white/5 border border-white/10 p-5 hover:bg-white/10 transition">
              <MapPin className="h-5 w-5 text-orange" />
              <div className="mt-3 font-bold text-lg">{d.name}</div>
              <div className="text-xs text-white/60">{d.region}</div>
            </div>
          ))}
        </div>
        {others.length ? <p className="mt-6 text-sm text-white/70">Also serving: {others.map((d) => d.name).join(" · ")}</p> : null}
      </div>
    </section>
  );
}

const STEPS = [
  { icon: ClipboardList, title: "Get a price", text: "Use the cost calculator with your route, weight and declared value." },
  { icon: PackageCheck, title: "Book online", text: "Submit your booking and receive a receipt and tracking number instantly." },
  { icon: Building2, title: "Drop off & pay", text: "Bring your parcel to the pickup branch. Pay by M-Pesa or cash." },
  { icon: Truck, title: "Track to delivery", text: "Follow every update until the receiver collects the parcel." },
];

function Process() {
  return (
    <section className="container mx-auto px-4 py-20">
      <SectionHeading eyebrow="How it works" title="From booking to delivery in four steps" />
      <ol className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
        {STEPS.map((s, i) => (
          <motion.li key={s.title} {...fadeUp} transition={{ ...fadeUp.transition, delay: i * 0.06 }} className="relative rounded-2xl border border-border bg-card p-6">
            <div className="absolute -top-3 left-6 rounded-full bg-navy text-white text-xs font-bold px-2.5 py-1 dark:bg-orange">Step {i + 1}</div>
            <s.icon className="h-8 w-8 text-orange mt-2" />
            <h3 className="mt-4 font-bold text-navy dark:text-white text-lg">{s.title}</h3>
            <p className="text-sm text-muted-foreground mt-1">{s.text}</p>
          </motion.li>
        ))}
      </ol>
    </section>
  );
}

const WHY = [
  { icon: ReceiptText, title: "Transparent pricing", text: "Clear published rates. The price you see is calculated by our system — no hidden charges." },
  { icon: RouteIcon, title: "Real tracking", text: "Every status update is recorded by our branch team, with time and location." },
  { icon: Smartphone, title: "Book from your phone", text: "Book, pay and download your receipt in minutes — no queue." },
  { icon: BadgeCheck, title: "A branch network you can visit", text: "Drop off and collect at branches in Nairobi, Voi, Taveta, Wundanyi, Bura and Mombasa." },
];

function Why() {
  return (
    <section className="container mx-auto px-4 pb-20">
      <div className="rounded-3xl bg-gradient-brand text-white p-8 md:p-12 shadow-brand">
        <h2 className="text-3xl lg:text-4xl font-extrabold mb-8">Why choose Mzedu Swift</h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-8">
          {WHY.map((f) => (
            <div key={f.title} className="space-y-2">
              <f.icon className="h-8 w-8" />
              <h3 className="font-bold text-lg">{f.title}</h3>
              <p className="text-white/85 text-sm">{f.text}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function BranchesPreview() {
  const { data = [], isLoading } = useBranches();
  return (
    <section className="container mx-auto px-4 pb-20">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-2">
        <SectionHeading center={false} eyebrow="Branches" title="Drop off and collect near you" />
        <Link to="/branches" className="text-orange font-semibold hover:underline mb-10">All branch details →</Link>
      </div>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {isLoading ? [0, 1, 2].map((i) => <Skeleton key={i} className="h-24" />) : data.slice(0, 6).map((b) => (
          <div key={b.id} className="rounded-2xl border border-border bg-card p-5 flex items-start gap-3">
            <div className="h-10 w-10 rounded-xl bg-orange/10 text-orange flex items-center justify-center shrink-0"><MapPin className="h-5 w-5" /></div>
            <div className="min-w-0">
              <div className="font-bold text-navy dark:text-white">{b.name}</div>
              <div className="text-sm text-muted-foreground truncate">{b.address ?? "Address available on request"}</div>
              {b.phone ? <a href={telHref(b.phone)} className="text-sm text-orange font-semibold">{b.phone}</a> : null}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function Testimonials() {
  const { data = [] } = useTestimonials();
  if (!data.length) return null; // only admin-approved testimonials are ever shown
  return (
    <section className="container mx-auto px-4 pb-20">
      <SectionHeading eyebrow="Customers" title="What our customers say" />
      <div className="grid md:grid-cols-3 gap-6">
        {data.slice(0, 6).map((t) => (
          <figure key={t.id} className="rounded-2xl border border-border bg-card p-6">
            <QuoteIcon className="h-6 w-6 text-orange" />
            {t.rating ? <div className="flex gap-0.5 text-orange mt-3" aria-label={`${t.rating} out of 5`}>{Array.from({ length: t.rating }).map((_, i) => <Star key={i} className="h-4 w-4 fill-current" />)}</div> : null}
            <blockquote className="mt-3 text-foreground/85">“{t.quote}”</blockquote>
            <figcaption className="mt-4 text-sm font-semibold text-navy dark:text-white">{t.customer_name}{t.location ? <span className="text-muted-foreground font-normal"> · {t.location}</span> : null}</figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}

function Faqs() {
  const { data = [] } = useFaqs();
  if (!data.length) return null;
  return (
    <section className="container mx-auto px-4 pb-20 max-w-3xl">
      <SectionHeading eyebrow="FAQ" title="Frequently asked questions" />
      <Accordion type="single" collapsible className="rounded-2xl border border-border bg-card px-5">
        {data.map((f) => (
          <AccordionItem key={f.id} value={f.id}>
            <AccordionTrigger className="text-left font-semibold text-navy dark:text-white">{f.question}</AccordionTrigger>
            <AccordionContent className="text-muted-foreground leading-relaxed">{f.answer}</AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </section>
  );
}

function ContactCta() {
  const c = useCompany();
  return (
    <section className="container mx-auto px-4">
      <div className="rounded-3xl bg-gradient-navy text-white p-8 lg:p-14 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-8 shadow-soft">
        <div>
          <h2 className="text-3xl lg:text-4xl font-extrabold">Ready to send a parcel?</h2>
          <p className="text-white/80 mt-2">Book online now, or talk to us — call {c.phone} or message us on WhatsApp.</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link to="/book" onClick={() => trackEvent("click_book_parcel", { source: "home_cta" })} className="rounded-full bg-gradient-brand px-6 py-3.5 font-semibold shadow-brand inline-flex items-center gap-2">Book Now <ArrowRight className="h-4 w-4" /></Link>
          <a href={waHref(c.whatsapp)} target="_blank" rel="noreferrer" onClick={() => trackEvent("click_whatsapp", { source: "home_cta" })} className="rounded-full bg-[#25D366] px-6 py-3.5 font-semibold inline-flex items-center gap-2"><MessageCircle className="h-4 w-4" /> WhatsApp</a>
          <a href={telHref(c.phone_e164 || c.phone)} onClick={() => trackEvent("click_phone", { source: "home_cta" })} className="rounded-full border border-white/25 bg-white/5 px-6 py-3.5 font-semibold inline-flex items-center gap-2"><Phone className="h-4 w-4" /> Call us</a>
        </div>
      </div>
    </section>
  );
}
