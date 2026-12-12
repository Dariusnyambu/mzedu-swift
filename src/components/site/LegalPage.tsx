import { SiteLayout } from "@/components/SiteLayout";
import { PageHero } from "./ui";
import { useCompany } from "@/lib/queries";

export function LegalPage({ title, sections }: { title: string; sections: [string, string][] }) {
  const c = useCompany();
  return (
    <SiteLayout>
      <PageHero eyebrow="Legal" title={title} />
      <article className="container mx-auto px-4 py-12 max-w-3xl space-y-8">
        {sections.map(([h, p], i) => (
          <section key={h}>
            <h2 className="text-xl font-bold text-navy dark:text-white">{i + 1}. {h}</h2>
            <p className="mt-2 text-muted-foreground leading-relaxed">{p}</p>
          </section>
        ))}
        <section className="rounded-2xl bg-muted/60 p-5 text-sm">
          <h2 className="font-bold text-navy dark:text-white">Contact</h2>
          <p className="mt-1 text-muted-foreground">{c.name} · {c.phone} · {c.email} · {c.address}</p>
        </section>
      </article>
    </SiteLayout>
  );
}
