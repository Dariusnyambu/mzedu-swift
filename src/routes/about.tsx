import { fetchSeo, seoHead } from "@/lib/seo";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Target, Eye, HeartHandshake, History } from "lucide-react";
import { SiteLayout } from "@/components/SiteLayout";
import { PageHero } from "@/components/site/ui";
import { useSetting } from "@/lib/queries";
import banner from "@/assets/brand-banner.png";

type About = { headline: string; intro: string; history: string | null; mission: string; vision: string; values: string };
const FALLBACK: About = {
  headline: "We deliver more than parcels — we deliver trust.",
  intro: "Mzedu Swift was built to move parcels reliably across Kenya — connecting Nairobi to the coast, and small towns to the cities.",
  history: null, mission: "", vision: "", values: "",
};

export const Route = createFileRoute("/about")({
  loader: () => fetchSeo(),
  head: ({ loaderData }) => seoHead("/about", { title: "About Us — Mzedu Swift", description: "About Mzedu Swift — parcel delivery connecting Nairobi, Taita Taveta and the Coast." }, loaderData),
  component: About,
});

function About() {
  const a = useSetting<About>("about_content", FALLBACK).value;
  const cards = [
    { icon: Target, title: "Our mission", text: a.mission },
    { icon: Eye, title: "Our vision", text: a.vision },
    { icon: HeartHandshake, title: "Our values", text: a.values },
  ].filter((c) => c.text);
  return (
    <SiteLayout>
      <PageHero eyebrow="About us" title={a.headline}>
        <p className="mt-6 text-lg text-white/80 max-w-2xl">{a.intro}</p>
      </PageHero>
      <section className="container mx-auto px-4 py-16 space-y-12">
        {cards.length ? (
          <div className="grid md:grid-cols-3 gap-6">
            {cards.map((c) => (
              <div key={c.title} className="rounded-2xl border border-border bg-card p-8">
                <c.icon className="h-10 w-10 text-orange" />
                <h2 className="mt-4 text-2xl font-bold text-navy dark:text-white">{c.title}</h2>
                <p className="mt-2 text-muted-foreground">{c.text}</p>
              </div>
            ))}
          </div>
        ) : null}
        {a.history ? (
          <div className="rounded-3xl border border-border bg-card p-8 md:p-10 max-w-3xl">
            <div className="flex items-center gap-2 text-orange font-semibold"><History className="h-5 w-5" /> Our story</div>
            <p className="mt-3 text-muted-foreground whitespace-pre-line leading-relaxed">{a.history}</p>
          </div>
        ) : null}
        <div className="rounded-3xl overflow-hidden shadow-soft"><img src={banner} alt="Mzedu Swift — services and routes" className="w-full" loading="lazy" /></div>
        <div className="text-center"><Link to="/book" className="inline-flex rounded-full bg-gradient-brand px-8 py-3.5 font-semibold text-white shadow-brand">Book with us</Link></div>
      </section>
    </SiteLayout>
  );
}
