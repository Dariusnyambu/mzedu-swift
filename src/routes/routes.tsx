import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteLayout } from "@/components/SiteLayout";
import { MapPin, Clock, ArrowRight } from "lucide-react";

export const Route = createFileRoute("/routes")({
  head: () => ({
    meta: [
      { title: "Routes — Mzedu Swift" },
      { name: "description", content: "All Mzedu Swift delivery routes across Kenya: Nairobi, Voi, Mombasa, Taveta, Taita, Wundanyi, Bura." },
      { property: "og:title", content: "Routes — Mzedu Swift" },
      { property: "og:description", content: "Our trusted delivery lanes across Kenya." },
    ],
  }),
  component: RoutesPage,
});

const routes = [
  { n: 1, name: "Nairobi → Voi → Mombasa", stops: ["Nairobi", "Voi", "Mombasa"], eta: "8–10 hrs", freq: "Daily" },
  { n: 2, name: "Taveta", stops: ["Nairobi", "Voi", "Taveta"], eta: "10–12 hrs", freq: "Daily" },
  { n: 3, name: "Taita → Wundanyi", stops: ["Voi", "Mwatate", "Wundanyi"], eta: "Same day", freq: "Daily" },
  { n: 4, name: "Bura", stops: ["Voi", "Bura"], eta: "Same day", freq: "Scheduled" },
];

function RoutesPage() {
  return (
    <SiteLayout>
      <section className="bg-gradient-hero text-white py-20">
        <div className="container mx-auto px-4">
          <div className="text-xs font-semibold uppercase tracking-[0.2em] text-orange mb-3">Our Routes</div>
          <h1 className="text-5xl font-extrabold max-w-3xl">Trusted delivery lanes across Kenya.</h1>
          <p className="text-white/80 mt-4 max-w-2xl">We move parcels along key Kenyan corridors with predictable schedules and agent branches at every stop.</p>
        </div>
      </section>

      <section className="container mx-auto px-4 py-16 grid lg:grid-cols-2 gap-6">
        {routes.map((r) => (
          <div key={r.n} className="rounded-2xl border border-border bg-card p-7 hover:shadow-brand transition">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="h-11 w-11 rounded-xl bg-gradient-brand text-white font-bold flex items-center justify-center shadow-brand">{r.n}</div>
                <div>
                  <div className="text-xs uppercase tracking-wider text-muted-foreground">Route {r.n}</div>
                  <div className="font-bold text-navy text-lg">{r.name}</div>
                </div>
              </div>
              <span className="rounded-full bg-orange/10 text-orange px-3 py-1 text-xs font-bold">{r.freq}</span>
            </div>
            <div className="mt-6">
              <div className="flex items-center gap-3 flex-wrap">
                {r.stops.map((s, i) => (
                  <div key={s} className="flex items-center gap-2">
                    <div className="flex items-center gap-2 rounded-full border border-border bg-background px-3 py-1.5">
                      <MapPin className="h-3.5 w-3.5 text-orange" />
                      <span className="text-sm font-semibold text-navy">{s}</span>
                    </div>
                    {i < r.stops.length - 1 && <ArrowRight className="h-4 w-4 text-muted-foreground" />}
                  </div>
                ))}
              </div>
              <div className="mt-5 flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm text-muted-foreground"><Clock className="h-4 w-4 text-orange" /> {r.eta}</div>
                <Link to="/book" className="text-orange font-semibold text-sm hover:underline">Book on this route →</Link>
              </div>
            </div>
          </div>
        ))}
      </section>
    </SiteLayout>
  );
}
