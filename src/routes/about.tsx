import { createFileRoute } from "@tanstack/react-router";
import { SiteLayout } from "@/components/SiteLayout";
import { Target, Eye, Heart } from "lucide-react";

export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { title: "About — Mzedu Swift" },
      { name: "description", content: "Mzedu Swift is a Kenyan parcel and booking courier built on speed, reliability and trust." },
      { property: "og:title", content: "About — Mzedu Swift" },
      { property: "og:description", content: "Our story, mission and values." },
    ],
  }),
  component: About,
});

function About() {
  return (
    <SiteLayout>
      <section className="bg-gradient-hero text-white py-20">
        <div className="container mx-auto px-4 max-w-3xl">
          <div className="text-xs font-semibold uppercase tracking-[0.2em] text-orange mb-3">About Mzedu Swift</div>
          <h1 className="text-5xl font-extrabold">We deliver more than parcels — we deliver trust.</h1>
          <p className="text-white/80 mt-5 text-lg">
            Mzedu Swift was built to move parcels reliably across Kenya — connecting Nairobi to the coast,
            and small towns to the cities — with the same level of care a friend would give your package.
          </p>
        </div>
      </section>

      <section className="container mx-auto px-4 py-16 grid md:grid-cols-3 gap-6">
        {[
          { icon: Target, title: "Mission", text: "To make parcel delivery across Kenya fast, affordable and stress-free for everyone." },
          { icon: Eye, title: "Vision", text: "To be Kenya's most trusted courier — known for speed, reliability and human service." },
          { icon: Heart, title: "Values", text: "Trust, speed, transparency, and care for every parcel and every customer we serve." },
        ].map((v) => (
          <div key={v.title} className="rounded-2xl border border-border bg-card p-7">
            <div className="h-12 w-12 rounded-xl bg-gradient-brand text-white flex items-center justify-center shadow-brand"><v.icon className="h-6 w-6" /></div>
            <h3 className="mt-4 text-xl font-bold text-navy">{v.title}</h3>
            <p className="text-muted-foreground mt-2">{v.text}</p>
          </div>
        ))}
      </section>
    </SiteLayout>
  );
}
