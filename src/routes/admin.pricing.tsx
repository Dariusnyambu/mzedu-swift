import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, PencilLine, Calculator, Info } from "lucide-react";
import { RequirePerm } from "@/components/admin/context";
import { AField, DataTable, PageHeader, aInput, aPrimary, aSecondary, type Column } from "@/components/admin/primitives";
import { EditDialog, nul, useSave } from "@/components/admin/crud";
import { supabase } from "@/lib/supabase";
import { rpcOrThrow } from "@/lib/admin/data";
import { useDestinations } from "@/lib/queries";
import { formatDateTime, formatKES, formatKg } from "@/lib/format";
import type { Quote } from "@/lib/types";
import { Pill, Spinner } from "@/components/site/ui";

export const Route = createFileRoute("/admin/pricing")({ component: () => <RequirePerm allow={(p) => p.isAdmin}><Pricing /></RequirePerm> });

type Rule = { id: string; name: string; description: string | null; max_weight_kg: number; max_declared_value: number; price: number; destination_id: string | null;
  route_id: string | null; priority: number; is_active: boolean; effective_from: string; effective_to: string | null; updated_at: string };
type Charge = { id: string; code: string; name: string; description: string | null; amount: number; is_active: boolean };

const toLocal = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() + 3 * 3600_000).toISOString().slice(0, 16) : "");
const fromLocal = (v: string) => (v ? new Date(`${v}:00+03:00`).toISOString() : null);

function ruleState(r: Rule) {
  const now = Date.now();
  if (!r.is_active) return ["Inactive", "neutral"] as const;
  if (new Date(r.effective_from).getTime() > now) return ["Scheduled", "warning"] as const;
  if (r.effective_to && new Date(r.effective_to).getTime() <= now) return ["Expired", "neutral"] as const;
  return ["In effect", "success"] as const;
}

function Pricing() {
  const { data: destinations = [] } = useDestinations();
  const routes = useQuery({ queryKey: ["admin", "routes-min"], queryFn: async () => (await supabase.from("routes").select("id,name").order("sort_order")).data ?? [] });
  const rules = useQuery({ queryKey: ["admin", "pricing_rules"], queryFn: async () => {
    const { data, error } = await supabase.from("pricing_rules").select("*").order("is_active", { ascending: false }).order("price"); if (error) throw error; return data as Rule[]; } });
  const charges = useQuery({ queryKey: ["admin", "special_charges"], queryFn: async () => {
    const { data, error } = await supabase.from("special_charges").select("*").order("name"); if (error) throw error; return data as Charge[]; } });
  const dn = (id: string | null) => (id ? destinations.find((d) => d.id === id)?.name ?? "?" : null);
  const rn = (id: string | null) => (id ? routes.data?.find((r) => r.id === id)?.name ?? "?" : null);

  const [editRule, setEditRule] = useState<Rule | "new" | null>(null);
  const [editCharge, setEditCharge] = useState<Charge | "new" | null>(null);
  const saveRule = useSave("pricing_rules", { onDone: () => setEditRule(null), success: "Pricing saved — applies immediately to the calculator and new bookings" });
  const saveCharge = useSave("special_charges", { onDone: () => setEditCharge(null), success: "Charge saved" });

  const ruleCols: Column<Rule>[] = [
    { key: "name", header: "Tier", cell: (r) => <div><div className="font-medium">{r.name}</div>{r.description ? <div className="text-xs text-muted-foreground">{r.description}</div> : null}</div> },
    { key: "cond", header: "Applies when", cell: (r) => <span>weight &lt; {formatKg(r.max_weight_kg)} <b>and</b> value &lt; {formatKES(r.max_declared_value)}</span> },
    { key: "scope", header: "Scope", cell: (r) => rn(r.route_id) ? `Route: ${rn(r.route_id)}` : dn(r.destination_id) ? `To ${dn(r.destination_id)}` : <span className="text-muted-foreground">All routes</span> },
    { key: "price", header: "Price", className: "text-right", cell: (r) => <b>{formatKES(r.price)}</b> },
    { key: "eff", header: "Effective", cell: (r) => <span className="text-xs">{formatDateTime(r.effective_from)}{r.effective_to ? ` → ${formatDateTime(r.effective_to)}` : " →"}</span> },
    { key: "state", header: "Status", cell: (r) => { const [l, t] = ruleState(r); return <Pill tone={t}>{l}</Pill>; } },
    { key: "act", header: "", cell: (r) => <div className="flex gap-1.5"><button className={aSecondary + " h-7 text-xs"} onClick={() => setEditRule(r)}><PencilLine className="h-3.5 w-3.5" />Edit</button>
      <button className={aSecondary + " h-7 text-xs"} onClick={() => saveRule.mutate({ id: r.id, values: { is_active: !r.is_active } })}>{r.is_active ? "Deactivate" : "Activate"}</button></div> },
  ];
  const chargeCols: Column<Charge>[] = [
    { key: "name", header: "Charge", cell: (c) => <div><div className="font-medium">{c.name} <span className="font-mono text-xs text-muted-foreground">{c.code}</span></div>{c.description ? <div className="text-xs text-muted-foreground">{c.description}</div> : null}</div> },
    { key: "amt", header: "Amount", className: "text-right", cell: (c) => formatKES(c.amount) },
    { key: "st", header: "Status", cell: (c) => c.is_active ? <Pill tone="success">Offered to customers</Pill> : <Pill>Off</Pill> },
    { key: "act", header: "", cell: (c) => <div className="flex gap-1.5"><button className={aSecondary + " h-7 text-xs"} onClick={() => setEditCharge(c)}><PencilLine className="h-3.5 w-3.5" />Edit</button>
      <button className={aSecondary + " h-7 text-xs"} onClick={() => saveCharge.mutate({ id: c.id, values: { is_active: !c.is_active } })}>{c.is_active ? "Turn off" : "Turn on"}</button></div> },
  ];

  return (
    <>
      <PageHeader title="Pricing" description="Delivery price tiers used by the cost calculator and booking system." actions={<button className={aPrimary} onClick={() => setEditRule("new")}><Plus className="h-4 w-4" />Add tier</button>} />
      <div className="rounded-xl border border-border bg-muted/40 p-4 mb-4 text-sm flex gap-2"><Info className="h-4 w-4 shrink-0 mt-0.5 text-orange" />
        <p>A tier applies only when the parcel&rsquo;s weight <b>and</b> declared value are both below its limits. Route- and destination-specific tiers take priority over general ones; otherwise the lowest matching price wins. Parcels matching no tier get a custom quotation — the system never invents a price.</p></div>
      <DataTable columns={ruleCols} rows={rules.data ?? []} loading={rules.isLoading} empty={{ title: "No pricing tiers", description: "Every parcel will need a custom quotation until you add one." }} />

      <div className="grid xl:grid-cols-2 gap-6 mt-8">
        <div>
          <div className="flex items-center justify-between mb-3"><h2 className="font-semibold">Special charges</h2><button className={aSecondary} onClick={() => setEditCharge("new")}><Plus className="h-4 w-4" />Add charge</button></div>
          <p className="text-xs text-muted-foreground mb-3">Optional add-ons (e.g. fragile handling). Charges that are on are offered as choices in the booking form — never added automatically.</p>
          <DataTable columns={chargeCols} rows={charges.data ?? []} loading={charges.isLoading} empty={{ title: "No special charges", description: "None are offered to customers." }} />
        </div>
        <PriceTester destinations={destinations} />
      </div>

      {editRule ? <RuleDialog rule={editRule === "new" ? null : editRule} destinations={destinations} routes={routes.data ?? []} busy={saveRule.isPending} onClose={() => setEditRule(null)}
        onSave={(values) => saveRule.mutate({ id: editRule === "new" ? undefined : editRule.id, values })} /> : null}
      {editCharge ? <ChargeDialog charge={editCharge === "new" ? null : editCharge} busy={saveCharge.isPending} onClose={() => setEditCharge(null)}
        onSave={(values) => saveCharge.mutate({ id: editCharge === "new" ? undefined : editCharge.id, values })} /> : null}
    </>
  );
}

function RuleDialog({ rule, destinations, routes, busy, onClose, onSave }: { rule: Rule | null; destinations: { id: string; name: string }[]; routes: { id: string; name: string }[];
  busy: boolean; onClose: () => void; onSave: (v: Record<string, unknown>) => void }) {
  const [f, setF] = useState({ name: rule?.name ?? "", description: rule?.description ?? "", max_weight_kg: rule?.max_weight_kg?.toString() ?? "", max_declared_value: rule?.max_declared_value?.toString() ?? "",
    price: rule?.price?.toString() ?? "", destination_id: rule?.destination_id ?? "", route_id: rule?.route_id ?? "", priority: rule?.priority?.toString() ?? "100",
    is_active: rule?.is_active ?? true, effective_from: toLocal(rule?.effective_from ?? new Date().toISOString()), effective_to: toLocal(rule?.effective_to ?? null) });
  const set = (k: keyof typeof f, v: string | boolean) => setF((x) => ({ ...x, [k]: v }));
  return (
    <EditDialog title={rule ? `Edit ${rule.name}` : "Add pricing tier"} open onClose={onClose} busy={busy} wide onSubmit={() => {
      const w = Number(f.max_weight_kg), v = Number(f.max_declared_value), p = Number(f.price);
      if (!f.name.trim() || !(w > 0) || !(v > 0) || !(p >= 0) || f.price === "") { toast.error("Enter a name, positive limits and a price"); return; }
      if (f.effective_to && f.effective_to <= f.effective_from) { toast.error("End date must be after the start date"); return; }
      onSave({ name: f.name.trim(), description: nul(f.description), max_weight_kg: w, max_declared_value: v, price: p, destination_id: f.destination_id || null,
        route_id: f.route_id || null, priority: Number(f.priority) || 100, is_active: f.is_active, effective_from: fromLocal(f.effective_from), effective_to: fromLocal(f.effective_to) });
    }}>
      <div className="grid sm:grid-cols-2 gap-3">
        <AField label="Tier name"><input className={aInput} value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="Tier 3" /></AField>
        <AField label="Price (KSh)"><input type="number" min="0" step="1" className={aInput} value={f.price} onChange={(e) => set("price", e.target.value)} /></AField>
        <AField label="Weight below (KG)" hint="Strictly less than"><input type="number" min="0.1" step="0.1" className={aInput} value={f.max_weight_kg} onChange={(e) => set("max_weight_kg", e.target.value)} /></AField>
        <AField label="Declared value below (KSh)" hint="Strictly less than"><input type="number" min="1" className={aInput} value={f.max_declared_value} onChange={(e) => set("max_declared_value", e.target.value)} /></AField>
        <AField label="Only for destination (optional)"><select className={aInput} value={f.destination_id} onChange={(e) => set("destination_id", e.target.value)}><option value="">All destinations</option>{destinations.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></AField>
        <AField label="Only for route (optional)"><select className={aInput} value={f.route_id} onChange={(e) => set("route_id", e.target.value)}><option value="">All routes</option>{routes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></AField>
        <AField label="Effective from (EAT)"><input type="datetime-local" className={aInput} value={f.effective_from} onChange={(e) => set("effective_from", e.target.value)} /></AField>
        <AField label="Effective until (optional)"><input type="datetime-local" className={aInput} value={f.effective_to} onChange={(e) => set("effective_to", e.target.value)} /></AField>
        <AField label="Priority" hint="Lower wins between equally-scoped tiers"><input type="number" className={aInput} value={f.priority} onChange={(e) => set("priority", e.target.value)} /></AField>
      </div>
      <AField label="Description (shown internally)"><input className={aInput} value={f.description} onChange={(e) => set("description", e.target.value)} /></AField>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.is_active} onChange={(e) => set("is_active", e.target.checked)} /> Active</label>
      <p className="text-xs text-muted-foreground">To schedule a price change, add a new tier with a future start date and set an end date on the old one. Changes are audit-logged.</p>
    </EditDialog>
  );
}

function ChargeDialog({ charge, busy, onClose, onSave }: { charge: Charge | null; busy: boolean; onClose: () => void; onSave: (v: Record<string, unknown>) => void }) {
  const [f, setF] = useState({ code: charge?.code ?? "", name: charge?.name ?? "", description: charge?.description ?? "", amount: charge?.amount?.toString() ?? "", is_active: charge?.is_active ?? false });
  return (
    <EditDialog title={charge ? `Edit ${charge.name}` : "Add special charge"} open onClose={onClose} busy={busy} onSubmit={() => {
      if (!/^[a-z0-9_]{2,30}$/.test(f.code) || !f.name.trim() || !(Number(f.amount) >= 0) || f.amount === "") { toast.error("Enter a code (a–z, 0–9, _), name and amount"); return; }
      onSave({ code: f.code, name: f.name.trim(), description: nul(f.description), amount: Number(f.amount), is_active: f.is_active });
    }}>
      <AField label="Code" hint="Lowercase, e.g. fragile"><input className={aInput} value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toLowerCase() })} disabled={!!charge} /></AField>
      <AField label="Name shown to customers"><input className={aInput} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Fragile handling" /></AField>
      <AField label="Description"><input className={aInput} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></AField>
      <AField label="Amount (KSh)"><input type="number" min="0" className={aInput} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></AField>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.checked })} /> Offer to customers</label>
    </EditDialog>
  );
}

function PriceTester({ destinations }: { destinations: { id: string; name: string }[] }) {
  const [f, setF] = useState({ o: "", d: "", w: "", v: "" });
  const [res, setRes] = useState<Quote | null>(null);
  const [busy, setBusy] = useState(false);
  async function run(e: React.FormEvent) {
    e.preventDefault(); if (!f.o || !f.d || f.w === "" || f.v === "") { toast.error("Fill in all four fields"); return; }
    setBusy(true);
    try { setRes(await rpcOrThrow<Quote>("calculate_quote", { p_origin: f.o, p_destination: f.d, p_weight: Number(f.w), p_value: Number(f.v) })); }
    catch (x) { toast.error((x as Error).message); } finally { setBusy(false); }
  }
  return (
    <form onSubmit={run} className="rounded-xl border border-border bg-card p-5 h-fit">
      <h2 className="font-semibold flex items-center gap-2"><Calculator className="h-4 w-4 text-orange" />Test pricing</h2>
      <p className="text-xs text-muted-foreground mb-3">Runs the same server calculation customers get, using the rules in effect now.</p>
      <div className="grid grid-cols-2 gap-2">
        <select aria-label="From" className={aInput} value={f.o} onChange={(e) => setF({ ...f, o: e.target.value })}><option value="">From…</option>{destinations.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
        <select aria-label="To" className={aInput} value={f.d} onChange={(e) => setF({ ...f, d: e.target.value })}><option value="">To…</option>{destinations.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
        <input aria-label="Weight" type="number" min="0" step="0.1" placeholder="Weight (KG)" className={aInput} value={f.w} onChange={(e) => setF({ ...f, w: e.target.value })} />
        <input aria-label="Value" type="number" min="0" placeholder="Value (KSh)" className={aInput} value={f.v} onChange={(e) => setF({ ...f, v: e.target.value })} />
      </div>
      <button className={aPrimary + " mt-3"} disabled={busy}>{busy ? <Spinner /> : null}Calculate</button>
      {res ? <div className="mt-4 rounded-lg bg-muted/60 p-3 text-sm" aria-live="polite">
        {!res.ok ? res.message : res.quotable ? <><b className="text-lg">{formatKES(res.total)}</b> · {res.tier?.name}{res.route ? ` · ${res.route.name}` : ""}</> : <>Custom quotation ({res.reason === "route_not_serviced" ? "no route serves both places" : "outside all tiers"})</>}
      </div> : null}
    </form>
  );
}
