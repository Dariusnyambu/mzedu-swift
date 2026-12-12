import { useState } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Download, Inbox, Search, TrendingDown, TrendingUp, type LucideIcon } from "lucide-react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { Pill, Spinner } from "@/components/site/ui";
import { BOOKING_STATUS_LABEL, PAYMENT_STATUS_LABEL } from "@/lib/format";
import { RANGE_LABEL, customRange, isoDay, presetRange, type DateRange, type RangeKey } from "@/lib/admin/dates";
import type { BookingStatus, PaymentStatus } from "@/lib/types";

export const aInput = "h-9 w-full rounded-lg border border-input bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-60";
export const aBtn = "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-3.5 text-sm font-medium transition disabled:opacity-50 disabled:pointer-events-none";
export const aPrimary = `${aBtn} bg-navy text-white hover:bg-navy/90 dark:bg-orange dark:hover:bg-orange/90`;
export const aSecondary = `${aBtn} border border-border bg-background hover:bg-muted`;
export const aDanger = `${aBtn} bg-red-600 text-white hover:bg-red-700`;

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between mb-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">{title}</h1>
        {description ? <p className="text-sm text-muted-foreground mt-1">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

export function StatCard({ label, value, icon: Icon, change, hint, loading, tone = "default" }: {
  label: string; value: string | number | null | undefined; icon: LucideIcon; change?: number | null; hint?: string;
  loading?: boolean; tone?: "default" | "warning" | "danger" | "success";
}) {
  const toneCls = { default: "bg-navy/8 text-navy dark:bg-white/10 dark:text-white", warning: "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-200",
    danger: "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-200", success: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-200" }[tone];
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="text-xs font-medium text-muted-foreground">{label}</div>
        <div className={cn("h-8 w-8 rounded-lg flex items-center justify-center", toneCls)}><Icon className="h-4 w-4" /></div>
      </div>
      {loading ? <Skeleton className="h-7 w-20 mt-2" /> : <div className="mt-1 text-2xl font-bold tabular-nums">{value ?? "—"}</div>}
      <div className="mt-1 h-4 text-xs">
        {change != null && Number.isFinite(change) ? (
          <span className={cn("inline-flex items-center gap-0.5 font-medium", change >= 0 ? "text-emerald-600" : "text-red-600")}>
            {change >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}{Math.abs(change).toFixed(0)}% vs previous period
          </span>
        ) : hint ? <span className="text-muted-foreground">{hint}</span> : null}
      </div>
    </div>
  );
}

/** Percentage change, or null when there's no previous-period data to compare. */
export const pctChange = (cur?: number | null, prev?: number | null) =>
  cur == null || prev == null || prev === 0 ? null : ((cur - prev) / prev) * 100;

export function DateRangeControl<T extends DateRange | null>({ value, onChange, allowAll }: {
  value: T; onChange: (r: T) => void; allowAll?: boolean;
}) {
  const fallback = presetRange("30d");
  const [from, setFrom] = useState(isoDay((value ?? fallback).from));
  const [to, setTo] = useState(isoDay((value ?? fallback).to));
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select aria-label="Date range" className={cn(aInput, "w-auto")} value={value?.key ?? "all"}
        onChange={(e) => { const k = e.target.value as RangeKey | "all"; onChange((k === "all" ? null : k === "custom" ? customRange(from, to) : presetRange(k)) as T); }}>
        {allowAll ? <option value="all">All time</option> : null}
        {(Object.keys(RANGE_LABEL) as RangeKey[]).map((k) => <option key={k} value={k}>{RANGE_LABEL[k]}</option>)}
      </select>
      {value?.key === "custom" ? (
        <>
          <input type="date" aria-label="From" className={cn(aInput, "w-auto")} value={from} max={to}
            onChange={(e) => { setFrom(e.target.value); if (e.target.value) onChange(customRange(e.target.value, to) as T); }} />
          <span className="text-muted-foreground text-sm">to</span>
          <input type="date" aria-label="To" className={cn(aInput, "w-auto")} value={to} min={from}
            onChange={(e) => { setTo(e.target.value); if (e.target.value) onChange(customRange(from, e.target.value) as T); }} />
        </>
      ) : null}
    </div>
  );
}

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative w-full sm:w-72">
      <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
      <input type="search" aria-label={placeholder} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} className={cn(aInput, "pl-8")} />
    </div>
  );
}

export interface Column<T> { key: string; header: string; cell: (r: T) => React.ReactNode; sortKey?: string; className?: string }

export function DataTable<T extends { id: string }>({ columns, rows, loading, sort, onSort, onRowClick, empty, page, pageSize, total, onPage }: {
  columns: Column<T>[]; rows: T[]; loading?: boolean; sort?: { column: string; asc: boolean }; onSort?: (s: { column: string; asc: boolean }) => void;
  onRowClick?: (r: T) => void; empty: { title: string; description?: string }; page?: number; pageSize?: number; total?: number; onPage?: (p: number) => void;
}) {
  const pages = total != null && pageSize ? Math.max(1, Math.ceil(total / pageSize)) : 1;
  return (
    <div className="rounded-xl border border-border bg-card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground">
            <tr>
              {columns.map((c) => (
                <th key={c.key} scope="col" className={cn("px-4 py-2.5 text-left font-medium whitespace-nowrap", c.className)}
                  aria-sort={sort && c.sortKey === sort.column ? (sort.asc ? "ascending" : "descending") : undefined}>
                  {c.sortKey && onSort ? (
                    <button className="inline-flex items-center gap-1 hover:text-foreground" onClick={() => onSort({ column: c.sortKey!, asc: sort?.column === c.sortKey ? !sort?.asc : false })}>
                      {c.header}{sort?.column === c.sortKey ? (sort.asc ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />) : null}
                    </button>
                  ) : c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {loading && !rows.length ? Array.from({ length: 6 }).map((_, i) => (
              <tr key={i}>{columns.map((c) => <td key={c.key} className="px-4 py-3"><Skeleton className="h-4 w-full max-w-[140px]" /></td>)}</tr>
            )) : rows.map((r) => (
              <tr key={r.id} onClick={onRowClick ? () => onRowClick(r) : undefined}
                onKeyDown={onRowClick ? (e) => { if (e.key === "Enter") onRowClick(r); } : undefined}
                tabIndex={onRowClick ? 0 : undefined}
                className={cn("transition-colors", onRowClick && "cursor-pointer hover:bg-muted/40 focus:bg-muted/40 focus:outline-none", loading && "opacity-60")}>
                {columns.map((c) => <td key={c.key} className={cn("px-4 py-3 whitespace-nowrap", c.className)}>{c.cell(r)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!loading && !rows.length ? <EmptyState {...empty} /> : null}
      {onPage && total != null && total > 0 ? (
        <div className="flex items-center justify-between gap-2 border-t border-border px-4 py-2.5 text-xs text-muted-foreground">
          <span>{page! * pageSize! + 1}–{Math.min(total, (page! + 1) * pageSize!)} of {total.toLocaleString()}</span>
          <div className="flex items-center gap-1">
            <button className={cn(aSecondary, "h-8 px-2")} disabled={page === 0} onClick={() => onPage(page! - 1)} aria-label="Previous page"><ChevronLeft className="h-4 w-4" /></button>
            <span className="px-2">Page {page! + 1} of {pages}</span>
            <button className={cn(aSecondary, "h-8 px-2")} disabled={page! + 1 >= pages} onClick={() => onPage(page! + 1)} aria-label="Next page"><ChevronRight className="h-4 w-4" /></button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function EmptyState({ title, description, icon: Icon = Inbox }: { title: string; description?: string; icon?: LucideIcon }) {
  return (
    <div className="py-14 text-center px-4">
      <Icon className="h-10 w-10 mx-auto text-muted-foreground/50" />
      <div className="mt-3 font-medium">{title}</div>
      {description ? <p className="text-sm text-muted-foreground mt-1 max-w-sm mx-auto">{description}</p> : null}
    </div>
  );
}

export function ConfirmDialog({ open, onOpenChange, title, description, confirmLabel, destructive, onConfirm, busy, children }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; description: string; confirmLabel: string;
  destructive?: boolean; onConfirm: () => void; busy?: boolean; children?: React.ReactNode;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {children}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
          <AlertDialogAction disabled={busy} onClick={(e) => { e.preventDefault(); onConfirm(); }}
            className={destructive ? "bg-red-600 hover:bg-red-700 text-white" : undefined}>
            {busy ? <Spinner /> : null}{confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function BookingStatusBadge({ status }: { status: BookingStatus }) {
  const tone = { pending_review: "warning", confirmed: "progress", completed: "success", rejected: "danger", cancelled: "danger" } as const;
  return <Pill tone={tone[status]}>{BOOKING_STATUS_LABEL[status]}</Pill>;
}
export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const tone = { pending: "warning", paid: "success", failed: "danger", refunded: "neutral", cancelled: "neutral" } as const;
  return <Pill tone={tone[status]}>{PAYMENT_STATUS_LABEL[status]}</Pill>;
}

export function ExportButton({ onExport }: { onExport: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <button className={aSecondary} disabled={busy} onClick={async () => { setBusy(true); try { await onExport(); } finally { setBusy(false); } }}>
      {busy ? <Spinner /> : <Download className="h-4 w-4" />} Export CSV
    </button>
  );
}

export function AField({ label, children, hint, className }: { label: string; children: React.ReactNode; hint?: string; className?: string }) {
  return (
    <label className={cn("block space-y-1", className)}>
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      {children}
      {hint ? <span className="block text-xs text-muted-foreground">{hint}</span> : null}
    </label>
  );
}

export function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="flex justify-between gap-4 py-1.5 text-sm"><dt className="text-muted-foreground shrink-0">{label}</dt><dd className="font-medium text-right break-words min-w-0">{children ?? "—"}</dd></div>;
}
