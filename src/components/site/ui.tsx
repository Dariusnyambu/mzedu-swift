import { AlertTriangle, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { supabaseConfigured } from "@/lib/supabase";
import { PARCEL_STATUS_LABEL, PARCEL_STATUS_TONE } from "@/lib/format";
import type { ParcelStatus } from "@/lib/types";

export const inputCls =
  "w-full rounded-xl border border-input bg-background px-4 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-60 aria-[invalid=true]:border-destructive";

export function PageHero({ eyebrow, title, children }: { eyebrow: string; title: string; children?: React.ReactNode }) {
  return (
    <section className="bg-gradient-hero text-white">
      <div className="container mx-auto px-4 py-14 lg:py-20">
        <div className="text-xs font-semibold uppercase tracking-[0.2em] text-orange mb-3">{eyebrow}</div>
        <h1 className="text-4xl lg:text-5xl font-extrabold max-w-3xl leading-tight">{title}</h1>
        {children}
      </div>
    </section>
  );
}

export function SectionHeading({ eyebrow, title, intro, center = true, light = false }: {
  eyebrow: string; title: string; intro?: string; center?: boolean; light?: boolean;
}) {
  return (
    <div className={cn("max-w-2xl mb-10", center && "mx-auto text-center")}>
      <div className="text-xs font-semibold uppercase tracking-[0.2em] text-orange mb-3">{eyebrow}</div>
      <h2 className={cn("text-3xl lg:text-4xl font-extrabold", light ? "text-white" : "text-navy")}>{title}</h2>
      {intro ? <p className={cn("mt-3", light ? "text-white/75" : "text-muted-foreground")}>{intro}</p> : null}
    </div>
  );
}

export function Field({ label, error, hint, children, className, htmlFor }: {
  label: string; error?: string; hint?: string; children: React.ReactNode; className?: string; htmlFor?: string;
}) {
  return (
    <div className={cn("block", className)}>
      <label htmlFor={htmlFor} className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">{label}</label>
      <div className="mt-1.5">{children}</div>
      {error ? <p role="alert" className="mt-1 text-xs font-medium text-destructive">{error}</p>
        : hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

const TONES = {
  neutral: "bg-muted text-foreground/80",
  progress: "bg-navy/10 text-navy dark:bg-white/10 dark:text-white",
  success: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200",
  warning: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200",
  danger: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200",
} as const;

export function Pill({ tone = "neutral", children }: { tone?: keyof typeof TONES; children: React.ReactNode }) {
  return <span className={cn("inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold", TONES[tone])}>{children}</span>;
}

export function ParcelStatusBadge({ status }: { status: ParcelStatus }) {
  return <Pill tone={PARCEL_STATUS_TONE[status]}>{PARCEL_STATUS_LABEL[status]}</Pill>;
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn("h-4 w-4 animate-spin", className)} aria-hidden />;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-2xl bg-muted", className)} />;
}

/** Shown wherever live data is needed but Supabase env vars aren't set. */
export function NotConnectedNotice() {
  if (supabaseConfigured) return null;
  return (
    <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 flex gap-3 dark:bg-amber-950/40 dark:text-amber-100 dark:border-amber-800">
      <AlertTriangle className="h-5 w-5 shrink-0" />
      <p>Online booking and tracking aren&rsquo;t connected yet. Please call or WhatsApp us to book or check on a parcel.</p>
    </div>
  );
}

export function ErrorNote({ children }: { children: React.ReactNode }) {
  return <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{children}</div>;
}
