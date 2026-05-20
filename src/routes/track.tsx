import { createFileRoute } from "@tanstack/react-router";
import { SiteLayout } from "@/components/SiteLayout";
import { useState } from "react";
import { Search, CheckCircle2, Truck, PackageCheck, MapPin, Clock } from "lucide-react";

export const Route = createFileRoute("/track")({
  validateSearch: (s: Record<string, unknown>) => ({ t: (s.t as string) ?? "" }),
  head: () => ({
    meta: [
      { title: "Track Parcel — Mzedu Swift" },
      { name: "description", content: "Track your Mzedu Swift parcel in real time with your tracking number." },
      { property: "og:title", content: "Track Parcel — Mzedu Swift" },
      { property: "og:description", content: "Enter your tracking number to see live updates." },
    ],
  }),
  component: Track,
});

const STEPS = [
  { label: "Booking Confirmed", icon: CheckCircle2 },
  { label: "Picked Up", icon: PackageCheck },
  { label: "In Transit", icon: Truck },
  { label: "Arrived at Branch", icon: MapPin },
  { label: "Delivered", icon: CheckCircle2 },
];

function Track() {
  const { t } = Route.useSearch();
  const [code, setCode] = useState(t || "");
  const [active, setActive] = useState<string | null>(t || null);

  // Demo: hash code to a step index for consistent display
  const stepIdx = active ? (active.split("").reduce((a, c) => a + c.charCodeAt(0), 0) % STEPS.length) : -1;

  return (
    <SiteLayout>
      <section className="bg-gradient-hero text-white py-16">
        <div className="container mx-auto px-4">
          <div className="text-xs font-semibold uppercase tracking-[0.2em] text-orange mb-3">Tracking</div>
          <h1 className="text-5xl font-extrabold">Where's my parcel?</h1>
          <form
            onSubmit={(e) => { e.preventDefault(); setActive(code); }}
            className="mt-8 max-w-2xl flex gap-2 bg-white rounded-full p-2 shadow-soft"
          >
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="MZS-2026-000245"
              className="flex-1 bg-transparent px-5 py-2 text-navy placeholder:text-muted-foreground focus:outline-none"
            />
            <button className="rounded-full bg-gradient-brand text-white px-6 py-3 font-semibold shadow-brand inline-flex items-center gap-2">
              <Search className="h-4 w-4" /> Track
            </button>
          </form>
        </div>
      </section>

      <section className="container mx-auto px-4 py-14">
        {!active ? (
          <p className="text-center text-muted-foreground">Enter your tracking number above to view live status.</p>
        ) : (
          <div className="max-w-3xl mx-auto">
            <div className="rounded-2xl border border-border bg-card p-6 mb-8">
              <div className="text-xs uppercase tracking-wider text-muted-foreground">Tracking number</div>
              <div className="font-display text-2xl font-extrabold text-navy">{active}</div>
              <div className="mt-2 flex items-center gap-2 text-sm text-orange font-semibold">
                <Clock className="h-4 w-4" /> ETA: within today
              </div>
            </div>

            <ol className="relative border-l-2 border-dashed border-border ml-4 space-y-8">
              {STEPS.map((s, i) => {
                const done = i <= stepIdx;
                const current = i === stepIdx;
                return (
                  <li key={s.label} className="ml-6">
                    <div className={`absolute -left-[13px] h-6 w-6 rounded-full flex items-center justify-center ${done ? "bg-gradient-brand text-white shadow-brand" : "bg-muted text-muted-foreground"}`}>
                      <s.icon className="h-3.5 w-3.5" />
                    </div>
                    <div className={`font-bold ${done ? "text-navy" : "text-muted-foreground"}`}>{s.label}</div>
                    <div className="text-sm text-muted-foreground">
                      {current ? "In progress now" : done ? "Completed" : "Pending"}
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        )}
      </section>
    </SiteLayout>
  );
}
