import { CheckCircle2, Circle, MapPin, User } from "lucide-react";
import { PARCEL_PROGRESS, PARCEL_STATUS_LABEL, PARCEL_STATUS_TONE, formatDateTime } from "@/lib/format";
import type { ParcelStatus, TrackingEvent } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * Progress bar across the main delivery stages. A stage lights up only if a
 * tracking event for it actually exists — skipped stages are never implied.
 */
export function ProgressSteps({ events, status }: { events: TrackingEvent[]; status: ParcelStatus }) {
  const recorded = new Set(events.map((e) => e.status));
  const shown = PARCEL_PROGRESS.filter((s) => s !== "booking_confirmed" && s !== "received_at_origin");
  return (
    <ol className="grid grid-cols-6 gap-1 sm:gap-2" aria-label="Delivery progress">
      {shown.map((s) => {
        const done = recorded.has(s);
        return (
          <li key={s} className="text-center" aria-current={s === status ? "step" : undefined}>
            <div className={cn("h-1.5 rounded-full", done ? "bg-gradient-brand" : "bg-muted")} />
            <div className={cn("mt-2 text-[10px] sm:text-xs leading-tight", done ? "text-navy font-semibold dark:text-white" : "text-muted-foreground")}>
              {PARCEL_STATUS_LABEL[s].replace(" Branch", "")}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

const DOT = { neutral: "bg-muted-foreground", progress: "bg-orange", success: "bg-emerald-600", warning: "bg-amber-500", danger: "bg-red-600" };

export function TrackingTimeline({ events }: { events: TrackingEvent[] }) {
  return (
    <ol className="relative ml-3 border-l-2 border-border">
      {events.map((e, i) => {
        const latest = i === 0;
        return (
          <li key={`${e.occurred_at}-${i}`} className="relative pl-7 pb-8 last:pb-0">
            <span className={cn("absolute -left-[11px] top-0.5 h-5 w-5 rounded-full ring-4 ring-background flex items-center justify-center text-white",
              DOT[PARCEL_STATUS_TONE[e.status]])}>
              {latest ? <Circle className="h-2 w-2 fill-current" /> : <CheckCircle2 className="h-3 w-3" />}
            </span>
            <div className={cn("rounded-2xl border p-4", latest ? "border-orange/40 bg-orange/5" : "border-border bg-card")}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-navy dark:text-white">{PARCEL_STATUS_LABEL[e.status]}</div>
                <time className="text-xs text-muted-foreground" dateTime={e.occurred_at}>{formatDateTime(e.occurred_at)}</time>
              </div>
              {e.description ? <p className="text-sm text-foreground/80 mt-1">{e.description}</p> : null}
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                {e.location ? <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" /> {e.location}</span> : null}
                {e.recorded_by ? <span className="inline-flex items-center gap-1"><User className="h-3.5 w-3.5" /> {e.recorded_by}</span> : null}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
