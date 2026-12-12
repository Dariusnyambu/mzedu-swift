import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  CheckCircle2, XCircle, Ban, PencilLine, RefreshCw, Download, Printer, Tag, FileSignature, Wallet, BadgeDollarSign,
  MapPinned, History, AlertTriangle,
} from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/lib/supabase";
import { rpcOrThrow } from "@/lib/admin/data";
import { useBranches, useCompany, useRoutes } from "@/lib/queries";
import { formatDateTime, formatKES, formatKg, PARCEL_STATUS_LABEL, PAYMENT_METHOD_LABEL } from "@/lib/format";
import type { BookingStatus, ParcelStatus, PaymentMethod, PaymentStatus, Receipt } from "@/lib/types";
import { ParcelStatusBadge, Skeleton, Spinner } from "@/components/site/ui";
import { TrackingTimeline } from "@/components/site/TrackingTimeline";
import { useAdmin } from "./context";
import { AField, BookingStatusBadge, ConfirmDialog, DetailRow, PaymentStatusBadge, aInput, aPrimary, aSecondary, aDanger } from "./primitives";

export interface OverviewRow {
  id: string; booking_reference: string; receipt_number: string; created_at: string; status: BookingStatus; payment_status: PaymentStatus;
  payment_method: PaymentMethod; delivery_charge: number | null; requires_custom_quote: boolean; customer_id: string; status_reason: string | null;
  sender_name: string; sender_phone: string; sender_email: string | null; pickup_location: string;
  receiver_name: string; receiver_phone: string; receiver_email: string | null; delivery_address: string | null;
  origin_branch_id: string; origin_branch: string; destination_branch_id: string; destination_branch: string;
  origin: string; destination: string; route_id: string | null; route_name: string | null;
  parcel_id: string; tracking_number: string; parcel_status: ParcelStatus; description: string; weight_kg: number; declared_value: number;
  number_of_packages: number; special_instructions: string | null; estimated_delivery_at: string | null; delivery_attempts: number;
  delivered_at: string | null; current_branch_id: string | null;
}

const STATUS_CHOICES: ParcelStatus[] = [
  "received_at_origin", "dispatched", "in_transit", "arrived_at_destination", "out_for_delivery", "delivered",
  "delivery_attempted", "delayed", "on_hold", "returned_to_sender",
];
const CLOSED: BookingStatus[] = ["completed", "cancelled", "rejected"];

function useInvalidate(id: string) {
  const qc = useQueryClient();
  return () => Promise.all([
    qc.invalidateQueries({ queryKey: ["shipment", id] }), qc.invalidateQueries({ queryKey: ["list"] }),
    qc.invalidateQueries({ queryKey: ["dashboard"] }), qc.invalidateQueries({ queryKey: ["admin-notifications"] }),
  ]);
}

export function ShipmentSheet({ id, onClose, initialTab = "details" }: { id: string | null; onClose: () => void; initialTab?: string }) {
  return (
    <Sheet open={!!id} onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent side="right" className="w-full sm:max-w-2xl overflow-y-auto p-0">
        <SheetTitle className="sr-only">Shipment details</SheetTitle>
        {id ? <ShipmentBody id={id} initialTab={initialTab} /> : null}
      </SheetContent>
    </Sheet>
  );
}

function ShipmentBody({ id, initialTab }: { id: string; initialTab: string }) {
  const { perms } = useAdmin();
  const company = useCompany();
  const invalidate = useInvalidate(id);
  const q = useQuery({
    queryKey: ["shipment", id],
    queryFn: async () => {
      const { data: row, error } = await supabase.from("booking_overview").select("*").eq("id", id).maybeSingle();
      if (error) throw error;
      if (!row) return null;
      const [ev, pay, audit] = await Promise.all([
        supabase.from("tracking_events").select("*").eq("parcel_id", row.parcel_id).order("occurred_at", { ascending: false }).order("id", { ascending: false }),
        supabase.from("payments").select("*").eq("booking_id", id).order("created_at", { ascending: false }),
        perms.isAdmin ? supabase.from("audit_logs").select("id,action,created_at,new_data,actor_id").in("entity_id", [id, row.parcel_id]).order("created_at", { ascending: false }).limit(50) : Promise.resolve({ data: [] }),
      ]);
      return { row: row as OverviewRow, events: ev.data ?? [], payments: pay.data ?? [], audit: (audit as { data: unknown[] | null }).data ?? [] };
    },
  });
  const [dialog, setDialog] = useState<null | "confirm" | "reject" | "cancel" | "edit" | "status" | "payment" | "charge" | "parcel">(null);
  const [pdfBusy, setPdfBusy] = useState<string | null>(null);

  if (q.isLoading) return <div className="p-6 space-y-4"><Skeleton className="h-10 w-2/3" /><Skeleton className="h-40" /><Skeleton className="h-64" /></div>;
  if (q.isError) return <div className="p-6 text-sm text-red-600">Couldn&rsquo;t load this shipment: {(q.error as Error).message}</div>;
  if (!q.data) return <div className="p-6 text-sm text-muted-foreground">This booking doesn&rsquo;t exist or you don&rsquo;t have access to it.</div>;
  const { row: r, events, payments, audit } = q.data;
  const closed = CLOSED.includes(r.status);
  const parcelClosed = ["delivered", "cancelled", "returned_to_sender"].includes(r.parcel_status);

  async function doc(kind: "receipt" | "receipt-print" | "label" | "label-print" | "note" | "regen") {
    setPdfBusy(kind);
    try {
      const receipt = await rpcOrThrow<Receipt>("admin_get_receipt", { p_booking: id, p_regenerate: kind === "regen" });
      const m = await import("@/lib/pdf");
      if (kind === "receipt" || kind === "regen") await m.downloadReceipt(receipt, company);
      else if (kind === "receipt-print") await m.printReceipt(receipt, company);
      else if (kind === "label") await m.downloadLabel(receipt, company);
      else if (kind === "label-print") await m.printLabel(receipt, company);
      else await m.downloadDeliveryNote(receipt, company, r.delivered_at);
      if (kind === "regen") { toast.success("Receipt regenerated from current records"); invalidate(); }
    } catch (e) { toast.error((e as Error).message); } finally { setPdfBusy(null); }
  }

  const docBtn = (kind: Parameters<typeof doc>[0], label: string, Icon: typeof Download) => (
    <button className={aSecondary} disabled={!!pdfBusy} onClick={() => doc(kind)}>{pdfBusy === kind ? <Spinner /> : <Icon className="h-4 w-4" />}{label}</button>
  );

  return (
    <>
      <SheetHeader className="p-6 pb-4 border-b border-border text-left">
        <div className="flex flex-wrap items-center gap-2"><BookingStatusBadge status={r.status} /><ParcelStatusBadge status={r.parcel_status} /><PaymentStatusBadge status={r.payment_status} /></div>
        <SheetTitle className="text-xl">{r.booking_reference}</SheetTitle>
        <SheetDescription className="font-mono">{r.tracking_number} · {r.origin} → {r.destination}</SheetDescription>
        {r.requires_custom_quote ? <div className="mt-2 flex items-center gap-2 rounded-lg bg-amber-50 text-amber-900 px-3 py-2 text-xs dark:bg-amber-950/40 dark:text-amber-100"><AlertTriangle className="h-4 w-4" /> Custom quotation needed — set a charge before confirming.</div> : null}
        {r.status_reason ? <p className="text-xs text-muted-foreground mt-1">Reason: {r.status_reason}</p> : null}

        <div className="mt-3 flex flex-wrap gap-2">
          {perms.canReview && r.status === "pending_review" ? <>
            <button className={aPrimary} disabled={r.requires_custom_quote} onClick={() => setDialog("confirm")}><CheckCircle2 className="h-4 w-4" />Approve</button>
            <button className={aSecondary} onClick={() => setDialog("reject")}><XCircle className="h-4 w-4" />Reject</button>
          </> : null}
          {!parcelClosed && r.status !== "pending_review" && !closed ? <button className={aPrimary} onClick={() => setDialog("status")}><MapPinned className="h-4 w-4" />Update status</button> : null}
          {perms.isAdmin && parcelClosed && r.status !== "cancelled" && r.status !== "rejected" ? <button className={aSecondary} onClick={() => setDialog("status")}><MapPinned className="h-4 w-4" />Correct status</button> : null}
          {perms.isAdmin && r.requires_custom_quote && !closed ? <button className={aPrimary} onClick={() => setDialog("charge")}><BadgeDollarSign className="h-4 w-4" />Set charge</button> : null}
          {perms.canSeePayments && r.payment_status === "pending" && !r.requires_custom_quote && !closed ? <button className={aSecondary} onClick={() => setDialog("payment")}><Wallet className="h-4 w-4" />Record payment</button> : null}
          {perms.canReview && !closed ? <button className={aSecondary} onClick={() => setDialog("edit")}><PencilLine className="h-4 w-4" />Edit</button> : null}
          {!parcelClosed ? <button className={aSecondary} onClick={() => setDialog("parcel")}><Tag className="h-4 w-4" />Route & ETA</button> : null}
          {perms.canReview && !closed ? <button className={aDanger} onClick={() => setDialog("cancel")}><Ban className="h-4 w-4" />Cancel</button> : null}
        </div>
      </SheetHeader>

      <Tabs defaultValue={initialTab} className="p-6 pt-4">
        <TabsList className="mb-4"><TabsTrigger value="details">Details</TabsTrigger><TabsTrigger value="tracking">Tracking ({events.length})</TabsTrigger>
          <TabsTrigger value="payments">Payments</TabsTrigger>{perms.isAdmin ? <TabsTrigger value="activity">Activity</TabsTrigger> : null}</TabsList>

        <TabsContent value="details" className="space-y-5">
          <div className="grid sm:grid-cols-2 gap-5">
            <section><h3 className="text-xs font-semibold uppercase tracking-wider text-orange mb-1">Sender</h3><dl>
              <DetailRow label="Name">{r.sender_name}</DetailRow><DetailRow label="Phone"><a href={`tel:${r.sender_phone}`} className="text-orange">{r.sender_phone}</a></DetailRow>
              <DetailRow label="Email">{r.sender_email}</DetailRow><DetailRow label="Pickup">{r.pickup_location}</DetailRow><DetailRow label="Branch">{r.origin_branch}</DetailRow></dl></section>
            <section><h3 className="text-xs font-semibold uppercase tracking-wider text-orange mb-1">Receiver</h3><dl>
              <DetailRow label="Name">{r.receiver_name}</DetailRow><DetailRow label="Phone"><a href={`tel:${r.receiver_phone}`} className="text-orange">{r.receiver_phone}</a></DetailRow>
              <DetailRow label="Email">{r.receiver_email}</DetailRow><DetailRow label="Destination">{r.destination}</DetailRow><DetailRow label="Branch">{r.destination_branch}</DetailRow>
              {r.delivery_address ? <DetailRow label="Address">{r.delivery_address}</DetailRow> : null}</dl></section>
            <section><h3 className="text-xs font-semibold uppercase tracking-wider text-orange mb-1">Parcel</h3><dl>
              <DetailRow label="Contents">{r.description}</DetailRow><DetailRow label="Weight">{formatKg(r.weight_kg)}</DetailRow>
              <DetailRow label="Declared value">{formatKES(r.declared_value)}</DetailRow><DetailRow label="Packages">{r.number_of_packages}</DetailRow>
              {r.special_instructions ? <DetailRow label="Handling">{r.special_instructions}</DetailRow> : null}</dl></section>
            <section><h3 className="text-xs font-semibold uppercase tracking-wider text-orange mb-1">Delivery</h3><dl>
              <DetailRow label="Route">{r.route_name ?? "Not assigned"}</DetailRow><DetailRow label="Estimated delivery">{r.estimated_delivery_at ? formatDateTime(r.estimated_delivery_at) : "Not set"}</DetailRow>
              <DetailRow label="Delivery attempts">{r.delivery_attempts}</DetailRow><DetailRow label="Delivered">{r.delivered_at ? formatDateTime(r.delivered_at) : "—"}</DetailRow>
              <DetailRow label="Charge">{r.requires_custom_quote ? "Awaiting quotation" : formatKES(r.delivery_charge)}</DetailRow>
              <DetailRow label="Payment method">{PAYMENT_METHOD_LABEL[r.payment_method]}</DetailRow><DetailRow label="Booked">{formatDateTime(r.created_at)}</DetailRow></dl></section>
          </div>
          <div className="rounded-xl border border-border p-4">
            <div className="text-sm font-semibold mb-3">Documents <span className="text-muted-foreground font-normal">· receipt {r.receipt_number}</span></div>
            <div className="flex flex-wrap gap-2">
              {docBtn("receipt", "Receipt PDF", Download)}{docBtn("receipt-print", "Print receipt", Printer)}
              {docBtn("label", "Parcel label", Tag)}{docBtn("label-print", "Print label", Printer)}
              {docBtn("note", "Delivery note", FileSignature)}
              {perms.isAdmin ? docBtn("regen", "Regenerate receipt", RefreshCw) : null}
            </div>
          </div>
        </TabsContent>

        <TabsContent value="tracking">
          {events.length ? <TrackingTimeline events={events.map((e: any) => ({ status: e.status, occurred_at: e.occurred_at, location: e.location,
            description: (e.is_public ? "" : "[Internal] ") + (e.description ?? ""), recorded_by: e.recorded_by_name }))} />
            : <p className="text-sm text-muted-foreground">No tracking events.</p>}
        </TabsContent>

        <TabsContent value="payments">
          {!payments.length ? <p className="text-sm text-muted-foreground">{r.requires_custom_quote ? "No payment yet — set the custom charge first." : "No payment records."}</p> : (
            <ul className="space-y-3">{payments.map((p: any) => (
              <li key={p.id} className="rounded-xl border border-border p-4 text-sm">
                <div className="flex items-center justify-between"><span className="font-semibold">{formatKES(p.amount)} · {PAYMENT_METHOD_LABEL[p.method as PaymentMethod]}</span><PaymentStatusBadge status={p.status} /></div>
                <dl className="mt-2"><DetailRow label="Provider">{p.provider}</DetailRow><DetailRow label="Transaction ref.">{p.provider_transaction_id}</DetailRow>
                  <DetailRow label="Paid at">{p.paid_at ? formatDateTime(p.paid_at) : "—"}</DetailRow>{p.failure_reason ? <DetailRow label="Note">{p.failure_reason}</DetailRow> : null}</dl>
              </li>))}</ul>
          )}
        </TabsContent>

        {perms.isAdmin ? <TabsContent value="activity">
          {!audit.length ? <p className="text-sm text-muted-foreground">No recorded activity.</p> : (
            <ul className="space-y-2">{(audit as any[]).map((a) => (
              <li key={a.id} className="flex items-start gap-2 text-sm"><History className="h-4 w-4 mt-0.5 text-muted-foreground" />
                <div><div className="font-medium">{a.action.replace(/_/g, " ")}</div><div className="text-xs text-muted-foreground">{formatDateTime(a.created_at)}{a.new_data?.status ? ` · ${String(a.new_data.status).replace(/_/g, " ")}` : ""}{a.new_data?.reason ? ` · ${a.new_data.reason}` : ""}</div></div></li>))}</ul>
          )}
        </TabsContent> : null}
      </Tabs>

      {dialog === "confirm" || dialog === "reject" || dialog === "cancel" ? <ReviewDialog open action={dialog} row={r} onClose={() => setDialog(null)} onDone={invalidate} /> : null}
      {dialog === "status" ? <StatusDialog row={r} onClose={() => setDialog(null)} onDone={invalidate} /> : null}
      {dialog === "edit" ? <EditDialog row={r} onClose={() => setDialog(null)} onDone={invalidate} /> : null}
      {dialog === "payment" ? <PaymentDialog row={r} onClose={() => setDialog(null)} onDone={invalidate} /> : null}
      {dialog === "charge" ? <ChargeDialog row={r} onClose={() => setDialog(null)} onDone={invalidate} /> : null}
      {dialog === "parcel" ? <ParcelDialog row={r} onClose={() => setDialog(null)} onDone={invalidate} /> : null}
    </>
  );
}

function useAction(onDone: () => void, onClose: () => void, success: string) {
  return useMutation({
    mutationFn: ({ fn, args }: { fn: string; args: Record<string, unknown> }) => rpcOrThrow(fn, args),
    onSuccess: () => { toast.success(success); onDone(); onClose(); },
    onError: (e) => toast.error((e as Error).message),
  });
}

function ReviewDialog({ open, action, row, onClose, onDone }: { open: boolean; action: "confirm" | "reject" | "cancel"; row: OverviewRow; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState("");
  const m = useAction(onDone, onClose, action === "confirm" ? "Booking approved" : action === "reject" ? "Booking rejected" : "Booking cancelled");
  useEffect(() => { if (open) setReason(""); }, [open]);
  const copy = {
    confirm: { title: "Approve this booking?", desc: `${row.booking_reference} will be confirmed and the customer's tracking will show "Booking Confirmed".`, label: "Approve" },
    reject: { title: "Reject this booking?", desc: "The customer's tracking will show it as cancelled. Any pending payment is cancelled.", label: "Reject booking" },
    cancel: { title: "Cancel this booking?", desc: "This can't be undone. Any pending payment is cancelled and tracking shows Cancelled.", label: "Cancel booking" },
  }[action];
  return (
    <ConfirmDialog open={open} onOpenChange={(o) => { if (!o) onClose(); }} title={copy.title} description={copy.desc} confirmLabel={copy.label}
      destructive={action !== "confirm"} busy={m.isPending}
      onConfirm={() => {
        if (action !== "confirm" && !reason.trim()) { toast.error("Enter a reason"); return; }
        m.mutate({ fn: "review_booking", args: { p_booking: row.id, p_action: action, p_reason: reason || null } });
      }}>
      {action !== "confirm" ? <AField label="Reason (required — recorded in the audit log)"><textarea className={aInput + " h-20 py-2"} value={reason} onChange={(e) => setReason(e.target.value)} /></AField> : null}
    </ConfirmDialog>
  );
}

function FormDialog({ title, children, onClose, onSubmit, busy, submitLabel }: { title: string; children: React.ReactNode; onClose: () => void; onSubmit: () => void; busy: boolean; submitLabel: string }) {
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
        <form onSubmit={(e) => { e.preventDefault(); onSubmit(); }} className="space-y-3">
          {children}
          <DialogFooter className="pt-2"><button type="button" className={aSecondary} onClick={onClose} disabled={busy}>Cancel</button>
            <button className={aPrimary} disabled={busy}>{busy ? <Spinner /> : null}{submitLabel}</button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function StatusDialog({ row, onClose, onDone }: { row: OverviewRow; onClose: () => void; onDone: () => void }) {
  const { perms } = useAdmin();
  const { data: branches = [] } = useBranches();
  const mine = perms.isAdmin ? branches : branches.filter((b) => perms.branchIds.includes(b.id));
  const [status, setStatus] = useState<ParcelStatus | "">("");
  const [branch, setBranch] = useState(mine.length === 1 ? mine[0].id : "");
  const [location, setLocation] = useState("");
  const [desc, setDesc] = useState("");
  const [eta, setEta] = useState("");
  const [isPublic, setPublic] = useState(true);
  const m = useAction(onDone, onClose, "Status updated — tracking history recorded");
  return (
    <FormDialog title={`Update status · ${row.tracking_number}`} onClose={onClose} busy={m.isPending} submitLabel="Save update"
      onSubmit={() => {
        if (!status) { toast.error("Choose a status"); return; }
        m.mutate({ fn: "update_parcel_status", args: { p_parcel: row.parcel_id, p_status: status, p_location: location || null, p_description: desc || null,
          p_branch: branch || null, p_estimated_delivery_at: eta ? new Date(`${eta}T17:00:00+03:00`).toISOString() : null, p_is_public: isPublic } });
      }}>
      <p className="text-xs text-muted-foreground">Current: {PARCEL_STATUS_LABEL[row.parcel_status]}. Every update is added to the tracking history; earlier entries are never changed.</p>
      <AField label="New status"><select className={aInput} value={status} onChange={(e) => setStatus(e.target.value as ParcelStatus)}>
        <option value="">Select…</option>{STATUS_CHOICES.map((s) => <option key={s} value={s}>{PARCEL_STATUS_LABEL[s]}</option>)}</select></AField>
      <AField label="Branch (where this happened)"><select className={aInput} value={branch} onChange={(e) => setBranch(e.target.value)}>
        <option value="">—</option>{mine.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></AField>
      <AField label="Location text (optional)" hint="Defaults to the branch name"><input className={aInput} value={location} onChange={(e) => setLocation(e.target.value)} placeholder="e.g. Mtito Andei" /></AField>
      <AField label="Note for the customer (optional)"><textarea className={aInput + " h-20 py-2"} value={desc} onChange={(e) => setDesc(e.target.value)} /></AField>
      <AField label="Estimated delivery date (optional)"><input type="date" className={aInput} value={eta} onChange={(e) => setEta(e.target.value)} /></AField>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={isPublic} onChange={(e) => setPublic(e.target.checked)} /> Show this update on public tracking</label>
    </FormDialog>
  );
}

function EditDialog({ row, onClose, onDone }: { row: OverviewRow; onClose: () => void; onDone: () => void }) {
  const { data: branches = [] } = useBranches();
  const fields = ["sender_name", "sender_phone", "sender_email", "pickup_location", "receiver_name", "receiver_phone", "receiver_email", "delivery_address"] as const;
  const [f, setF] = useState<Record<string, string>>(() => ({
    ...Object.fromEntries(fields.map((k) => [k, (row[k] as string | null) ?? ""])), origin_branch_id: row.origin_branch_id, destination_branch_id: row.destination_branch_id,
  }));
  const m = useAction(onDone, onClose, "Booking updated");
  const labels: Record<string, string> = { sender_name: "Sender name", sender_phone: "Sender phone", sender_email: "Sender email", pickup_location: "Pickup location",
    receiver_name: "Receiver name", receiver_phone: "Receiver phone", receiver_email: "Receiver email", delivery_address: "Delivery address" };
  return (
    <FormDialog title={`Edit ${row.booking_reference}`} onClose={onClose} busy={m.isPending} submitLabel="Save changes"
      onSubmit={() => {
        const patch: Record<string, string> = {};
        for (const [k, v] of Object.entries(f)) if (v !== (((row as any)[k] as string | null) ?? "")) patch[k] = v;
        if (!Object.keys(patch).length) { onClose(); return; }
        m.mutate({ fn: "admin_update_booking", args: { p_booking: row.id, p_patch: patch } });
      }}>
      <div className="grid sm:grid-cols-2 gap-3">
        {fields.map((k) => <AField key={k} label={labels[k]}><input className={aInput} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></AField>)}
        <AField label="Pickup branch" hint={row.status !== "pending_review" ? "Locked after approval" : undefined}><select className={aInput} disabled={row.status !== "pending_review"} value={f.origin_branch_id} onChange={(e) => setF({ ...f, origin_branch_id: e.target.value })}>
          {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></AField>
        <AField label="Delivery branch" hint={row.status !== "pending_review" ? "Locked after approval" : undefined}><select className={aInput} disabled={row.status !== "pending_review"} value={f.destination_branch_id} onChange={(e) => setF({ ...f, destination_branch_id: e.target.value })}>
          {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></AField>
      </div>
      <p className="text-xs text-muted-foreground">Prices and parcel weight/value can&rsquo;t be edited — cancel and rebook if those were wrong.</p>
    </FormDialog>
  );
}

function PaymentDialog({ row, onClose, onDone }: { row: OverviewRow; onClose: () => void; onDone: () => void }) {
  const [method, setMethod] = useState<PaymentMethod>(row.payment_method === "card" ? "cash" : row.payment_method);
  const [ref, setRef] = useState("");
  const m = useAction(onDone, onClose, "Payment recorded");
  return (
    <FormDialog title={`Record payment · ${formatKES(row.delivery_charge)}`} onClose={onClose} busy={m.isPending} submitLabel="Record as paid"
      onSubmit={() => {
        if (method !== "cash" && !ref.trim()) { toast.error("Enter the M-Pesa transaction code"); return; }
        m.mutate({ fn: "record_manual_payment", args: { p_booking: row.id, p_method: method, p_amount: row.delivery_charge, p_reference: ref || null } });
      }}>
      <p className="text-sm text-muted-foreground">Only record a payment you have actually received. The amount must equal the booking&rsquo;s delivery charge.</p>
      <AField label="Method"><select className={aInput} value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
        <option value="cash">Cash at branch</option><option value="mpesa">M-Pesa (paid to till/paybill)</option></select></AField>
      {method !== "cash" ? <AField label="M-Pesa transaction code"><input className={aInput} value={ref} onChange={(e) => setRef(e.target.value.toUpperCase())} placeholder="e.g. SLK8X2ABC1" /></AField> : null}
    </FormDialog>
  );
}

function ChargeDialog({ row, onClose, onDone }: { row: OverviewRow; onClose: () => void; onDone: () => void }) {
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const m = useAction(onDone, onClose, "Charge set — the customer can now pay");
  return (
    <FormDialog title="Set custom delivery charge" onClose={onClose} busy={m.isPending} submitLabel="Set charge"
      onSubmit={() => { const n = Number(amount); if (!(n > 0)) { toast.error("Enter an amount greater than 0"); return; }
        m.mutate({ fn: "set_custom_charge", args: { p_booking: row.id, p_amount: n, p_note: note || null } }); }}>
      <p className="text-sm text-muted-foreground">{formatKg(row.weight_kg)} · declared {formatKES(row.declared_value)} · {row.origin} → {row.destination}. Agree the price with the customer before setting it.</p>
      <AField label="Charge (KSh)"><input type="number" min="1" className={aInput} value={amount} onChange={(e) => setAmount(e.target.value)} /></AField>
      <AField label="Note (internal)"><input className={aInput} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Agreed by phone with sender" /></AField>
    </FormDialog>
  );
}

function ParcelDialog({ row, onClose, onDone }: { row: OverviewRow; onClose: () => void; onDone: () => void }) {
  const { data: routes = [] } = useRoutes();
  const [route, setRoute] = useState(row.route_id ?? "");
  const [eta, setEta] = useState(row.estimated_delivery_at ? row.estimated_delivery_at.slice(0, 10) : "");
  const [instr, setInstr] = useState(row.special_instructions ?? "");
  const m = useAction(onDone, onClose, "Parcel updated");
  return (
    <FormDialog title="Route & delivery estimate" onClose={onClose} busy={m.isPending} submitLabel="Save"
      onSubmit={() => m.mutate({ fn: "admin_update_parcel", args: { p_parcel: row.parcel_id, p_route: route || null,
        p_estimated_delivery_at: eta ? new Date(`${eta}T17:00:00+03:00`).toISOString() : null, p_clear_estimate: !eta, p_special_instructions: instr || null } })}>
      <AField label="Route"><select className={aInput} value={route} onChange={(e) => setRoute(e.target.value)}>
        <option value="">Not assigned</option>{routes.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></AField>
      <AField label="Estimated delivery date" hint="Shown to the customer on tracking. Leave blank if not yet known."><input type="date" className={aInput} value={eta} onChange={(e) => setEta(e.target.value)} /></AField>
      <AField label="Special handling"><input className={aInput} value={instr} onChange={(e) => setInstr(e.target.value)} /></AField>
    </FormDialog>
  );
}
