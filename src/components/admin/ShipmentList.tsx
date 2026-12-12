import { useEffect, useMemo, useState } from "react";
import { useBranches, useDestinations } from "@/lib/queries";
import { fetchAll, useList, type Filter } from "@/lib/admin/data";
import { downloadCSV, toCSV } from "@/lib/admin/csv";
import type { DateRange } from "@/lib/admin/dates";
import { BOOKING_STATUS_LABEL, PARCEL_STATUS_LABEL, PAYMENT_STATUS_LABEL, PAYMENT_METHOD_LABEL, formatDateTime, formatKES, formatKg } from "@/lib/format";
import type { BookingStatus, ParcelStatus, PaymentStatus } from "@/lib/types";
import { ParcelStatusBadge } from "@/components/site/ui";
import { BookingStatusBadge, DataTable, DateRangeControl, ExportButton, PageHeader, PaymentStatusBadge, SearchBox, aInput, type Column } from "./primitives";
import { ShipmentSheet, type OverviewRow } from "./ShipmentSheet";
import { cn } from "@/lib/utils";

function useDebounced<T>(v: T, ms = 300) {
  const [d, setD] = useState(v);
  useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return d;
}

/** Shared list for Bookings and Parcels: same data, different emphasis and columns. */
export function ShipmentList({ mode, initialSearch, initialBranch, openId, setOpenId }: {
  mode: "bookings" | "parcels"; initialSearch?: string; initialBranch?: string; openId?: string; setOpenId: (id?: string) => void;
}) {
  const { data: branches = [] } = useBranches();
  const { data: destinations = [] } = useDestinations();
  const [search, setSearch] = useState(initialSearch ?? "");
  useEffect(() => { setSearch(initialSearch ?? ""); setPage(0); }, [initialSearch]);
  const debounced = useDebounced(search);
  const [status, setStatus] = useState("");
  const [parcelStatus, setParcelStatus] = useState("");
  const [payment, setPayment] = useState("");
  const [destination, setDestination] = useState("");
  const [branch, setBranch] = useState(initialBranch ?? "");
  useEffect(() => { if (initialBranch) setBranch(initialBranch); }, [initialBranch]);
  const [range, setRange] = useState<DateRange | null>(null);
  const [sort, setSort] = useState({ column: "created_at", asc: false });
  const [page, setPage] = useState(0);
  const pageSize = 25;

  const filters = useMemo<Filter[]>(() => [
    ["status", "eq", status], ["parcel_status", "eq", parcelStatus], ["payment_status", "eq", payment],
    ["arrival_destination_id", "eq", destination],
    ["", "or", branch ? `origin_branch_id.eq.${branch},destination_branch_id.eq.${branch}` : ""],
    ["created_at", "gte", range?.from.toISOString()], ["created_at", "lt", range?.to.toISOString()],
  ], [status, parcelStatus, payment, destination, branch, range]);
  useEffect(() => setPage(0), [filters, debounced]);

  const q = useList<OverviewRow>("booking_overview", { search: debounced, filters, sort, page, pageSize });

  const columns: Column<OverviewRow>[] = mode === "bookings" ? [
    { key: "ref", header: "Booking", sortKey: "booking_reference", cell: (r) => <span className="font-medium text-orange">{r.booking_reference}</span> },
    { key: "date", header: "Created", sortKey: "created_at", cell: (r) => formatDateTime(r.created_at) },
    { key: "sender", header: "Sender", sortKey: "sender_name", cell: (r) => <div><div>{r.sender_name}</div><div className="text-xs text-muted-foreground">{r.sender_phone}</div></div> },
    { key: "route", header: "Route", cell: (r) => <span>{r.origin_branch} → {r.destination}</span> },
    { key: "charge", header: "Charge", sortKey: "delivery_charge", className: "text-right", cell: (r) => r.requires_custom_quote ? <span className="text-amber-600 text-xs font-medium">Quote needed</span> : formatKES(r.delivery_charge) },
    { key: "pay", header: "Payment", cell: (r) => <PaymentStatusBadge status={r.payment_status} /> },
    { key: "status", header: "Status", sortKey: "status", cell: (r) => <BookingStatusBadge status={r.status} /> },
  ] : [
    { key: "trk", header: "Tracking no.", sortKey: "tracking_number", cell: (r) => <span className="font-mono text-xs font-semibold text-orange">{r.tracking_number}</span> },
    { key: "status", header: "Status", sortKey: "parcel_status", cell: (r) => <ParcelStatusBadge status={r.parcel_status} /> },
    { key: "desc", header: "Contents", cell: (r) => <span className="max-w-[180px] truncate inline-block align-bottom">{r.description}</span> },
    { key: "w", header: "Weight", sortKey: "weight_kg", className: "text-right", cell: (r) => formatKg(r.weight_kg) },
    { key: "from", header: "From", cell: (r) => r.origin_branch },
    { key: "to", header: "To", cell: (r) => `${r.destination} · ${r.destination_branch}` },
    { key: "eta", header: "Est. delivery", sortKey: "estimated_delivery_at", cell: (r) => r.estimated_delivery_at ? formatDateTime(r.estimated_delivery_at) : <span className="text-muted-foreground">—</span> },
    { key: "upd", header: "Booked", sortKey: "created_at", cell: (r) => formatDateTime(r.created_at) },
  ];

  async function exportCsv() {
    const rows = await fetchAll<OverviewRow>("booking_overview", { search: debounced, filters, sort });
    downloadCSV(`mzedu-${mode}-${new Date().toISOString().slice(0, 10)}.csv`, toCSV(rows, [
      ["booking_reference", "Booking reference"], ["tracking_number", "Tracking number"], [(r) => formatDateTime(r.created_at), "Created"],
      [(r) => BOOKING_STATUS_LABEL[r.status], "Booking status"], [(r) => PARCEL_STATUS_LABEL[r.parcel_status], "Parcel status"],
      [(r) => PAYMENT_STATUS_LABEL[r.payment_status], "Payment status"], [(r) => PAYMENT_METHOD_LABEL[r.payment_method], "Payment method"],
      ["delivery_charge", "Charge (KSh)"], ["sender_name", "Sender"], ["sender_phone", "Sender phone"], ["receiver_name", "Receiver"],
      ["receiver_phone", "Receiver phone"], ["origin_branch", "Origin branch"], ["destination", "Destination"], ["destination_branch", "Destination branch"],
      ["description", "Contents"], ["weight_kg", "Weight (kg)"], ["declared_value", "Declared value (KSh)"], ["number_of_packages", "Packages"],
    ]));
  }

  const sel = cn(aInput, "w-auto");
  return (
    <>
      <PageHeader title={mode === "bookings" ? "Bookings" : "Parcels"}
        description={mode === "bookings" ? "Review, approve and manage customer bookings." : "Move parcels through the network and keep tracking up to date."}
        actions={<ExportButton onExport={exportCsv} />} />
      <div className="flex flex-col gap-2 mb-4 lg:flex-row lg:flex-wrap lg:items-center">
        <SearchBox value={search} onChange={setSearch} placeholder="Booking ref, tracking no., name, phone" />
        {mode === "bookings" ? (
          <select aria-label="Booking status" className={sel} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>{(Object.keys(BOOKING_STATUS_LABEL) as BookingStatus[]).map((s) => <option key={s} value={s}>{BOOKING_STATUS_LABEL[s]}</option>)}</select>
        ) : (
          <select aria-label="Parcel status" className={sel} value={parcelStatus} onChange={(e) => setParcelStatus(e.target.value)}>
            <option value="">All parcel statuses</option>{(Object.keys(PARCEL_STATUS_LABEL) as ParcelStatus[]).map((s) => <option key={s} value={s}>{PARCEL_STATUS_LABEL[s]}</option>)}</select>
        )}
        {mode === "bookings" ? (
          <select aria-label="Payment status" className={sel} value={payment} onChange={(e) => setPayment(e.target.value)}>
            <option value="">All payments</option>{(Object.keys(PAYMENT_STATUS_LABEL) as PaymentStatus[]).map((s) => <option key={s} value={s}>{PAYMENT_STATUS_LABEL[s]}</option>)}</select>
        ) : null}
        <select aria-label="Destination" className={sel} value={destination} onChange={(e) => setDestination(e.target.value)}>
          <option value="">All destinations</option>{destinations.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
        <select aria-label="Branch" className={sel} value={branch} onChange={(e) => setBranch(e.target.value)}>
          <option value="">All branches</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
        <DateRangeControl value={range} onChange={setRange} allowAll />
      </div>
      {q.isError ? <p className="text-sm text-red-600 mb-3">{(q.error as Error).message}</p> : null}
      <DataTable columns={columns} rows={q.data?.rows ?? []} loading={q.isFetching} sort={sort} onSort={setSort}
        onRowClick={(r) => setOpenId(r.id)} page={page} pageSize={pageSize} total={q.data?.total} onPage={setPage}
        empty={{ title: search || filters.some(([, , v]) => v) ? "No matching records" : `No ${mode} yet`,
          description: search ? "Try a different search or clear the filters." : "New bookings from the website appear here automatically." }} />
      <ShipmentSheet id={openId ?? null} onClose={() => setOpenId(undefined)} initialTab={mode === "parcels" ? "tracking" : "details"} />
    </>
  );
}
