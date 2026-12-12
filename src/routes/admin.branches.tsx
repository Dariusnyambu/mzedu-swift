import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, MapPin, Phone, Clock, Users, Building2, PencilLine } from "lucide-react";
import { RequirePerm } from "@/components/admin/context";
import { AField, PageHeader, aInput, aPrimary, aSecondary, EmptyState } from "@/components/admin/primitives";
import { EditDialog, nul, num, useSave } from "@/components/admin/crud";
import { supabase } from "@/lib/supabase";
import { rpcOrThrow } from "@/lib/admin/data";
import { presetRange } from "@/lib/admin/dates";
import { useDestinations } from "@/lib/queries";
import { formatKES } from "@/lib/format";
import type { Branch } from "@/lib/types";
import { Pill, Skeleton } from "@/components/site/ui";

export const Route = createFileRoute("/admin/branches")({ component: () => <RequirePerm allow={(p) => p.isAdmin}><Branches /></RequirePerm> });

type Row = Branch & { is_active: boolean };
type Perf = Record<string, { bookings: number; delivered: number; in_transit: number; delayed: number; revenue: number | null }>;
const EMPTY = { name: "", code: "", destination_id: "", address: "", phone: "", email: "", operating_hours: "", map_url: "", latitude: "", longitude: "", is_head_office: false, is_active: true };

function Branches() {
  const { data: destinations = [] } = useDestinations();
  const branches = useQuery({ queryKey: ["admin", "branches"], queryFn: async () => {
    const { data, error } = await supabase.from("branches").select("*").order("is_active", { ascending: false }).order("name"); if (error) throw error; return data as Row[]; } });
  const range = presetRange("30d");
  const perf = useQuery({ queryKey: ["perf", "branch"], queryFn: () => rpcOrThrow<Perf>("entity_performance", { p_kind: "branch", p_from: range.from.toISOString(), p_to: range.to.toISOString() }) });
  const staff = useQuery({ queryKey: ["staff"], queryFn: () => rpcOrThrow<{ roles: { branch_id: string | null }[] }[]>("list_staff") });
  const staffCount = (id: string) => (staff.data ?? []).filter((s) => s.roles.some((r) => r.branch_id === id)).length;
  const [edit, setEdit] = useState<Row | "new" | null>(null);
  const [f, setF] = useState(EMPTY);
  const save = useSave("branches", { onDone: () => setEdit(null), success: "Branch saved — the public site is updated" });
  const open = (b: Row | "new") => {
    setEdit(b);
    setF(b === "new" ? EMPTY : { name: b.name, code: b.code, destination_id: b.destination_id, address: b.address ?? "", phone: b.phone ?? "", email: b.email ?? "",
      operating_hours: b.operating_hours ?? "", map_url: b.map_url ?? "", latitude: b.latitude?.toString() ?? "", longitude: b.longitude?.toString() ?? "", is_head_office: b.is_head_office, is_active: b.is_active });
  };
  const set = (k: keyof typeof EMPTY, v: string | boolean) => setF((x) => ({ ...x, [k]: v }));
  return (
    <>
      <PageHeader title="Branches" description="Branch details shown on the website, plus 30-day performance." actions={<button className={aPrimary} onClick={() => open("new")}><Plus className="h-4 w-4" />Add branch</button>} />
      {branches.isLoading ? <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-56" />)}</div>
        : !branches.data?.length ? <EmptyState icon={Building2} title="No branches yet" description="Add your first branch to start taking bookings." /> : (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
          {branches.data.map((b) => { const p = perf.data?.[b.id]; return (
            <div key={b.id} className={`rounded-xl border border-border bg-card p-5 ${b.is_active ? "" : "opacity-60"}`}>
              <div className="flex items-start justify-between gap-2">
                <div><div className="font-semibold">{b.name} <span className="text-xs font-mono text-muted-foreground">{b.code}</span></div>
                  <div className="text-xs text-muted-foreground">{destinations.find((d) => d.id === b.destination_id)?.name}</div></div>
                <div className="flex gap-1">{b.is_head_office ? <Pill tone="progress">Head office</Pill> : null}{b.is_active ? <Pill tone="success">Active</Pill> : <Pill>Inactive</Pill>}</div>
              </div>
              <ul className="mt-3 space-y-1 text-sm text-muted-foreground">
                <li className="flex gap-2"><MapPin className="h-4 w-4 shrink-0" />{b.address ?? <em>No address yet</em>}</li>
                <li className="flex gap-2"><Phone className="h-4 w-4 shrink-0" />{b.phone ?? "—"}</li>
                <li className="flex gap-2"><Clock className="h-4 w-4 shrink-0" />{b.operating_hours ?? <em>Hours not set</em>}</li>
                <li className="flex gap-2"><Users className="h-4 w-4 shrink-0" />{staffCount(b.id)} staff assigned</li>
              </ul>
              <div className="mt-4 grid grid-cols-4 gap-2 text-center rounded-lg bg-muted/50 p-2">
                {[["Booked", p?.bookings ?? 0], ["Transit", p?.in_transit ?? 0], ["Delivered", p?.delivered ?? 0], ["Delayed", p?.delayed ?? 0]].map(([l, v]) => (
                  <div key={l as string}><div className="font-semibold tabular-nums">{v}</div><div className="text-[10px] text-muted-foreground">{l}</div></div>))}
              </div>
              {p?.revenue != null ? <div className="mt-2 text-xs text-muted-foreground">30-day revenue: <span className="font-medium text-foreground">{formatKES(p.revenue)}</span></div> : null}
              <div className="mt-4 flex gap-2">
                <button className={aSecondary} onClick={() => open(b)}><PencilLine className="h-4 w-4" />Edit</button>
                <Link to="/admin/bookings" search={{ branch: b.id }} className={aSecondary}>Bookings</Link>
                <button className={aSecondary} onClick={() => save.mutate({ id: b.id, values: { is_active: !b.is_active } })}>{b.is_active ? "Deactivate" : "Activate"}</button>
              </div>
            </div>); })}
        </div>
      )}
      <EditDialog title={edit === "new" ? "Add branch" : "Edit branch"} open={!!edit} onClose={() => setEdit(null)} busy={save.isPending} wide
        onSubmit={() => {
          if (!f.name.trim() || !/^[A-Z0-9]{2,8}$/.test(f.code) || !f.destination_id) { toast.error("Name, a 2–8 character code (A–Z, 0–9) and town are required"); return; }
          save.mutate({ id: edit === "new" ? undefined : edit!.id, values: { name: f.name.trim(), code: f.code, destination_id: f.destination_id, address: nul(f.address), phone: nul(f.phone),
            email: nul(f.email), operating_hours: nul(f.operating_hours), map_url: nul(f.map_url), latitude: num(f.latitude), longitude: num(f.longitude), is_head_office: f.is_head_office, is_active: f.is_active } });
        }}>
        <div className="grid sm:grid-cols-2 gap-3">
          <AField label="Branch name"><input className={aInput} value={f.name} onChange={(e) => set("name", e.target.value)} /></AField>
          <AField label="Code" hint="2–8 letters/numbers, e.g. MSA"><input className={aInput} value={f.code} onChange={(e) => set("code", e.target.value.toUpperCase())} maxLength={8} /></AField>
          <AField label="Town"><select className={aInput} value={f.destination_id} onChange={(e) => set("destination_id", e.target.value)}><option value="">Select…</option>{destinations.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></AField>
          <AField label="Phone"><input className={aInput} value={f.phone} onChange={(e) => set("phone", e.target.value)} /></AField>
          <AField label="Physical address" className="sm:col-span-2"><input className={aInput} value={f.address} onChange={(e) => set("address", e.target.value)} /></AField>
          <AField label="Email"><input type="email" className={aInput} value={f.email} onChange={(e) => set("email", e.target.value)} /></AField>
          <AField label="Operating hours" hint="e.g. Mon–Sat 8am–6pm"><input className={aInput} value={f.operating_hours} onChange={(e) => set("operating_hours", e.target.value)} /></AField>
          <AField label="Google Maps link (optional)" className="sm:col-span-2"><input className={aInput} value={f.map_url} onChange={(e) => set("map_url", e.target.value)} /></AField>
          <AField label="Latitude (optional)"><input className={aInput} value={f.latitude} onChange={(e) => set("latitude", e.target.value)} /></AField>
          <AField label="Longitude (optional)"><input className={aInput} value={f.longitude} onChange={(e) => set("longitude", e.target.value)} /></AField>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.is_head_office} onChange={(e) => set("is_head_office", e.target.checked)} /> Head office</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.is_active} onChange={(e) => set("is_active", e.target.checked)} /> Active (shown on the website and in booking)</label>
      </EditDialog>
    </>
  );
}
