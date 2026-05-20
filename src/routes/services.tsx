import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteLayout } from "@/components/SiteLayout";
import { Package, CalendarCheck, Route as RouteIcon, ShieldCheck, Clock, MapPin } from "lucide-react";

export const Route = createFileRoute("/services")({
  head: () => ({
    meta: [
      { title: "Services — Mzedu Swift" },
      { name: "description", content: "Parcel delivery, booking and route services across Kenya by Mzedu Swift." },
      { property: "og:title", content: "Services — Mzedu Swift" },
      { property: "og:description", content: "Parcel, booking and route services across Kenya." },
    ],
  }),
  component: Services,
});

const services = [
  { icon: Package, title: "Parcel Services", desc: "Send documents and packages anywhere in our network. End-to-end tracking, careful handling and fair pricing.", features: ["Same/next-day delivery", "End-to-end tracking", "Fragile-safe handling"] },
  { icon: CalendarCheck, title: "Booking Services", desc: "Reserve pickups ahead of time so your parcels move on schedule, every time.", features: ["Scheduled pickups", "Recurring bookings", "Priority slots"] },
  { icon: RouteIcon, title: "Route Services", desc: "Door-to-door delivery on our key Kenyan routes with branch agents you can rely on.", features: ["Nairobi · Voi · Mombasa", "Taveta · Taita · Wundanyi", "Bura coverage"] },
];

function Services() {
  return (
    <SiteLayout>
      <section className="bg-gradient-hero text-white py-20">
        <div className="container mx-auto px-4">
          <div className="text-xs font-semibold uppercase tracking-[0.2em] text-orange mb-3">Services</div>
          <h1 className="text-5xl font-extrabold max-w-3xl">Built for parcels, booking and routes across Kenya.</h1>
        </div>
      </section>
      <section className="container mx-auto px-4 py-16 grid md:grid-cols-3 gap-6">
        {services.map((s) => (
          <div key={s.title} className="rounded-2xl border border-border bg-card p-7 hover:shadow-brand transition">
            <div className="h-12 w-12 rounded-xl bg-gradient-brand text-white flex items-center justify-center shadow-brand mb-5">
              <s.icon className="h-6 w-6" />
            </div>
            <h3 className="text-xl font-bold text-navy">{s.title}</h3>
            <p className="text-muted-foreground mt-2">{s.desc}</p>
            <ul className="mt-4 space-y-2 text-sm">
              {s.features.map((f) => <li key={f} className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-orange" /> {f}</li>)}
            </ul>
          </div>
        ))}
      </section>
      <section className="container mx-auto px-4 pb-16">
        <div className="rounded-3xl bg-gradient-navy text-white p-10 grid md:grid-cols-3 gap-6 items-center">
          <div className="md:col-span-2">
            <h3 className="text-3xl font-extrabold">Need a custom logistics plan?</h3>
            <p className="text-white/80 mt-2">We work with businesses across Kenya to optimize delivery, branch pickup and recurring routes.</p>
          </div>
          <Link to="/contact" className="rounded-full bg-gradient-brand px-6 py-3.5 font-semibold shadow-brand text-center">Talk to us</Link>
        </div>
      </section>
      <section className="container mx-auto px-4 pb-20 grid md:grid-cols-3 gap-6">
        {[
          { icon: Clock, title: "Reliable timing", desc: "Predictable schedules so you can plan ahead." },
          { icon: MapPin, title: "Branch network", desc: "Pickup points across Nairobi, Voi, Mombasa, Taveta, Wundanyi & Bura." },
          { icon: ShieldCheck, title: "Trusted handling", desc: "Trained agents who treat your parcel like their own." },
        ].map((f) => (
          <div key={f.title} className="rounded-2xl bg-muted/40 p-6">
            <f.icon className="h-6 w-6 text-orange" />
            <div className="mt-3 font-bold text-navy">{f.title}</div>
            <p className="text-sm text-muted-foreground mt-1">{f.desc}</p>
          </div>
        ))}
      </section>
    </SiteLayout>
  );
}
