import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Wallet, CheckCircle2, Hourglass, XCircle, Undo2, Smartphone, CreditCard, Banknote } from "lucide-react";
import { toast } from "sonner";
import { RequirePerm, useAdmin } from "@/components/admin/context";
import { AField, ConfirmDialog, DataTable, DateRangeControl, ExportButton, PageHeader, PaymentStatusBadge, SearchBox, StatCard, aInput, aSecondary, type Column } from "@/components/admin/primitives";
import { ShipmentSheet } from "@/components/admin/ShipmentSheet";
import { fetchAll, rpcOrThrow, useList, type Filter } from "@/lib/admin/data";
import { downloadCSV, toCSV } from "@/lib/admin/csv";
import { presetRange, type DateRange } from "@/lib/admin/dates";
import { useSetting } from "@/lib/queries";
import { formatDateTime, formatKES, PAYMENT_METHOD_LABEL, PAYMENT_STATUS_LABEL } from "@/lib/format";
import type { PaymentMethod, PaymentStatus } from "@/lib/types";
import { Pill } from "@/components/site/ui";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/admin/payments")({ component: () => <RequirePerm allow={(p) => p.canSeePayments}><Payments /></RequirePerm> });

interface Pay { id: string; booking_id: string; booking_reference: string; sender_name: string; method: PaymentMethod; provider: string; amount: number; status: PaymentStatus;
  provider_transaction_id: string | null; failure_reason: string | null; paid_at: string | null; created_at: string; origin_branch: string; recorded_by_name: string | null }

function Payments() {
  const { perms } = useAdmin();
  const qc = useQueryClient();
  const cfg = useSetting<{ mpesa_stk_enabled: boolean; card_enabled: boolean; cash_enabled: boolean; provider: string }>("payment_config", { mpesa_stk_enabled: false, card_enabled: false, cash_enabled: true, provider: "daraja" }).value;
  const [range, setRange] = useState<DateRange>(() => presetRange("30d"));
  const [status, setStatus] = useState(""); const [method, setMethod] = useState("");
  const [search, setSearch] = useState(""); const [deb, setDeb] = useState("");
  useEffect(() => { const t = setTimeout(() => setDeb(search), 300); return () => clearTimeout(t); }, [search]);
  const [sort, setSort] = useState({ column: "created_at", asc: false });
  const [page, setPage] = useState(0);
  const [booking, setBooking] = useState<string | null>(null);
  const [refund, setRefund] = useState<Pay | null>(null);
  const [reason, setReason] = useState("");
  const dateFilters: Filter[] = [["created_at", "gte", range.from.toISOString()], ["created_at", "lt", range.to.toISOString()]];
  const filters: Filter[] = [...dateFilters, ["status", "eq", status], ["method", "eq", method]];
  useEffect(() => setPage(0), [deb, status, method, range]);
  const list = useList<Pay>("payment_overview", { search: deb, filters, sort, page, pageSize: 25 });

  const summary = useQuery({
    queryKey: ["pay-summary", range.from.toISOString(), range.to.toISOString()],
    queryFn: () => fetchAll<Pay>("payment_overview", { filters: dateFilters }),
  });
  const agg = useMemo(() => {
    const rows = summary.data ?? [];
    const sum = (s: PaymentStatus) => rows.filter((r) => r.status === s).reduce((a, r) => a + Number(r.amount), 0);
    const cnt = (s: PaymentStatus) => rows.filter((r) => r.status === s).length;
    return { revenue: sum("paid"), paid: cnt("paid"), pending: sum("pending"), pendingN: cnt("pending"), failed: cnt("failed"), refunded: sum("refunded"), refundedN: cnt("refunded") };
  }, [summary.data]);

  const doRefund = useMutation({
    mutationFn: () => rpcOrThrow("record_refund", { p_payment: refund!.id, p_reason: reason }),
    onSuccess: () => { toast.success("Refund recorded"); setRefund(null); setReason(""); qc.invalidateQueries({ queryKey: ["list"] }); qc.invalidateQueries({ queryKey: ["pay-summary"] }); },
    onError: (e) => toast.error((e as Error).message),
  });

  const cols: Column<Pay>[] = [
    { key: "date", header: "Date", sortKey: "created_at", cell: (p) => formatDateTime(p.paid_at ?? p.created_at) },
    { key: "ref", header: "Booking", sortKey: "booking_reference", cell: (p) => <button className="text-orange font-medium" onClick={(e) => { e.stopPropagation(); setBooking(p.booking_id); }}>{p.booking_reference}</button> },
    { key: "who", header: "Customer", cell: (p) => p.sender_name },
    { key: "method", header: "Method", cell: (p) => PAYMENT_METHOD_LABEL[p.method] },
    { key: "txn", header: "Transaction ref.", cell: (p) => <span className="font-mono text-xs">{p.provider_transaction_id ?? "—"}</span> },
    { key: "amt", header: "Amount", sortKey: "amount", className: "text-right", cell: (p) => formatKES(p.amount) },
    { key: "status", header: "Status", sortKey: "status", cell: (p) => <PaymentStatusBadge status={p.status} /> },
    { key: "by", header: "Recorded by", cell: (p) => p.recorded_by_name ?? (p.provider === "manual" ? "—" : p.provider) },
    ...(perms.isFinance ? [{ key: "act", header: "", cell: (p: Pay) => p.status === "paid" ? <button className={cn(aSecondary, "h-7 text-xs")} onClick={(e) => { e.stopPropagation(); setRefund(p); }}><Undo2 className="h-3.5 w-3.5" />Refund</button> : null }] : []),
  ];

  return (
    <>
      <PageHeader title="Payments" description="Every payment record, reconciled against bookings." actions={<>
        <DateRangeControl value={range} onChange={setRange} />
        <ExportButton onExport={async () => {
          const rows = await fetchAll<Pay>("payment_overview", { search: deb, filters, sort });
          downloadCSV(`mzedu-payments-${new Date().toISOString().slice(0, 10)}.csv`, toCSV(rows, [[(p) => formatDateTime(p.paid_at ?? p.created_at), "Date"], ["booking_reference", "Booking"],
            ["sender_name", "Customer"], [(p) => PAYMENT_METHOD_LABEL[p.method], "Method"], ["provider", "Provider"], ["provider_transaction_id", "Transaction ref"],
            ["amount", "Amount (KSh)"], [(p) => PAYMENT_STATUS_LABEL[p.status], "Status"], ["origin_branch", "Branch"], ["recorded_by_name", "Recorded by"], ["failure_reason", "Note"]]));
        }} /></>} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <StatCard label="Revenue received" value={formatKES(agg.revenue)} icon={Wallet} loading={summary.isLoading} hint={`${agg.paid} paid payments`} tone="success" />
        <StatCard label="Pending" value={formatKES(agg.pending)} icon={Hourglass} loading={summary.isLoading} hint={`${agg.pendingN} awaiting payment`} tone={agg.pendingN ? "warning" : "default"} />
        <StatCard label="Failed" value={agg.failed} icon={XCircle} loading={summary.isLoading} tone={agg.failed ? "danger" : "default"} />
        <StatCard label="Refunded" value={formatKES(agg.refunded)} icon={Undo2} loading={summary.isLoading} hint={`${agg.refundedN} refunds`} />
      </div>
      <div className="rounded-xl border border-border bg-card p-4 mb-4 flex flex-wrap gap-x-6 gap-y-2 text-sm items-center">
        <span className="font-semibold">Payment channels</span>
        <span className="inline-flex items-center gap-1.5"><Banknote className="h-4 w-4" />Cash {cfg.cash_enabled ? <Pill tone="success">On</Pill> : <Pill>Off</Pill>}</span>
        <span className="inline-flex items-center gap-1.5"><Smartphone className="h-4 w-4" />M-Pesa STK push {cfg.mpesa_stk_enabled ? <Pill tone="success">On</Pill> : <Pill tone="warning">Not configured</Pill>}</span>
        <span className="inline-flex items-center gap-1.5"><CreditCard className="h-4 w-4" />Card {cfg.card_enabled ? <Pill tone="success">On</Pill> : <Pill tone="warning">Not configured</Pill>}</span>
        {!cfg.mpesa_stk_enabled ? <span className="text-xs text-muted-foreground basis-full">Online M-Pesa needs Daraja credentials set as Edge Function secrets (see supabase/README.md). Until then, record M-Pesa and cash payments manually from the booking.</span> : null}
      </div>
      <div className="flex flex-wrap gap-2 mb-4">
        <SearchBox value={search} onChange={setSearch} placeholder="Booking ref, M-Pesa code, customer" />
        <select aria-label="Status" className={cn(aInput, "w-auto")} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>{(Object.keys(PAYMENT_STATUS_LABEL) as PaymentStatus[]).map((s) => <option key={s} value={s}>{PAYMENT_STATUS_LABEL[s]}</option>)}</select>
        <select aria-label="Method" className={cn(aInput, "w-auto")} value={method} onChange={(e) => setMethod(e.target.value)}>
          <option value="">All methods</option>{(Object.keys(PAYMENT_METHOD_LABEL) as PaymentMethod[]).map((m) => <option key={m} value={m}>{PAYMENT_METHOD_LABEL[m]}</option>)}</select>
      </div>
      <DataTable columns={cols} rows={list.data?.rows ?? []} loading={list.isFetching} sort={sort} onSort={setSort} page={page} pageSize={25} total={list.data?.total} onPage={setPage}
        onRowClick={(p) => setBooking(p.booking_id)} empty={{ title: "No payments in this period", description: "Payments appear when a booking is priced, and are marked paid only once confirmed." }} />
      <ShipmentSheet id={booking} onClose={() => setBooking(null)} initialTab="payments" />
      <ConfirmDialog open={!!refund} onOpenChange={(o) => { if (!o) setRefund(null); }} title={`Refund ${refund ? formatKES(refund.amount) : ""}?`}
        description="Record a refund only after the money has actually been returned to the customer. The original payment record is kept." confirmLabel="Record refund" destructive
        busy={doRefund.isPending} onConfirm={() => { if (!reason.trim()) { toast.error("Enter a reason"); return; } doRefund.mutate(); }}>
        <AField label="Reason (required)"><input className={aInput} value={reason} onChange={(e) => setReason(e.target.value)} /></AField>
      </ConfirmDialog>
    </>
  );
}
