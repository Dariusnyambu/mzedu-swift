import { createFileRoute } from "@tanstack/react-router";
import { SiteLayout } from "@/components/SiteLayout";
import { MapPin, Phone } from "lucide-react";

export const Route = createFileRoute("/branches")({
  head: () => ({
    meta: [
      { title: "Branches & Agents — Mzedu Swift" },
      { name: "description", content: "Find Mzedu Swift branches across Nairobi, Voi (JKUAT, Highway, Kaloleni, Town Centre), Mombasa, Wundanyi, Bura and Taveta." },
      { property: "og:title", content: "Branches — Mzedu Swift" },
      { property: "og:description", content: "Pickup and drop-off branches across Kenya." },
    ],
  }),
  component: Branches,
});

const branches = [
  { city: "Nairobi", locations: ["Head Office — Nairobi CBD"] },
  { city: "Voi", locations: ["JKUAT", "Highway", "Kaloleni", "Town Centre"] },
  { city: "Mombasa", locations: ["Mombasa Branch"] },
  { city: "Wundanyi", locations: ["Wundanyi Branch"] },
  { city: "Bura", locations: ["Bura Branch"] },
  { city: "Taveta", locations: ["Taveta Branch"] },
];

function Branches() {
  return (
    <SiteLayout>
      <section className="bg-gradient-hero text-white py-20">
        <div className="container mx-auto px-4">
          <div className="text-xs font-semibold uppercase tracking-[0.2em] text-orange mb-3">Branches & Agents</div>
          <h1 className="text-5xl font-extrabold max-w-3xl">Pickup and drop-off, wherever you are.</h1>
          <p className="text-white/80 mt-4 max-w-2xl">Our agent network covers the routes we run — visit a branch or call your nearest agent.</p>
        </div>
      </section>

      <section className="container mx-auto px-4 py-16 grid md:grid-cols-2 lg:grid-cols-3 gap-6">
        {branches.map((b) => (
          <div key={b.city} className="rounded-2xl border border-border bg-card p-6 hover:shadow-brand transition">
            <div className="flex items-center gap-2 mb-4">
              <div className="h-10 w-10 rounded-xl bg-gradient-brand text-white flex items-center justify-center shadow-brand">
                <MapPin className="h-5 w-5" />
              </div>
              <h3 className="text-xl font-bold text-navy">{b.city}</h3>
            </div>
            <ul className="space-y-2 text-sm">
              {b.locations.map((l) => (
                <li key={l} className="flex items-center justify-between rounded-lg bg-muted/50 px-3 py-2">
                  <span className="font-medium text-foreground/85">{l}</span>
                  <a href="tel:0796166024" className="text-orange hover:underline inline-flex items-center gap-1 text-xs font-semibold">
                    <Phone className="h-3 w-3" /> Call
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
    </SiteLayout>
  );
}
