import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, UserPlus, X, Users, ShieldCheck } from "lucide-react";
import { RequirePerm, useAdmin } from "@/components/admin/context";
import { AField, ConfirmDialog, EmptyState, PageHeader, aInput, aPrimary, aSecondary } from "@/components/admin/primitives";
import { EditDialog } from "@/components/admin/crud";
import { ROLE_LABEL, type Role } from "@/lib/admin/auth";
import { supabase } from "@/lib/supabase";
import { rpcOrThrow } from "@/lib/admin/data";
import { useBranches } from "@/lib/queries";
import { Pill, Skeleton } from "@/components/site/ui";

export const Route = createFileRoute("/admin/staff")({ component: () => <RequirePerm allow={(p) => p.canManageStaff}><Staff /></RequirePerm> });

interface Member { id: string; full_name: string; email: string | null; phone: string | null; is_active: boolean; roles: { id: string; role: Role; branch_id: string | null; branch: string | null }[] }
const BRANCH_ROLES: Role[] = ["branch_manager", "staff"];
const DESC: Record<Role, string> = { super_admin: "Full system access", admin: "Daily operations, content, reports", branch_manager: "Runs one branch", staff: "Updates parcels at one branch", finance: "Payments and financial reports" };

function Staff() {
  const { perms, access } = useAdmin();
  const qc = useQueryClient();
  const { data: branches = [] } = useBranches();
  const staff = useQuery({ queryKey: ["staff"], queryFn: () => rpcOrThrow<Member[]>("list_staff") });
  const [invite, setInvite] = useState<{ member?: Member } | null>(null);
  const [removeRole, setRemoveRole] = useState<{ m: Member; r: Member["roles"][number] } | null>(null);
  const [toggle, setToggle] = useState<Member | null>(null);
  const refresh = () => { qc.invalidateQueries({ queryKey: ["staff"] }); qc.invalidateQueries({ queryKey: ["admin-staff"] }); };

  const myBranches = branches.filter((b) => perms.branchIds.includes(b.id));
  const roleOptions: Role[] = perms.isSuper ? ["super_admin", "admin", "branch_manager", "staff", "finance"] : perms.isAdmin ? ["branch_manager", "staff", "finance"] : ["staff"];
  const branchOptions = perms.isAdmin ? branches : myBranches;

  const del = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from("user_roles").delete().eq("id", id); if (error) throw new Error(error.message); },
    onSuccess: () => { toast.success("Role removed"); setRemoveRole(null); refresh(); }, onError: (e) => { toast.error((e as Error).message); setRemoveRole(null); },
  });
  const active = useMutation({
    mutationFn: async (m: Member) => { const { error } = await supabase.from("profiles").update({ is_active: !m.is_active }).eq("id", m.id); if (error) throw new Error(error.message); },
    onSuccess: (_d, m) => { toast.success(m.is_active ? "Account deactivated — access removed immediately" : "Account reactivated"); setToggle(null); refresh(); },
    onError: (e) => { toast.error((e as Error).message); setToggle(null); },
  });

  return (
    <>
      <PageHeader title="Staff & roles" description={perms.isAdmin ? "Everyone with access to this dashboard." : "Staff at your branch."}
        actions={<button className={aPrimary} onClick={() => setInvite({})}><UserPlus className="h-4 w-4" />Invite staff</button>} />
      <div className="grid sm:grid-cols-2 xl:grid-cols-5 gap-3 mb-6">
        {(Object.keys(DESC) as Role[]).map((r) => <div key={r} className="rounded-xl border border-border bg-card p-3"><div className="text-sm font-semibold flex items-center gap-1.5"><ShieldCheck className="h-4 w-4 text-orange" />{ROLE_LABEL[r]}</div><div className="text-xs text-muted-foreground mt-1">{DESC[r]}</div></div>)}
      </div>
      {staff.isLoading ? <Skeleton className="h-64" /> : !staff.data?.length ? <EmptyState icon={Users} title="No staff yet" /> : (
        <div className="rounded-xl border border-border bg-card divide-y divide-border">
          {staff.data.map((m) => (
            <div key={m.id} className="p-4 flex flex-wrap items-center gap-4 justify-between">
              <div className="min-w-0"><div className="font-medium">{m.full_name || "(no name)"} {m.id === access.user_id ? <Pill>You</Pill> : null} {!m.is_active ? <Pill tone="danger">Deactivated</Pill> : null}</div>
                <div className="text-sm text-muted-foreground truncate">{m.email}</div>
                <div className="mt-2 flex flex-wrap gap-1.5">{m.roles.map((r) => (
                  <span key={r.id} className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs font-medium">{ROLE_LABEL[r.role]}{r.branch ? ` · ${r.branch}` : ""}
                    <button aria-label={`Remove ${ROLE_LABEL[r.role]} role`} className="hover:text-red-600" onClick={() => setRemoveRole({ m, r })}><X className="h-3 w-3" /></button></span>))}</div></div>
              <div className="flex gap-2">
                <button className={aSecondary} onClick={() => setInvite({ member: m })}><Plus className="h-4 w-4" />Add role</button>
                {perms.isAdmin && m.id !== access.user_id ? <button className={aSecondary} onClick={() => setToggle(m)}>{m.is_active ? "Deactivate" : "Reactivate"}</button> : null}
              </div>
            </div>))}
        </div>
      )}
      {invite ? <InviteDialog member={invite.member} roles={roleOptions} branches={branchOptions} onClose={() => setInvite(null)} onDone={() => { setInvite(null); refresh(); }} /> : null}
      <ConfirmDialog open={!!removeRole} onOpenChange={(o) => { if (!o) setRemoveRole(null); }} title="Remove this role?" confirmLabel="Remove role" destructive busy={del.isPending}
        description={removeRole ? `${removeRole.m.full_name || removeRole.m.email} will lose ${ROLE_LABEL[removeRole.r.role]} access${removeRole.r.branch ? ` at ${removeRole.r.branch}` : ""}.` : ""}
        onConfirm={() => removeRole && del.mutate(removeRole.r.id)} />
      <ConfirmDialog open={!!toggle} onOpenChange={(o) => { if (!o) setToggle(null); }} title={toggle?.is_active ? "Deactivate this account?" : "Reactivate this account?"} confirmLabel={toggle?.is_active ? "Deactivate" : "Reactivate"}
        destructive={!!toggle?.is_active} busy={active.isPending} description={toggle?.is_active ? "They are signed out of all access immediately. Their history is kept." : "They regain the roles they had."}
        onConfirm={() => toggle && active.mutate(toggle)} />
    </>
  );
}

function InviteDialog({ member, roles, branches, onClose, onDone }: { member?: Member; roles: Role[]; branches: { id: string; name: string }[]; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ email: member?.email ?? "", full_name: member?.full_name ?? "", role: roles[roles.length > 1 ? 1 : 0], branch_id: branches.length === 1 ? branches[0].id : "" });
  const needsBranch = BRANCH_ROLES.includes(f.role);
  const send = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke("admin-invite-staff", { body: { ...f, branch_id: needsBranch ? f.branch_id : null } });
      if (error) { const body = await (error as { context?: Response }).context?.json?.().catch(() => null); throw new Error(body?.message ?? error.message); }
      if (!data?.ok) throw new Error(data?.message ?? "Couldn't add this person.");
      return data as { message: string };
    },
    onSuccess: (d) => { toast.success(d.message); onDone(); }, onError: (e) => toast.error((e as Error).message),
  });
  return (
    <EditDialog title={member ? `Add a role for ${member.full_name || member.email}` : "Invite staff member"} open onClose={onClose} busy={send.isPending}
      onSubmit={() => { if (!f.email || !f.full_name.trim()) { toast.error("Enter their name and email"); return; } if (needsBranch && !f.branch_id) { toast.error("Choose a branch"); return; } send.mutate(); }}>
      <AField label="Full name"><input className={aInput} value={f.full_name} disabled={!!member} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></AField>
      <AField label="Email" hint={member ? undefined : "They'll receive an email to set their password."}><input type="email" className={aInput} value={f.email} disabled={!!member} onChange={(e) => setF({ ...f, email: e.target.value })} /></AField>
      <AField label="Role"><select className={aInput} value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>{roles.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]} — {DESC[r]}</option>)}</select></AField>
      {needsBranch ? <AField label="Branch"><select className={aInput} value={f.branch_id} onChange={(e) => setF({ ...f, branch_id: e.target.value })}><option value="">Select…</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></AField> : null}
    </EditDialog>
  );
}
