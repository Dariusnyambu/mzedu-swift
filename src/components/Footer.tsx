import { Link } from "@tanstack/react-router";
import { Logo } from "./Logo";
import { Phone, Mail, MapPin, MessageCircle, Clock } from "lucide-react";
import { useCompany, useSetting } from "@/lib/queries";
import { telHref, waHref } from "@/lib/format";
import { trackEvent } from "@/lib/analytics";

type Social = Record<"facebook" | "instagram" | "x" | "tiktok" | "linkedin", string | null>;

export function Footer() {
  const c = useCompany();
  const hours = useSetting<{ text: string | null }>("business_hours", { text: null }).value;
  const social = useSetting<Social>("social_links", { facebook: null, instagram: null, x: null, tiktok: null, linkedin: null }).value;
  const socials = Object.entries(social).filter(([, v]) => !!v) as [string, string][];
  const link = "hover:text-orange transition-colors";
  return (
    <footer className="bg-gradient-navy text-white mt-24">
      <div className="container mx-auto px-4 py-14 grid gap-10 sm:grid-cols-2 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-2">
          <Logo variant="light" />
          <p className="text-sm text-white/70 max-w-xs">Parcel delivery connecting Nairobi, Taita Taveta and the Coast. Book online, track every step.</p>
          {socials.length ? (
            <div className="flex flex-wrap gap-3 text-sm">
              {socials.map(([k, v]) => <a key={k} href={v} target="_blank" rel="noreferrer" className="capitalize text-white/70 hover:text-orange">{k === "x" ? "X" : k}</a>)}
            </div>
          ) : null}
        </div>
        <div>
          <h4 className="font-display font-bold mb-4">Company</h4>
          <ul className="space-y-2 text-sm text-white/70">
            <li><Link to="/about" className={link}>About Us</Link></li>
            <li><Link to="/services" className={link}>Services</Link></li>
            <li><Link to="/routes" className={link}>Routes &amp; Destinations</Link></li>
            <li><Link to="/branches" className={link}>Branches</Link></li>
            <li><Link to="/contact" className={link}>Contact</Link></li>
          </ul>
        </div>
        <div>
          <h4 className="font-display font-bold mb-4">Send &amp; Track</h4>
          <ul className="space-y-2 text-sm text-white/70">
            <li><Link to="/book" className={link}>Book a Parcel</Link></li>
            <li><Link to="/track" className={link}>Track a Parcel</Link></li>
            <li><Link to="/calculator" className={link}>Cost Calculator</Link></li>
            <li><Link to="/receipt" className={link}>Retrieve a Receipt</Link></li>
          </ul>
        </div>
        <div>
          <h4 className="font-display font-bold mb-4">Contact</h4>
          <ul className="space-y-3 text-sm text-white/80">
            <li><a href={telHref(c.phone_e164 || c.phone)} onClick={() => trackEvent("click_phone", { source: "footer" })} className={`flex items-center gap-2 ${link}`}><Phone className="h-4 w-4 text-orange" /> {c.phone}</a></li>
            <li><a href={waHref(c.whatsapp)} target="_blank" rel="noreferrer" onClick={() => trackEvent("click_whatsapp", { source: "footer" })} className={`flex items-center gap-2 ${link}`}><MessageCircle className="h-4 w-4 text-orange" /> WhatsApp</a></li>
            <li><a href={`mailto:${c.email}`} className={`flex items-center gap-2 break-all ${link}`}><Mail className="h-4 w-4 text-orange shrink-0" /> {c.email}</a></li>
            <li className="flex items-center gap-2"><MapPin className="h-4 w-4 text-orange" /> {c.address}</li>
            {hours.text ? <li className="flex items-center gap-2"><Clock className="h-4 w-4 text-orange" /> {hours.text}</li> : null}
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10">
        <div className="container mx-auto px-4 py-5 flex flex-col md:flex-row items-center justify-between gap-3 text-xs text-white/60">
          <p>© {new Date().getFullYear()} {c.name}. All rights reserved.</p>
          <div className="flex gap-5">
            <Link to="/privacy" className={link}>Privacy Policy</Link>
            <Link to="/terms" className={link}>Terms &amp; Conditions</Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
