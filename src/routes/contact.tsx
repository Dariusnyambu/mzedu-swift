import { fetchSeo, seoHead } from "@/lib/seo";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";
import { Phone, Mail, MapPin, MessageCircle, Send, CheckCircle2, Clock, ExternalLink } from "lucide-react";
import { SiteLayout } from "@/components/SiteLayout";
import { ErrorNote, Field, PageHero, Spinner, inputCls } from "@/components/site/ui";
import { useBranches, useCompany, useSetting } from "@/lib/queries";
import { supabase, supabaseConfigured } from "@/lib/supabase";
import { telHref, waHref } from "@/lib/format";
import { trackEvent } from "@/lib/analytics";
import { mapsUrl } from "./branches";

export const Route = createFileRoute("/contact")({
  loader: () => fetchSeo(),
  head: ({ loaderData }) => seoHead("/contact", { title: "Contact Us — Mzedu Swift", description: "Call, WhatsApp, email or visit a Mzedu Swift branch." }, loaderData),
  component: Contact,
});

const schema = z.object({
  name: z.string().trim().min(2, "Enter your name").max(120),
  email: z.string().trim().max(200).refine((v) => v === "" || z.string().email().safeParse(v).success, "Enter a valid email"),
  phone: z.string().trim().max(30),
  subject: z.string().trim().max(150),
  message: z.string().trim().min(5, "Write a short message").max(5000),
}).refine((v) => v.email || v.phone, { path: ["phone"], message: "Give us an email or phone number so we can reply" });

type F = z.input<typeof schema>;

function Contact() {
  const c = useCompany();
  const hours = useSetting<{ text: string | null }>("business_hours", { text: null }).value;
  const { data: branches = [] } = useBranches();
  const [f, setF] = useState<F>({ name: "", email: "", phone: "", subject: "", message: "" });
  const [errors, setErrors] = useState<Partial<Record<keyof F, string>>>({});
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof F, v: string) => { setF((x) => ({ ...x, [k]: v })); setErrors((e) => ({ ...e, [k]: undefined })); };

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr(null);
    const r = schema.safeParse(f);
    if (!r.success) { setErrors(Object.fromEntries(r.error.issues.map((i) => [i.path[0], i.message]))); return; }
    if (!supabaseConfigured) { setErr("Our message system isn't connected yet — please call or WhatsApp us."); return; }
    setState("sending");
    const { error } = await supabase.from("contact_messages").insert({
      name: r.data.name, email: r.data.email || null, phone: r.data.phone || null, subject: r.data.subject || null, message: r.data.message,
    });
    if (error) { setState("idle"); setErr("We couldn't send your message. Please try again or call us."); return; }
    setState("sent"); trackEvent("contact_submitted");
  }

  const channels = [
    { icon: Phone, label: "Call us", value: c.phone, href: telHref(c.phone_e164 || c.phone), ev: "click_phone" as const },
    { icon: MessageCircle, label: "WhatsApp", value: "Chat with us", href: waHref(c.whatsapp), ev: "click_whatsapp" as const },
    { icon: Mail, label: "Email", value: c.email, href: `mailto:${c.email}` },
    { icon: MapPin, label: "Head office", value: c.address },
  ];

  return (
    <SiteLayout>
      <PageHero eyebrow="Contact" title="We're here to help with every parcel." />
      <section className="container mx-auto px-4 py-12 grid lg:grid-cols-5 gap-8">
        <div className="lg:col-span-2 space-y-4">
          {channels.map((ch) => {
            const inner = (<><div className="h-12 w-12 rounded-xl bg-gradient-brand text-white flex items-center justify-center shadow-brand shrink-0"><ch.icon className="h-5 w-5" /></div>
              <div className="min-w-0"><div className="text-xs uppercase tracking-wider text-muted-foreground">{ch.label}</div><div className="font-semibold text-navy dark:text-white break-all">{ch.value}</div></div></>);
            return ch.href ? (
              <a key={ch.label} href={ch.href} target={ch.href.startsWith("http") ? "_blank" : undefined} rel="noreferrer"
                onClick={() => ch.ev && trackEvent(ch.ev, { source: "contact" })}
                className="flex items-center gap-4 rounded-2xl border border-border bg-card p-5 hover:shadow-soft transition">{inner}</a>
            ) : <div key={ch.label} className="flex items-center gap-4 rounded-2xl border border-border bg-card p-5">{inner}</div>;
          })}
          {hours.text ? <div className="flex items-center gap-3 text-sm text-muted-foreground px-1"><Clock className="h-4 w-4 text-orange" /> {hours.text}</div> : null}
        </div>

        <div className="lg:col-span-3">
          {state === "sent" ? (
            <div className="rounded-3xl border border-border bg-card p-10 text-center">
              <CheckCircle2 className="h-14 w-14 mx-auto text-orange" />
              <h2 className="mt-4 text-2xl font-bold text-navy dark:text-white">Message received</h2>
              <p className="text-muted-foreground mt-2">Thank you, {f.name.split(" ")[0]}. Our team will get back to you.</p>
            </div>
          ) : (
            <form onSubmit={submit} noValidate className="rounded-3xl border border-border bg-card p-6 md:p-8 grid sm:grid-cols-2 gap-4">
              <Field label="Name" error={errors.name} htmlFor="c-name"><input id="c-name" className={inputCls} value={f.name} onChange={(e) => set("name", e.target.value)} autoComplete="name" /></Field>
              <Field label="Phone" error={errors.phone} htmlFor="c-phone"><input id="c-phone" type="tel" className={inputCls} value={f.phone} onChange={(e) => set("phone", e.target.value)} autoComplete="tel" /></Field>
              <Field label="Email" error={errors.email} htmlFor="c-email"><input id="c-email" type="email" className={inputCls} value={f.email} onChange={(e) => set("email", e.target.value)} autoComplete="email" /></Field>
              <Field label="Subject" htmlFor="c-subject"><input id="c-subject" className={inputCls} value={f.subject} onChange={(e) => set("subject", e.target.value)} /></Field>
              <Field label="Message" error={errors.message} className="sm:col-span-2" htmlFor="c-msg"><textarea id="c-msg" rows={6} className={inputCls} value={f.message} onChange={(e) => set("message", e.target.value)} /></Field>
              {err ? <div className="sm:col-span-2"><ErrorNote>{err}</ErrorNote></div> : null}
              <button disabled={state === "sending"} className="sm:col-span-2 rounded-full bg-gradient-brand px-6 py-3.5 font-semibold text-white shadow-brand inline-flex items-center justify-center gap-2 disabled:opacity-70">
                {state === "sending" ? <Spinner /> : <Send className="h-4 w-4" />} Send message
              </button>
            </form>
          )}
        </div>
      </section>

      {branches.length ? (
        <section className="container mx-auto px-4 pb-8">
          <h2 className="text-2xl font-extrabold text-navy dark:text-white mb-5">Branch addresses</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {branches.map((b) => (
              <div key={b.id} className="rounded-2xl border border-border bg-card p-5 text-sm">
                <div className="font-bold text-navy dark:text-white">{b.name}</div>
                <div className="text-muted-foreground">{b.address ?? "Address on request"}</div>
                {b.operating_hours ? <div className="text-muted-foreground">{b.operating_hours}</div> : null}
                <div className="mt-2 flex gap-4">
                  {b.phone ? <a href={telHref(b.phone)} className="text-orange font-semibold">{b.phone}</a> : null}
                  <a href={mapsUrl(b)} target="_blank" rel="noreferrer" className="text-orange font-semibold inline-flex items-center gap-1">Map <ExternalLink className="h-3 w-3" /></a>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </SiteLayout>
  );
}
