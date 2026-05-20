import { Link } from "@tanstack/react-router";
import { Logo } from "./Logo";
import { Phone, Mail, MapPin } from "lucide-react";

export function Footer() {
  return (
    <footer className="bg-gradient-navy text-white mt-24">
      <div className="container mx-auto px-4 py-14 grid gap-10 md:grid-cols-4">
        <div className="space-y-4">
          <Logo variant="light" />
          <p className="text-sm text-white/70 max-w-xs">
            Kenya's trusted parcel & booking partner. We deliver more than parcels — we deliver trust.
          </p>
        </div>
        <div>
          <h4 className="font-display font-bold mb-4">Company</h4>
          <ul className="space-y-2 text-sm text-white/70">
            <li><Link to="/about" className="hover:text-orange">About</Link></li>
            <li><Link to="/services" className="hover:text-orange">Services</Link></li>
            <li><Link to="/routes" className="hover:text-orange">Routes</Link></li>
            <li><Link to="/branches" className="hover:text-orange">Branches</Link></li>
          </ul>
        </div>
        <div>
          <h4 className="font-display font-bold mb-4">Get Started</h4>
          <ul className="space-y-2 text-sm text-white/70">
            <li><Link to="/book" className="hover:text-orange">Book a Parcel</Link></li>
            <li><Link to="/track" className="hover:text-orange">Track a Parcel</Link></li>
            <li><Link to="/contact" className="hover:text-orange">Become a Partner</Link></li>
          </ul>
        </div>
        <div>
          <h4 className="font-display font-bold mb-4">Contact</h4>
          <ul className="space-y-3 text-sm text-white/80">
            <li className="flex items-center gap-2"><Phone className="h-4 w-4 text-orange" /> 0796 166024</li>
            <li className="flex items-center gap-2"><Mail className="h-4 w-4 text-orange" /> mzeduswift@gmail.com</li>
            <li className="flex items-center gap-2"><MapPin className="h-4 w-4 text-orange" /> Nairobi, Kenya</li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10">
        <div className="container mx-auto px-4 py-5 flex flex-col md:flex-row items-center justify-between gap-2 text-xs text-white/60">
          <p>© {new Date().getFullYear()} Mzedu Swift. All rights reserved.</p>
          <p>Speed You Trust.</p>
        </div>
      </div>
    </footer>
  );
}
