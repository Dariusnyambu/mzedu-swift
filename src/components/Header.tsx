import { Link } from "@tanstack/react-router";
import { Logo } from "./Logo";
import { Menu, X, PackageSearch } from "lucide-react";
import { useEffect, useState } from "react";
import { trackEvent } from "@/lib/analytics";

const nav = [
  { to: "/", label: "Home" },
  { to: "/services", label: "Services" },
  { to: "/routes", label: "Routes" },
  { to: "/branches", label: "Branches" },
  { to: "/calculator", label: "Cost Calculator" },
  { to: "/about", label: "About" },
  { to: "/contact", label: "Contact" },
] as const;

export function Header() {
  const [open, setOpen] = useState(false);
  useEffect(() => { document.body.style.overflow = open ? "hidden" : ""; return () => { document.body.style.overflow = ""; }; }, [open]);
  return (
    <header className="sticky top-0 z-50 w-full border-b border-border/60 bg-background/85 backdrop-blur-xl">
      <div className="container mx-auto flex h-16 items-center justify-between px-4">
        <Logo />
        <nav className="hidden xl:flex items-center gap-6" aria-label="Main">
          {nav.map((n) => (
            <Link key={n.to} to={n.to} activeOptions={{ exact: n.to === "/" }}
              className="text-sm font-medium text-foreground/70 hover:text-orange transition-colors"
              activeProps={{ className: "!text-orange" }}>
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="hidden xl:flex items-center gap-3">
          <Link to="/track" className="inline-flex items-center gap-1.5 text-sm font-semibold text-navy dark:text-white hover:text-orange">
            <PackageSearch className="h-4 w-4" /> Track Parcel
          </Link>
          <Link to="/book" onClick={() => trackEvent("click_book_parcel", { source: "header" })}
            className="inline-flex items-center rounded-full bg-gradient-brand px-5 py-2.5 text-sm font-semibold text-white shadow-brand hover:opacity-95 transition">
            Book a Parcel
          </Link>
        </div>
        <button className="xl:hidden p-2 text-navy dark:text-white" onClick={() => setOpen(!open)} aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open}>
          {open ? <X /> : <Menu />}
        </button>
      </div>
      {open && (
        <div className="xl:hidden border-t border-border bg-background h-[calc(100dvh-4rem)] overflow-y-auto">
          <nav className="container mx-auto px-4 py-4 flex flex-col" aria-label="Mobile">
            {[...nav, { to: "/track", label: "Track a Parcel" } as const].map((n) => (
              <Link key={n.to} to={n.to} onClick={() => setOpen(false)} activeOptions={{ exact: n.to === "/" }}
                className="py-3 text-base font-medium text-foreground/85 border-b border-border/60" activeProps={{ className: "!text-orange" }}>
                {n.label}
              </Link>
            ))}
            <Link to="/book" onClick={() => { setOpen(false); trackEvent("click_book_parcel", { source: "mobile_menu" }); }}
              className="mt-5 rounded-full bg-gradient-brand px-5 py-3.5 text-center font-semibold text-white shadow-brand">
              Book a Parcel
            </Link>
          </nav>
        </div>
      )}
    </header>
  );
}
