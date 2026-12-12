import { fetchSeo, seoHead } from "@/lib/seo";
import { createFileRoute, Link } from "@tanstack/react-router";
import { serviceIcon } from "@/lib/icons";
import { CheckCircle2 } from "lucide-react";
import { SiteLayout } from "@/components/SiteLayout";
import { PageHero, Skeleton } from "@/components/site/ui";
import { useServices } from "@/lib/queries";
import { storageUrl } from "@/lib/supabase";

export const Route = createFileRoute("/services")({
  loader: () => fetchSeo(),
  head: ({ loaderData }) => seoHead("/services", { title: "Services — Mzedu Swift", description: "Parcel delivery, online booking and route services from Mzedu Swift." }, loaderData),
  component: Services,
});

function Services() {
  const { data = [], isLoading } = useServices();
  return (
    <SiteLayout>
      <PageHero eyebrow="Our services" title="Courier services built around you." />
      <section className="container mx-auto px-4 py-12 space-y-8">
        {isLoading ? [0, 1, 2].map((i) => <Skeleton key={i} className="h-48" />) : data.map((s, i) => {
          const Icon = serviceIcon(s.icon);
          const img = storageUrl(s.image_path);
          return (
            <article key={s.id} id={s.slug} className="grid lg:grid-cols-5 gap-8 items-center rounded-3xl border border-border bg-card p-8 md:p-10">
              <div className={`lg:col-span-3 ${i % 2 ? "lg:order-2" : ""}`}>
                <div className="h-14 w-14 rounded-2xl bg-gradient-brand text-white flex items-center justify-center shadow-brand mb-5"><Icon className="h-7 w-7" /></div>
                <h2 className="text-3xl font-extrabold text-navy dark:text-white">{s.title}</h2>
                <p className="mt-3 text-muted-foreground text-lg">{s.summary}</p>
                {s.body ? <p className="mt-3 text-muted-foreground whitespace-pre-line">{s.body}</p> : null}
              </div>
              <div className="lg:col-span-2">
                {img ? <img src={img} alt="" className="rounded-2xl w-full aspect-[4/3] object-cover mb-4" loading="lazy" /> : null}
                <ul className="space-y-3">
                  {s.features.map((f) => <li key={f} className="flex items-center gap-3 rounded-xl bg-muted/60 p-3 font-medium"><CheckCircle2 className="h-5 w-5 text-orange shrink-0" /> {f}</li>)}
                </ul>
              </div>
            </article>
          );
        })}
        <div className="text-center"><Link to="/book" className="inline-flex rounded-full bg-gradient-brand px-8 py-3.5 font-semibold text-white shadow-brand">Book a parcel</Link></div>
      </section>
    </SiteLayout>
  );
}
