import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { eachDayOfInterval, format } from "date-fns";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import {
  CalendarCheck, CalendarClock, Package, Clock, Truck, PackageCheck, AlertTriangle, XCircle, Wallet, Hourglass,
  BadgeCheck, Users, Building2, ArrowRight,
} from "lucide-react";
import { DateRangeControl, PageHeader, StatCard, pctChange, BookingStatusBadge, DataTable, EmptyState } from "@/components/admin/primitives";
import { useAdmin } from "@/components/admin/context";
import { presetRange, type DateRange } from "@/lib/admin/dates";
import { rpcOrThrow, useList } from "@/lib/admin/data";
import { formatDateTime, formatKES, PARCEL_STATUS_LABEL, PAYMENT_METHOD_LABEL } from "@/lib/format";
import type { BookingStatus, ParcelStatus, PaymentMethod } from "@/lib/types";
import { ParcelStatusBadge, Skeleton } from "@/components/site/ui";

export const Route = createFileRoute("/admin/")({ component: Overview });

type Stats = {
  total_bookings: number; prev_total_bookings: number; today_bookings: number; awaiting_processing: number; in_transit: number;
  delivered: number; delayed: number; cancelled: number; revenue: number | null; prev_revenue: number | null; pending_payments: number;
  paid_bookings: number; total_customers: number; active_branches: number;
  bookings_by_day: { day: string; count: number; revenue: number }[];
  status_distribution: Partial<Record<ParcelStatus, number>>;
  top_destinations: { name: string; count: number }[];
  branch_performance: { name: string; count: number }[];
  payment_methods: Partial<Record<PaymentMethod, number>>;
};
const COLORS = ["#F26A1B", "#0B1F5C", "#3B82F6", "#10B981", "#F59E0B", "#8B5CF6", "#EF4444", "#64748B", "#14B8A6", "#EC4899"];
const tick = { fontSize: 11, fill: "var(--color-muted-foreground, #64748b)" };

function Overview() {
  const { perms, access } = useAdmin();
  const [range, setRange] = useState<DateRange>(() => presetRange("30d"));
  const q = useQuery({
    queryKey: ["dashboard", range.from.toISOString(), range.to.toISOString()],
    queryFn: () => rpcOrThrow<Stats>("dashboard_stats", { p_from: range.from.toISOString(), p_to: range.to.toISOString() }),
  });
  const s = q.data;
  const recent = useList<{ id: string; booking_reference: string; tracking_number: string; sender_name: string; destination: string; status: BookingStatus; parcel_status: ParcelStatus; created_at: string; delivery_charge: number | null }>(
    "booking_overview", { sort: { column: "created_at", asc: false }, page: 0, pageSize: 6 });

  const daily = useMemo(() => {
    if (!s) return [];
    const map = new Map(s.bookings_by_day.map((d) => [d.day, d]));
    const days = eachDayOfInterval({ start: range.from, end: range.to > new Date() ? new Date() : range.to });
    return days.map((d) => { const k = format(d, "yyyy-MM-dd"); const v = map.get(k); return { day: format(d, days.length > 60 ? "d MMM" : "d MMM"), bookings: v?.count ?? 0, revenue: Number(v?.revenue ?? 0) }; });
  }, [s, range]);
  const monthly = useMemo(() => {
    const m = new Map<string, number>();
    for (const d of s?.bookings_by_day ?? []) { const k = format(new Date(`${d.day}T00:00:00`), "MMM yyyy"); m.set(k, (m.get(k) ?? 0) + d.count); }
    return [...m].map(([month, parcels]) => ({ month, parcels }));
  }, [s]);
  const statusData = Object.entries(s?.status_distribution ?? {}).map(([k, v]) => ({ name: PARCEL_STATUS_LABEL[k as ParcelStatus], value: v }));
  const payData = Object.entries(s?.payment_methods ?? {}).map(([k, v]) => ({ name: PAYMENT_METHOD_LABEL[k as PaymentMethod], value: v }));
  const loading = q.isLoading;
  const hasData = (s?.total_bookings ?? 0) > 0;

  return (
    <>
      <PageHeader title={`Welcome back${access.full_name ? `, ${access.full_name.split(" ")[0]}` : ""}`}
        description={perms.isAdmin || perms.isFinance ? "Network-wide performance." : "Showing your branch's activity."}
        actions={<DateRangeControl value={range} onChange={setRange} />} />
      {q.isError ? <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 mb-6">Couldn&rsquo;t load statistics: {(q.error as Error).message}</div> : null}

      <div className="grid grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3">
        <StatCard label="Bookings (period)" value={s?.total_bookings} icon={CalendarCheck} loading={loading} change={pctChange(s?.total_bookings, s?.prev_total_bookings)} />
        <StatCard label="Today's bookings" value={s?.today_bookings} icon={CalendarClock} loading={loading} />
        <StatCard label="Awaiting processing" value={s?.awaiting_processing} icon={Clock} loading={loading} tone={s?.awaiting_processing ? "warning" : "default"} hint="All open parcels" />
        <StatCard label="In transit" value={s?.in_transit} icon={Truck} loading={loading} hint="All open parcels" />
        <StatCard label="Delivered (period)" value={s?.delivered} icon={PackageCheck} loading={loading} tone="success" />
        <StatCard label="Delayed" value={s?.delayed} icon={AlertTriangle} loading={loading} tone={s?.delayed ? "danger" : "default"} hint="All open parcels" />
        <StatCard label="Cancelled / rejected" value={s?.cancelled} icon={XCircle} loading={loading} />
        {perms.isFinance ? <StatCard label="Revenue received" value={s ? formatKES(s.revenue) : undefined} icon={Wallet} loading={loading} change={pctChange(s?.revenue, s?.prev_revenue)} /> : null}
        <StatCard label="Pending payments" value={s?.pending_payments} icon={Hourglass} loading={loading} tone={s?.pending_payments ? "warning" : "default"} />
        <StatCard label="Paid bookings" value={s?.paid_bookings} icon={BadgeCheck} loading={loading} />
        <StatCard label="Customers" value={s?.total_customers} icon={Users} loading={loading} />
        <StatCard label="Active branches" value={s?.active_branches} icon={Building2} loading={loading} />
        <StatCard label="Total parcels (period)" value={s?.total_bookings} icon={Package} loading={loading} hint="One parcel per booking" />
      </div>

      {!loading && !hasData ? (
        <div className="mt-6 rounded-xl border border-border bg-card"><EmptyState title="No bookings in this period" description="Charts will appear here once bookings are made. Try a wider date range." /></div>
      ) : (
        <div className="mt-6 grid gap-4 xl:grid-cols-3">
          <ChartCard title="Bookings over time" className="xl:col-span-2" loading={loading}>
            <AreaChart data={daily} margin={{ left: -20, right: 8, top: 8 }}>
              <defs><linearGradient id="gB" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#F26A1B" stopOpacity={0.35} /><stop offset="100%" stopColor="#F26A1B" stopOpacity={0} /></linearGradient></defs>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
              <XAxis dataKey="day" tick={tick} tickLine={false} axisLine={false} minTickGap={24} />
              <YAxis allowDecimals={false} tick={tick} tickLine={false} axisLine={false} />
              <Tooltip /><Area dataKey="bookings" name="Bookings" stroke="#F26A1B" fill="url(#gB)" strokeWidth={2} isAnimationActive={false} />
            </AreaChart>
          </ChartCard>
          <ChartCard title="Delivery status" loading={loading} empty={!statusData.length}>
            <PieChart><Pie data={statusData} dataKey="value" nameKey="name" innerRadius="55%" outerRadius="85%" paddingAngle={2} isAnimationActive={false}>
              {statusData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie><Tooltip /></PieChart>
            <Legend items={statusData} />
          </ChartCard>
          {perms.isFinance ? (
            <ChartCard title="Revenue received (KSh)" className="xl:col-span-2" loading={loading}>
              <LineChart data={daily} margin={{ left: 0, right: 8, top: 8 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="day" tick={tick} tickLine={false} axisLine={false} minTickGap={24} />
                <YAxis tick={tick} tickLine={false} axisLine={false} />
                <Tooltip formatter={(v: number) => formatKES(v)} /><Line dataKey="revenue" name="Revenue" stroke="#0B1F5C" strokeWidth={2} dot={false} isAnimationActive={false} />
              </LineChart>
            </ChartCard>
          ) : null}
          <ChartCard title="Payment methods" loading={loading} empty={!payData.length}>
            <PieChart><Pie data={payData} dataKey="value" nameKey="name" outerRadius="85%" isAnimationActive={false}>
              {payData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie><Tooltip /></PieChart>
            <Legend items={payData} />
          </ChartCard>
          <ChartCard title="Most popular destinations" loading={loading} empty={!s?.top_destinations.length}>
            <BarChart data={s?.top_destinations ?? []} layout="vertical" margin={{ left: 10, right: 12 }}>
              <XAxis type="number" allowDecimals={false} tick={tick} hide /><YAxis type="category" dataKey="name" tick={tick} width={80} tickLine={false} axisLine={false} />
              <Tooltip /><Bar dataKey="count" name="Bookings" fill="#F26A1B" radius={[0, 4, 4, 0]} isAnimationActive={false} />
            </BarChart>
          </ChartCard>
          <ChartCard title="Branch performance (bookings originated)" loading={loading} empty={!s?.branch_performance.length}>
            <BarChart data={s?.branch_performance ?? []} margin={{ left: -20, right: 8 }}>
              <XAxis dataKey="name" tick={tick} interval={0} angle={-20} textAnchor="end" height={56} tickLine={false} axisLine={false} />
              <YAxis allowDecimals={false} tick={tick} tickLine={false} axisLine={false} /><Tooltip /><Bar dataKey="count" name="Bookings" fill="#0B1F5C" radius={[4, 4, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ChartCard>
          <ChartCard title="Monthly parcel volume" loading={loading} empty={!monthly.length}>
            <BarChart data={monthly} margin={{ left: -20, right: 8 }}>
              <XAxis dataKey="month" tick={tick} tickLine={false} axisLine={false} /><YAxis allowDecimals={false} tick={tick} tickLine={false} axisLine={false} />
              <Tooltip /><Bar dataKey="parcels" name="Parcels" fill="#3B82F6" radius={[4, 4, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ChartCard>
        </div>
      )}

      <div className="mt-6">
        <div className="flex items-center justify-between mb-3"><h2 className="font-semibold">Latest bookings</h2>
          <Link to="/admin/bookings" className="text-sm text-orange font-medium inline-flex items-center gap-1">View all <ArrowRight className="h-3.5 w-3.5" /></Link></div>
        <DataTable rows={recent.data?.rows ?? []} loading={recent.isLoading} empty={{ title: "No bookings yet" }}
          columns={[
            { key: "ref", header: "Booking", cell: (r) => <Link to="/admin/bookings" search={{ id: r.id }} className="font-medium text-orange">{r.booking_reference}</Link> },
            { key: "trk", header: "Tracking", cell: (r) => <span className="font-mono text-xs">{r.tracking_number}</span> },
            { key: "sender", header: "Sender", cell: (r) => r.sender_name },
            { key: "dest", header: "Destination", cell: (r) => r.destination },
            { key: "status", header: "Booking", cell: (r) => <BookingStatusBadge status={r.status} /> },
            { key: "parcel", header: "Parcel", cell: (r) => <ParcelStatusBadge status={r.parcel_status} /> },
            { key: "date", header: "Created", cell: (r) => formatDateTime(r.created_at) },
          ]} />
      </div>
    </>
  );
}

function ChartCard({ title, children, className, loading, empty }: { title: string; children: React.ReactNode; className?: string; loading?: boolean; empty?: boolean }) {
  const [chart, ...rest] = Array.isArray(children) ? children : [children];
  return (
    <div className={`rounded-xl border border-border bg-card p-4 ${className ?? ""}`}>
      <h3 className="text-sm font-semibold mb-3">{title}</h3>
      {loading ? <Skeleton className="h-56" /> : empty ? <div className="h-56 flex items-center justify-center text-sm text-muted-foreground">No data for this period</div>
        : <><div className="h-56"><ResponsiveContainer width="100%" height="100%">{chart as React.ReactElement}</ResponsiveContainer></div>{rest}</>}
    </div>
  );
}
function Legend({ items }: { items: { name: string; value: number }[] }) {
  return <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">{items.map((d, i) => (
    <li key={d.name} className="flex items-center gap-1.5 min-w-0"><span className="h-2 w-2 rounded-full shrink-0" style={{ background: COLORS[i % COLORS.length] }} />
      <span className="truncate text-muted-foreground">{d.name}</span><span className="ml-auto font-medium">{d.value}</span></li>))}</ul>;
}
