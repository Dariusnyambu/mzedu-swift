import { fetchSeo, seoHead } from "@/lib/seo";
import { createFileRoute } from "@tanstack/react-router";
import { MapPin, Phone, Building2, Clock, ExternalLink, Mail } from "lucide-react";
import { SiteLayout } from "@/components/SiteLayout";
import { PageHero, Skeleton } from "@/components/site/ui";
import { useBranches, useDestinations } from "@/lib/queries";
import { telHref } from "@/lib/format";
import type { Branch } from "@/lib/types";

export const mapsUrl = (b: Branch) => b.map_url
  ?? (b.latitude != null && b.longitude != null
    ? `https://www.google.com/maps/search/?api=1&query=${b.latitude},${b.longitude}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`Mzedu Swift ${b.name} ${b.address ?? ""} Kenya`)}`);

export const Route = createFileRoute("/branches")({
  loader: () => fetchSeo(),
  head: ({ loaderData }) => seoHead("/branches", { title: "Branches — Mzedu Swift", description: "Find a Mzedu Swift branch near you for parcel drop-off and collection." }, loaderData),
  component: Branches,
});

function Branches() {
  const { data: branches = [], isLoading } = useBranches();
  const { data: destinations = [] } = useDestinations();
  const towns = destinations.filter((d) => branches.some((b) => b.destination_id === d.id));
  return (
    <SiteLayout>
      <PageHero eyebrow="Branches" title="Drop off and collect at a branch near you." />
      <section className="container mx-auto px-4 py-12 space-y-12">
        {isLoading ? <div className="grid md:grid-cols-3 gap-6">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-48" />)}</div>
          : !branches.length ? <p className="text-muted-foreground text-center py-10">Branch details will appear here soon. Call us for the nearest drop-off point.</p>
          : towns.map((t) => (
            <div key={t.id}>
              <h2 className="text-2xl font-extrabold text-navy dark:text-white mb-4">{t.name}</h2>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {branches.filter((b) => b.destination_id === t.id).map((b) => (
                  <div key={b.id} className="rounded-2xl border border-border bg-card p-6 hover:shadow-soft transition flex flex-col">
                    <div className="flex items-start gap-3">
                      <div className="h-11 w-11 rounded-xl bg-gradient-brand text-white flex items-center justify-center shadow-brand shrink-0">
                        {b.is_head_office ? <Building2 className="h-5 w-5" /> : <MapPin className="h-5 w-5" />}
                      </div>
                      <div>
                        <h3 className="font-bold text-navy dark:text-white">{b.name}</h3>
                        {b.is_head_office ? <span className="text-xs font-semibold text-orange">Head office</span> : null}
                      </div>
                    </div>
                    <ul className="mt-4 space-y-2 text-sm text-muted-foreground flex-1">
                      <li className="flex gap-2"><MapPin className="h-4 w-4 shrink-0 mt-0.5" /> {b.address ?? "Address available on request"}</li>
                      {b.operating_hours ? <li className="flex gap-2"><Clock className="h-4 w-4 shrink-0 mt-0.5" /> {b.operating_hours}</li> : null}
                      {b.phone ? <li><a href={telHref(b.phone)} className="flex gap-2 text-navy dark:text-white font-semibold hover:text-orange"><Phone className="h-4 w-4" /> {b.phone}</a></li> : null}
                      {b.email ? <li><a href={`mailto:${b.email}`} className="flex gap-2 hover:text-orange"><Mail className="h-4 w-4" /> {b.email}</a></li> : null}
                    </ul>
                    <a href={mapsUrl(b)} target="_blank" rel="noreferrer" className="mt-4 text-sm font-semibold text-orange inline-flex items-center gap-1">Open in Google Maps <ExternalLink className="h-3.5 w-3.5" /></a>
                  </div>
                ))}
              </div>
            </div>
          ))}
      </section>
    </SiteLayout>
  );
}
