import { createFileRoute } from "@tanstack/react-router";
import { SiteLayout } from "@/components/SiteLayout";
import { Phone, Mail, MapPin, MessageCircle } from "lucide-react";
import { useState } from "react";

export const Route = createFileRoute("/contact")({
  head: () => ({
    meta: [
      { title: "Contact — Mzedu Swift" },
      { name: "description", content: "Talk to Mzedu Swift. Call 0796 166024 or email mzeduswift@gmail.com. Head office in Nairobi, Kenya." },
      { property: "og:title", content: "Contact — Mzedu Swift" },
      { property: "og:description", content: "Get in touch with our team." },
    ],
  }),
  component: Contact,
});

function Contact() {
  const [sent, setSent] = useState(false);
  return (
    <SiteLayout>
      <section className="bg-gradient-hero text-white py-20">
        <div className="container mx-auto px-4">
          <div className="text-xs font-semibold uppercase tracking-[0.2em] text-orange mb-3">Contact</div>
          <h1 className="text-5xl font-extrabold max-w-3xl">We're here to help — call, message or visit us.</h1>
        </div>
      </section>

      <section className="container mx-auto px-4 py-16 grid lg:grid-cols-3 gap-6">
        {[
          { icon: Phone, label: "Phone", value: "0796 166024", href: "tel:0796166024" },
          { icon: Mail, label: "Email", value: "mzeduswift@gmail.com", href: "mailto:mzeduswift@gmail.com" },
          { icon: MapPin, label: "Head Office", value: "Nairobi, Kenya", href: "#map" },
        ].map((c) => (
          <a key={c.label} href={c.href} className="rounded-2xl border border-border bg-card p-7 hover:shadow-brand transition flex items-start gap-4">
            <div className="h-12 w-12 rounded-xl bg-gradient-brand text-white flex items-center justify-center shadow-brand"><c.icon className="h-5 w-5" /></div>
            <div>
              <div className="text-xs uppercase tracking-wider text-muted-foreground">{c.label}</div>
              <div className="font-bold text-navy text-lg">{c.value}</div>
            </div>
          </a>
        ))}
      </section>

      <section className="container mx-auto px-4 pb-16 grid lg:grid-cols-2 gap-8">
        <div className="rounded-2xl border border-border bg-card p-7">
          <h2 className="text-2xl font-bold text-navy">Send us a message</h2>
          {sent ? (
            <p className="mt-6 rounded-xl bg-orange/10 text-orange p-4 font-semibold">Thanks! We'll get back to you shortly.</p>
          ) : (
            <form
              className="mt-6 space-y-4"
              onSubmit={(e) => { e.preventDefault(); setSent(true); }}
            >
              <input required placeholder="Your name" className="w-full rounded-xl border border-input bg-background px-4 py-3 text-sm" />
              <input required type="email" placeholder="Email" className="w-full rounded-xl border border-input bg-background px-4 py-3 text-sm" />
              <input placeholder="Phone (optional)" className="w-full rounded-xl border border-input bg-background px-4 py-3 text-sm" />
              <textarea required rows={5} placeholder="How can we help?" className="w-full rounded-xl border border-input bg-background px-4 py-3 text-sm" />
              <button className="rounded-full bg-gradient-brand text-white px-6 py-3 font-semibold shadow-brand">Send message</button>
            </form>
          )}
        </div>
        <div id="map" className="rounded-2xl overflow-hidden border border-border bg-card min-h-[420px]">
          <iframe
            title="Mzedu Swift — Nairobi"
            src="https://www.google.com/maps?q=Nairobi%2C%20Kenya&output=embed"
            className="w-full h-full min-h-[420px]"
            loading="lazy"
          />
        </div>
      </section>

      <a
        href="https://wa.me/254796166024"
        target="_blank"
        rel="noreferrer"
        className="fixed bottom-6 right-6 z-50 rounded-full bg-[#25D366] text-white p-4 shadow-brand hover:scale-110 transition"
        aria-label="WhatsApp"
      >
        <MessageCircle className="h-6 w-6" />
      </a>
    </SiteLayout>
  );
}
