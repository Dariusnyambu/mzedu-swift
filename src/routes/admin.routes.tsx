import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, PencilLine, ArrowRight, ArrowUp, ArrowDown, X, Trash2, Route as RouteIcon, BadgeDollarSign } from "lucide-react";
import { RequirePerm } from "@/components/admin/context";
import { AField, ConfirmDialog, EmptyState, PageHeader, aInput, aPrimary, aSecondary } from "@/components/admin/primitives";
import { EditDialog, friendly } from "@/components/admin/crud";
import { supabase } from "@/lib/supabase";
import { rpcOrThrow } from "@/lib/admin/data";
import { presetRange } from "@/lib/admin/dates";
import { useBranches, useDestinations } from "@/lib/queries";
import { formatKES } from "@/lib/format";
import { Pill, Skeleton } from "@/components/site/ui";

export const Route = createFileRoute("/admin/routes")({ component: () => <RequirePerm allow={(p) => p.isAdmin}><Routes /></RequirePerm> });

type R = { id: string; name: string; code: string; origin_destination_id: string; arrival_destination_id: string; origin_branch_id: string | null; arrival_branch_id: string | null;
  estimated_delivery_text: string | null; estimated_delivery_hours: number | null; schedule_text: string | null; status: "active" | "temporarily_unavailable" | "inactive";
  description: string | null; sort_order: number; route_stops: { destination_id: string; stop_order: number }[]; route_branches: { branch_id: string }[]; pricing_rules: { id: string }[] };
type Perf = Record<string, { bookings: number; delivered: number; in_transit: number; delayed: number; revenue: number | null }>;
const STATUS = { active: ["Active", "success"], temporarily_unavailable: ["Temporarily unavailable", "warning"], inactive: ["Inactive", "neutral"] } as const;

function Routes() {
  const qc = useQueryClient();
  const { data: destinations = [] } = useDestinations();
  const { data: branches = [] } = useBranches();
  const name = (id: string | null) => destinations.find((d) => d.id === id)?.name ?? "—";
  const routes = useQuery({ queryKey: ["admin", "routes"], queryFn: async () => {
    const { data, error } = await supabase.from("routes").select("*, route_stops(destination_id, stop_order), route_branches(branch_id), pricing_rules(id)").order("sort_order");
    if (error) throw error; return data as R[]; } });
  const range = presetRange("30d");
  const perf = useQuery({ queryKey: ["perf", "route"], queryFn: () => rpcOrThrow<Perf>("entity_performance", { p_kind: "route", p_from: range.from.toISOString(), p_to: range.to.toISOString() }) });
  const [edit, setEdit] = useState<R | "new" | null>(null);
  const [del, setDel] = useState<R | null>(null);
  const refresh = () => { qc.invalidateQueries({ queryKey: ["admin", "routes"] }); qc.invalidateQueries({ queryKey: ["routes"] }); };
  const remove = useMutation({
    mutationFn: async (r: R) => { const { error } = await supabase.from("routes").delete().eq("id", r.id); if (error) throw new Error(friendly(error.message, error.code)); },
    onSuccess: () => { toast.success("Route deleted"); setDel(null); refresh(); }, onError: (e) => { toast.error((e as Error).message); setDel(null); },
  });
  const quickStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: R["status"] }) => { const { error } = await supabase.from("routes").update({ status }).eq("id", id); if (error) throw new Error(friendly(error.message, error.code)); },
    onSuccess: () => { toast.success("Route status updated — the public site is updated"); refresh(); }, onError: (e) => toast.error((e as Error).message),
  });

  return (
    <>
      <PageHeader title="Routes" description="Delivery corridors. A trip is priced when both places are on the same active route." actions={<button className={aPrimary} onClick={() => setEdit("new")}><Plus className="h-4 w-4" />Add route</button>} />
      {routes.isLoading ? <Skeleton className="h-64" /> : !routes.data?.length ? <EmptyState icon={RouteIcon} title="No routes yet" description="Add a route so customers can get prices and book." /> : (
        <div className="space-y-3">{routes.data.map((r) => {
          const chain = [r.origin_destination_id, ...[...r.route_stops].sort((a, b) => a.stop_order - b.stop_order).map((s) => s.destination_id), r.arrival_destination_id];
          const p = perf.data?.[r.id];
          return (
            <div key={r.id} className="rounded-xl border border-border bg-card p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><div className="font-semibold">{r.name} <span className="font-mono text-xs text-muted-foreground">{r.code}</span></div>
                  <ol className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">{chain.map((id, i) => <li key={i} className="flex items-center gap-1.5"><span className="rounded-full bg-muted px-2 py-0.5 font-medium">{name(id)}</span>{i < chain.length - 1 ? <ArrowRight className="h-3 w-3 text-orange" /> : null}</li>)}</ol></div>
                <select aria-label={`Status of ${r.name}`} className={aInput + " w-auto"} value={r.status} onChange={(e) => quickStatus.mutate({ id: r.id, status: e.target.value as R["status"] })}>
                  {Object.entries(STATUS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
              </div>
              <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted-foreground">
                <span>Delivery estimate: <span className="text-foreground">{r.estimated_delivery_text ?? "Not set"}</span></span>
                <span>Schedule: <span className="text-foreground">{r.schedule_text ?? "Not set"}</span></span>
                <span>Branches: <span className="text-foreground">{r.route_branches.length}</span></span>
                <span>Route-specific prices: <span className="text-foreground">{r.pricing_rules.length}</span></span>
              </div>
              <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
                <span>30 days: <b>{p?.bookings ?? 0}</b> booked · <b>{p?.delivered ?? 0}</b> delivered · <b>{p?.in_transit ?? 0}</b> in transit · <b>{p?.delayed ?? 0}</b> delayed{p?.revenue != null ? <> · <b>{formatKES(p.revenue)}</b></> : null}</span>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <button className={aSecondary} onClick={() => setEdit(r)}><PencilLine className="h-4 w-4" />Edit</button>
                <Link to="/admin/pricing" className={aSecondary}><BadgeDollarSign className="h-4 w-4" />Pricing</Link>
                <button className={aSecondary} onClick={() => setDel(r)}><Trash2 className="h-4 w-4" />Delete</button>
                <Pill tone={STATUS[r.status][1]}>{STATUS[r.status][0]}</Pill>
              </div>
            </div>);
        })}</div>
      )}
      {edit ? <RouteDialog route={edit === "new" ? null : edit} destinations={destinations} branches={branches} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); refresh(); }} /> : null}
      <ConfirmDialog open={!!del} onOpenChange={(o) => { if (!o) setDel(null); }} title={`Delete ${del?.name}?`} confirmLabel="Delete route" destructive busy={remove.isPending}
        description="Routes that already have bookings can't be deleted — set them to Inactive instead. Deleting removes it from the website and pricing."
        onConfirm={() => del && remove.mutate(del)} />
    </>
  );
}

function RouteDialog({ route, destinations, branches, onClose, onSaved }: { route: R | null; destinations: { id: string; name: string }[]; branches: { id: string; name: string; destination_id: string }[]; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({
    name: route?.name ?? "", code: route?.code ?? "", origin_destination_id: route?.origin_destination_id ?? "", arrival_destination_id: route?.arrival_destination_id ?? "",
    origin_branch_id: route?.origin_branch_id ?? "", arrival_branch_id: route?.arrival_branch_id ?? "", estimated_delivery_text: route?.estimated_delivery_text ?? "",
    estimated_delivery_hours: route?.estimated_delivery_hours?.toString() ?? "", schedule_text: route?.schedule_text ?? "", status: route?.status ?? "active",
    description: route?.description ?? "", sort_order: route?.sort_order?.toString() ?? "0",
  });
  const [stops, setStops] = useState<string[]>(() => [...(route?.route_stops ?? [])].sort((a, b) => a.stop_order - b.stop_order).map((s) => s.destination_id));
  const [rb, setRb] = useState<string[]>(() => route?.route_branches.map((b) => b.branch_id) ?? []);
  const [addStop, setAddStop] = useState("");
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));
  const save = useMutation({
    mutationFn: () => rpcOrThrow("save_route", { p: { ...f, id: route?.id, stops, branches: rb } }),
    onSuccess: () => { toast.success("Route saved — the public site is updated"); onSaved(); }, onError: (e) => toast.error((e as Error).message),
  });
  const nm = (id: string) => destinations.find((d) => d.id === id)?.name ?? "?";
  const move = (i: number, d: -1 | 1) => setStops((s) => { const n = [...s]; [n[i], n[i + d]] = [n[i + d], n[i]]; return n; });
  return (
    <EditDialog title={route ? `Edit ${route.name}` : "Add route"} open onClose={onClose} busy={save.isPending} wide
      onSubmit={() => { if (!f.name || !f.code || !f.origin_destination_id || !f.arrival_destination_id) { toast.error("Name, code, start and end are required"); return; } save.mutate(); }}>
      <div className="grid sm:grid-cols-2 gap-3">
        <AField label="Route name"><input className={aInput} value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="Nairobi → Voi → Mombasa" /></AField>
        <AField label="Code"><input className={aInput} value={f.code} onChange={(e) => set("code", e.target.value.toUpperCase())} placeholder="R7" /></AField>
        <AField label="Departs from"><select className={aInput} value={f.origin_destination_id} onChange={(e) => set("origin_destination_id", e.target.value)}><option value="">Select…</option>{destinations.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></AField>
        <AField label="Arrives at"><select className={aInput} value={f.arrival_destination_id} onChange={(e) => set("arrival_destination_id", e.target.value)}><option value="">Select…</option>{destinations.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></AField>
        <AField label="Departure branch"><select className={aInput} value={f.origin_branch_id} onChange={(e) => set("origin_branch_id", e.target.value)}><option value="">—</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></AField>
        <AField label="Arrival branch"><select className={aInput} value={f.arrival_branch_id} onChange={(e) => set("arrival_branch_id", e.target.value)}><option value="">—</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></AField>
      </div>
      <AField label="Stops in between (in order)">
        <ol className="space-y-1.5">{stops.map((s, i) => (
          <li key={`${s}-${i}`} className="flex items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-sm"><span className="text-muted-foreground w-5">{i + 1}.</span><span className="flex-1">{nm(s)}</span>
            <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)} className="disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
            <button type="button" aria-label="Move down" disabled={i === stops.length - 1} onClick={() => move(i, 1)} className="disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
            <button type="button" aria-label="Remove stop" onClick={() => setStops(stops.filter((_, j) => j !== i))}><X className="h-4 w-4" /></button></li>))}</ol>
        <div className="flex gap-2 mt-2"><select className={aInput} value={addStop} onChange={(e) => setAddStop(e.target.value)}><option value="">Add a stop…</option>
          {destinations.filter((d) => !stops.includes(d.id) && d.id !== f.origin_destination_id && d.id !== f.arrival_destination_id).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
          <button type="button" className={aSecondary} disabled={!addStop} onClick={() => { setStops([...stops, addStop]); setAddStop(""); }}>Add</button></div>
      </AField>
      <div className="grid sm:grid-cols-2 gap-3">
        <AField label="Delivery estimate (shown to customers)" hint="Leave blank if not confirmed — nothing is shown or promised."><input className={aInput} value={f.estimated_delivery_text} onChange={(e) => set("estimated_delivery_text", e.target.value)} placeholder="e.g. 8–10 hrs" /></AField>
        <AField label="Estimate in hours (for reports)"><input type="number" min="1" className={aInput} value={f.estimated_delivery_hours} onChange={(e) => set("estimated_delivery_hours", e.target.value)} /></AField>
        <AField label="Schedule"><input className={aInput} value={f.schedule_text} onChange={(e) => set("schedule_text", e.target.value)} placeholder="e.g. Daily" /></AField>
        <AField label="Status"><select className={aInput} value={f.status} onChange={(e) => set("status", e.target.value)}>{Object.entries(STATUS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select></AField>
        <AField label="Display order"><input type="number" className={aInput} value={f.sort_order} onChange={(e) => set("sort_order", e.target.value)} /></AField>
      </div>
      <AField label="Description (optional)"><textarea className={aInput + " h-16 py-2"} value={f.description} onChange={(e) => set("description", e.target.value)} /></AField>
      <AField label="Branches serving this route">
        <div className="grid grid-cols-2 gap-1.5">{branches.map((b) => (
          <label key={b.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={rb.includes(b.id)} onChange={(e) => setRb(e.target.checked ? [...rb, b.id] : rb.filter((x) => x !== b.id))} />{b.name}</label>))}</div>
      </AField>
    </EditDialog>
  );
}
