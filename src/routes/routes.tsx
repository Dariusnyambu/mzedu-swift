import { fetchSeo, seoHead } from "@/lib/seo";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Route as RouteIcon, Clock, CalendarDays, ArrowRight, MapPin } from "lucide-react";
import { SiteLayout } from "@/components/SiteLayout";
import { PageHero, Pill, Skeleton } from "@/components/site/ui";
import { useDestinations, usePricing, useRoutes } from "@/lib/queries";
import { formatKES, formatKg } from "@/lib/format";

export const Route = createFileRoute("/routes")({
  loader: () => fetchSeo(),
  head: ({ loaderData }) => seoHead("/routes", { title: "Routes & Destinations — Mzedu Swift", description: "Delivery routes connecting Nairobi, Voi, Mwatate, Taveta, Wundanyi, Bura, Mombasa, Changamwe, Bamburi, Ukunda and Diani." }, loaderData),
  component: Routes,
});

function Routes() {
  const { data: routes = [], isLoading } = useRoutes();
  const { data: destinations = [] } = useDestinations();
  const { data: tiers = [] } = usePricing();
  const name = (id: string) => destinations.find((d) => d.id === id)?.name ?? "…";
  return (
    <SiteLayout>
      <PageHero eyebrow="Routes & destinations" title="Connecting Nairobi, Taita Taveta and the Coast." />
      <section className="container mx-auto px-4 py-12 grid lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-5">
          {isLoading ? [0, 1, 2].map((i) => <Skeleton key={i} className="h-36" />) : routes.map((r) => {
            const chain = [r.origin_destination_id, ...[...r.route_stops].sort((a, b) => a.stop_order - b.stop_order).map((s) => s.destination_id), r.arrival_destination_id];
            return (
              <article key={r.id} className="rounded-2xl border border-border bg-card p-6 hover:shadow-soft transition">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="h-11 w-11 rounded-xl bg-gradient-brand text-white flex items-center justify-center shadow-brand"><RouteIcon className="h-5 w-5" /></div>
                    <h2 className="font-bold text-lg text-navy dark:text-white">{r.name}</h2>
                  </div>
                  {r.status === "active" ? <Pill tone="success">Active</Pill> : <Pill tone="warning">Temporarily unavailable</Pill>}
                </div>
                <ol className="mt-5 flex flex-wrap items-center gap-2 text-sm" aria-label="Stops">
                  {chain.map((id, i) => (
                    <li key={`${id}-${i}`} className="flex items-center gap-2">
                      <span className="rounded-full bg-muted px-3 py-1 font-semibold">{name(id)}</span>
                      {i < chain.length - 1 ? <ArrowRight className="h-3.5 w-3.5 text-orange" /> : null}
                    </li>
                  ))}
                </ol>
                <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5"><Clock className="h-4 w-4 text-orange" /> {r.estimated_delivery_text ?? "Ask us about delivery times"}</span>
                  {r.schedule_text ? <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-4 w-4 text-orange" /> {r.schedule_text}</span> : null}
                </div>
                {r.description ? <p className="mt-3 text-sm text-muted-foreground">{r.description}</p> : null}
              </article>
            );
          })}
        </div>
        <aside className="space-y-6">
          <div className="rounded-3xl bg-gradient-navy text-white p-7 shadow-soft">
            <h3 className="font-bold text-xl">Delivery rates</h3>
            <ul className="mt-5 space-y-3">
              {tiers.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 border-b border-white/10 pb-3">
                  <span className="text-sm text-white/80">Under {formatKg(t.max_weight_kg)} &amp; under {formatKES(t.max_declared_value)}</span>
                  <span className="font-display text-xl font-extrabold text-orange">{formatKES(t.price)}</span>
                </li>
              ))}
              <li className="text-sm text-white/70">Larger or higher-value parcels: custom quotation.</li>
            </ul>
            <Link to="/calculator" className="mt-6 block text-center rounded-full bg-gradient-brand py-3 font-semibold shadow-brand">Calculate my cost</Link>
          </div>
          <div className="rounded-3xl border border-border bg-card p-7">
            <h3 className="font-bold text-navy dark:text-white">All destinations</h3>
            <ul className="mt-4 grid grid-cols-2 gap-2 text-sm">
              {destinations.map((d) => <li key={d.id} className="flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5 text-orange" /> {d.name}</li>)}
            </ul>
          </div>
        </aside>
      </section>
    </SiteLayout>
  );
}
