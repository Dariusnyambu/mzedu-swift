import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search, PackageX, MapPin, Calendar, Package, Clock, ReceiptText } from "lucide-react";
import { SiteLayout } from "@/components/SiteLayout";
import { ErrorNote, NotConnectedNotice, ParcelStatusBadge, PageHero, Skeleton, Spinner } from "@/components/site/ui";
import { ProgressSteps, TrackingTimeline } from "@/components/site/TrackingTimeline";
import { rpc, supabaseConfigured } from "@/lib/supabase";
import { formatDate, formatDateTime } from "@/lib/format";
import { trackEvent } from "@/lib/analytics";
import type { TrackingResult } from "@/lib/types";

type Search = { t?: string };
export const Route = createFileRoute("/track")({
  validateSearch: (s: Record<string, unknown>): Search => ({ t: typeof s.t === "string" && s.t.trim() ? s.t.trim().toUpperCase().slice(0, 40) : undefined }),
  head: () => ({ meta: [
    { title: "Track a Parcel — Mzedu Swift" },
    { name: "description", content: "Track your Mzedu Swift parcel in real time with your tracking number." },
  ] }),
  component: TrackPage,
});

function TrackPage() {
  const { t } = Route.useSearch();
  const navigate = useNavigate();
  const [code, setCode] = useState(t ?? "");
  useEffect(() => setCode(t ?? ""), [t]);

  const q = useQuery({
    queryKey: ["track", t], enabled: !!t && supabaseConfigured, staleTime: 15_000, retry: 1,
    queryFn: () => rpc<TrackingResult>("track_parcel", { p_tracking: t }),
  });
  useEffect(() => { if (q.data) trackEvent("tracking_search", { found: q.data.found }, `trk:${t}`); }, [q.data, t]);

  return (
    <SiteLayout>
      <PageHero eyebrow="Track a parcel" title="Where is my parcel?">
        <form onSubmit={(e) => { e.preventDefault(); if (code.trim()) navigate({ to: "/track", search: { t: code.trim().toUpperCase() } }); }}
          className="mt-8 flex flex-col sm:flex-row gap-3 max-w-2xl">
          <label htmlFor="trk" className="sr-only">Tracking number</label>
          <input id="trk" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="e.g. MZS-2026-123456" autoComplete="off"
            className="flex-1 rounded-full bg-white/10 border border-white/20 px-5 py-4 text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-orange" />
          <button className="rounded-full bg-gradient-brand px-8 py-4 font-semibold shadow-brand inline-flex items-center justify-center gap-2">
            {q.isFetching ? <Spinner /> : <Search className="h-4 w-4" />} Track
          </button>
        </form>
        <p className="mt-3 text-sm text-white/70">Your tracking number is on your booking receipt. <Link to="/receipt" className="underline hover:text-orange">Retrieve a receipt</Link></p>
      </PageHero>

      <section className="container mx-auto px-4 py-12 max-w-4xl space-y-6">
        <NotConnectedNotice />
        {!t ? (
          <div className="text-center text-muted-foreground py-10">
            <Package className="h-12 w-12 mx-auto text-orange/70" />
            <p className="mt-3">Enter your tracking number above to see your parcel&rsquo;s journey.</p>
          </div>
        ) : q.isLoading ? (
          <div className="space-y-4"><Skeleton className="h-40" /><Skeleton className="h-64" /></div>
        ) : q.isError ? (
          <ErrorNote>We couldn&rsquo;t reach the tracking system. Please try again in a moment.</ErrorNote>
        ) : q.data && !q.data.found ? (
          <div className="rounded-3xl border border-border bg-card p-10 text-center">
            <PackageX className="h-12 w-12 mx-auto text-orange" />
            <p className="mt-4 font-semibold text-navy dark:text-white max-w-md mx-auto">{q.data.message}</p>
          </div>
        ) : q.data ? <Result r={q.data} /> : null}
      </section>
    </SiteLayout>
  );
}

function Result({ r }: { r: TrackingResult }) {
  const latest = r.events?.[0];
  return (
    <>
      <div className="rounded-3xl border border-border bg-card p-6 md:p-8 shadow-soft">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-xs uppercase tracking-wider text-muted-foreground">Tracking number</div>
            <div className="font-display text-2xl md:text-3xl font-extrabold text-navy dark:text-white">{r.tracking_number}</div>
          </div>
          <ParcelStatusBadge status={r.status!} />
        </div>
        <div className="mt-6 grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
          <Info icon={MapPin} k="From" v={`${r.origin} · ${r.origin_branch}`} />
          <Info icon={MapPin} k="To" v={`${r.destination} · ${r.destination_branch}`} />
          <Info icon={Calendar} k="Booked" v={formatDate(r.booked_at)} />
          <Info icon={Clock} k="Estimated delivery" v={r.estimated_delivery_at ? formatDate(r.estimated_delivery_at) : "Not yet scheduled"} />
        </div>
        {r.description ? <p className="mt-4 text-sm text-muted-foreground"><Package className="inline h-4 w-4 mr-1" />{r.description}{r.number_of_packages && r.number_of_packages > 1 ? ` · ${r.number_of_packages} packages` : ""}</p> : null}
        <div className="mt-8"><ProgressSteps events={r.events ?? []} status={r.status!} /></div>
        {latest ? (
          <div className="mt-6 rounded-2xl bg-muted/60 p-4 text-sm">
            <span className="font-semibold">Latest update:</span> {latest.description ?? ""} {latest.location ? `— ${latest.location}` : ""} <span className="text-muted-foreground">({formatDateTime(latest.occurred_at)})</span>
          </div>
        ) : null}
      </div>
      <div className="rounded-3xl border border-border bg-card p-6 md:p-8">
        <h2 className="font-bold text-lg text-navy dark:text-white mb-6">Tracking history</h2>
        <TrackingTimeline events={r.events ?? []} />
      </div>
      <p className="text-sm text-muted-foreground text-center"><ReceiptText className="inline h-4 w-4 mr-1" />Need your receipt? <Link to="/receipt" className="text-orange underline">Retrieve it here</Link>.</p>
    </>
  );
}

const Info = ({ icon: Icon, k, v }: { icon: typeof MapPin; k: string; v?: string }) => (
  <div><div className="text-xs text-muted-foreground flex items-center gap-1"><Icon className="h-3.5 w-3.5" />{k}</div><div className="font-semibold mt-0.5">{v ?? "—"}</div></div>
);
