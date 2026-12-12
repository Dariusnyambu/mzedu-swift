import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Flag, Phone, Mail } from "lucide-react";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { supabase } from "@/lib/supabase";
import { fetchAll, rpcOrThrow, useList, type Filter } from "@/lib/admin/data";
import { downloadCSV, toCSV } from "@/lib/admin/csv";
import { formatDateTime, formatKES, PAYMENT_METHOD_LABEL } from "@/lib/format";
import { useAdmin, RequirePerm } from "@/components/admin/context";
import { AField, BookingStatusBadge, DataTable, ExportButton, PageHeader, PaymentStatusBadge, SearchBox, StatCard, aInput, aPrimary, aSecondary, type Column } from "@/components/admin/primitives";
import { ShipmentSheet, type OverviewRow } from "@/components/admin/ShipmentSheet";
import { Pill, ParcelStatusBadge, Skeleton, Spinner } from "@/components/site/ui";
import { CalendarCheck, Wallet, Clock } from "lucide-react";

export const Route = createFileRoute("/admin/customers")({ component: () => <RequirePerm allow={(p) => p.canSeeCustomers}><Customers /></RequirePerm> });

interface Customer { id: string; full_name: string; phone: string; email: string | null; is_flagged: boolean; flag_reason: string | null; notes: string | null; created_at: string; booking_count: number; total_paid: number; last_booking_at: string | null }

function Customers() {
  const [search, setSearch] = useState("");
  const [deb, setDeb] = useState("");
  useEffect(() => { const t = setTimeout(() => setDeb(search), 300); return () => clearTimeout(t); }, [search]);
  const [flagged, setFlagged] = useState(false);
  const [sort, setSort] = useState({ column: "last_booking_at", asc: false });
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const filters: Filter[] = [["is_flagged", "eq", flagged ? true : undefined]];
  useEffect(() => setPage(0), [deb, flagged]);
  const q = useList<Customer>("customer_overview", { search: deb, filters, sort, page, pageSize: 25 });
  const cols: Column<Customer>[] = [
    { key: "name", header: "Customer", sortKey: "full_name", cell: (c) => <span className="font-medium">{c.full_name} {c.is_flagged ? <Flag className="inline h-3.5 w-3.5 text-red-600" aria-label="Flagged" /> : null}</span> },
    { key: "phone", header: "Phone", cell: (c) => c.phone },
    { key: "email", header: "Email", cell: (c) => c.email ?? <span className="text-muted-foreground">—</span> },
    { key: "n", header: "Bookings", sortKey: "booking_count", className: "text-right", cell: (c) => c.booking_count },
    { key: "paid", header: "Total paid", sortKey: "total_paid", className: "text-right", cell: (c) => formatKES(c.total_paid) },
    { key: "last", header: "Last booking", sortKey: "last_booking_at", cell: (c) => c.last_booking_at ? formatDateTime(c.last_booking_at) : "—" },
    { key: "since", header: "Customer since", sortKey: "created_at", cell: (c) => formatDateTime(c.created_at) },
  ];
  return (
    <>
      <PageHeader title="Customers" description="Senders who have booked with Mzedu Swift." actions={<ExportButton onExport={async () => {
        const rows = await fetchAll<Customer>("customer_overview", { search: deb, filters, sort });
        downloadCSV(`mzedu-customers-${new Date().toISOString().slice(0, 10)}.csv`, toCSV(rows, [["full_name", "Name"], ["phone", "Phone"], ["email", "Email"],
          ["booking_count", "Bookings"], ["total_paid", "Total paid (KSh)"], [(c) => c.last_booking_at ? formatDateTime(c.last_booking_at) : "", "Last booking"],
          [(c) => (c.is_flagged ? "Yes" : ""), "Flagged"], ["flag_reason", "Flag reason"]]));
      }} />} />
      <div className="flex flex-wrap gap-2 mb-4 items-center">
        <SearchBox value={search} onChange={setSearch} placeholder="Name, phone or email" />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={flagged} onChange={(e) => setFlagged(e.target.checked)} /> Flagged only</label>
      </div>
      <DataTable columns={cols} rows={q.data?.rows ?? []} loading={q.isFetching} sort={sort} onSort={setSort} page={page} pageSize={25} total={q.data?.total} onPage={setPage}
        onRowClick={(c) => setOpen(c.id)} empty={{ title: search ? "No matching customers" : "No customers yet", description: "Customers are created automatically when someone books." }} />
      <CustomerSheet id={open} onClose={() => setOpen(null)} />
    </>
  );
}

function CustomerSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { perms } = useAdmin();
  const qc = useQueryClient();
  const [shipment, setShipment] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ["customer", id], enabled: !!id,
    queryFn: async () => {
      const [{ data: c }, { data: bookings }] = await Promise.all([
        supabase.from("customer_overview").select("*").eq("id", id!).maybeSingle(),
        supabase.from("booking_overview").select("*").eq("customer_id", id!).order("created_at", { ascending: false }),
      ]);
      const ids = (bookings ?? []).map((b) => b.id);
      const { data: payments } = ids.length ? await supabase.from("payment_overview").select("*").in("booking_id", ids).order("created_at", { ascending: false }) : { data: [] };
      return { c: c as Customer | null, bookings: (bookings ?? []) as OverviewRow[], payments: payments ?? [] };
    },
  });
  const [flag, setFlag] = useState(false); const [reason, setReason] = useState(""); const [notes, setNotes] = useState("");
  useEffect(() => { if (q.data?.c) { setFlag(q.data.c.is_flagged); setReason(q.data.c.flag_reason ?? ""); setNotes(q.data.c.notes ?? ""); } }, [q.data?.c]);
  const save = useMutation({
    mutationFn: () => rpcOrThrow("admin_update_customer", { p_customer: id, p_flagged: flag, p_reason: reason, p_notes: notes }),
    onSuccess: () => { toast.success("Customer updated"); qc.invalidateQueries({ queryKey: ["customer", id] }); qc.invalidateQueries({ queryKey: ["list"] }); },
    onError: (e) => toast.error((e as Error).message),
  });
  const c = q.data?.c;
  return (
    <Sheet open={!!id} onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent side="right" className="w-full sm:max-w-2xl overflow-y-auto">
        {q.isLoading || !c ? <div className="space-y-3 pt-6"><SheetTitle className="sr-only">Customer details</SheetTitle><Skeleton className="h-10" /><Skeleton className="h-40" /></div> : (
          <>
            <SheetHeader className="text-left"><SheetTitle>{c.full_name} {c.is_flagged ? <Pill tone="danger">Flagged</Pill> : null}</SheetTitle>
              <SheetDescription className="flex flex-wrap gap-4"><a href={`tel:${c.phone}`} className="inline-flex items-center gap-1 text-orange"><Phone className="h-3.5 w-3.5" />{c.phone}</a>
                {c.email ? <a href={`mailto:${c.email}`} className="inline-flex items-center gap-1 text-orange"><Mail className="h-3.5 w-3.5" />{c.email}</a> : null}</SheetDescription></SheetHeader>
            <div className="grid grid-cols-3 gap-3 mt-5">
              <StatCard label="Bookings" value={c.booking_count} icon={CalendarCheck} />
              <StatCard label="Total paid" value={formatKES(c.total_paid)} icon={Wallet} />
              <StatCard label="Last booking" value={c.last_booking_at ? formatDateTime(c.last_booking_at).split(",")[0] : "—"} icon={Clock} />
            </div>
            <h3 className="font-semibold mt-6 mb-2">Booking & parcel history</h3>
            <ul className="divide-y divide-border rounded-xl border border-border">{q.data!.bookings.map((b) => (
              <li key={b.id}><button className="w-full text-left p-3 hover:bg-muted/40 flex flex-wrap items-center gap-2 justify-between" onClick={() => setShipment(b.id)}>
                <div><div className="font-medium text-sm">{b.booking_reference} <span className="font-mono text-xs text-muted-foreground">{b.tracking_number}</span></div>
                  <div className="text-xs text-muted-foreground">{formatDateTime(b.created_at)} · {b.origin_branch} → {b.destination} · {b.receiver_name}</div></div>
                <div className="flex gap-1.5"><BookingStatusBadge status={b.status} /><ParcelStatusBadge status={b.parcel_status} /></div></button></li>))}</ul>
            <h3 className="font-semibold mt-6 mb-2">Payment history</h3>
            {!q.data!.payments.length ? <p className="text-sm text-muted-foreground">No payments.</p> : (
              <ul className="divide-y divide-border rounded-xl border border-border">{(q.data!.payments as any[]).map((p) => (
                <li key={p.id} className="p-3 flex items-center justify-between text-sm"><div><div className="font-medium">{formatKES(p.amount)} · {PAYMENT_METHOD_LABEL[p.method as keyof typeof PAYMENT_METHOD_LABEL]}</div>
                  <div className="text-xs text-muted-foreground">{p.booking_reference} · {p.provider_transaction_id ?? "no reference"} · {formatDateTime(p.paid_at ?? p.created_at)}</div></div><PaymentStatusBadge status={p.status} /></li>))}</ul>
            )}
            {perms.isAdmin ? (
              <form className="mt-6 rounded-xl border border-border p-4 space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
                <div className="font-semibold text-sm">Record flags & notes</div>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={flag} onChange={(e) => setFlag(e.target.checked)} /> Flag this customer (problematic or duplicate record)</label>
                {flag ? <AField label="Reason"><input className={aInput} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Duplicate of 0712… record" /></AField> : null}
                <AField label="Internal notes"><textarea className={aInput + " h-20 py-2"} value={notes} onChange={(e) => setNotes(e.target.value)} /></AField>
                <div className="flex gap-2"><button className={aPrimary} disabled={save.isPending}>{save.isPending ? <Spinner /> : null}Save</button>
                  <button type="button" className={aSecondary} onClick={onClose}>Close</button></div>
              </form>
            ) : null}
            <ShipmentSheet id={shipment} onClose={() => setShipment(null)} />
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
