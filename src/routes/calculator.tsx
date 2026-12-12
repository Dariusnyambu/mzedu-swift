import { fetchSeo, seoHead } from "@/lib/seo";
import { createFileRoute } from "@tanstack/react-router";
import { SiteLayout } from "@/components/SiteLayout";
import { PageHero } from "@/components/site/ui";
import { CostCalculator } from "@/components/site/CostCalculator";

export const Route = createFileRoute("/calculator")({
  loader: () => fetchSeo(),
  head: ({ loaderData }) => seoHead("/calculator", { title: "Delivery Cost Calculator — Mzedu Swift", description: "Calculate your parcel delivery cost instantly and download a PDF quotation." }, loaderData),
  component: () => (
    <SiteLayout>
      <PageHero eyebrow="Cost calculator" title="Know your delivery cost before you send.">
        <p className="text-white/80 mt-4 max-w-2xl">Instant, system-calculated pricing. Download or print your quotation, then book in one click.</p>
      </PageHero>
      <section className="container mx-auto px-4 py-12"><CostCalculator /></section>
    </SiteLayout>
  ),
});
