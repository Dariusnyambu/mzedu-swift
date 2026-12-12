// POST { email, full_name, role, branch_id? }  — invites a staff member.
// Runs with the service role, so it re-checks the caller's authority itself
// (mirroring the user_roles RLS policies) before doing anything.
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { admin, cors, json } from "../_shared/admin-client.ts";

const BRANCH_ROLES = ["branch_manager", "staff"];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ ok: false, message: "Method not allowed" }, 405);

  // Identify the caller from THEIR token (never trust a user id from the body).
  const caller = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, auth: { persistSession: false },
  });
  const { data: access } = await caller.rpc("my_access");
  if (!access?.is_active) return json({ ok: false, message: "Not signed in." }, 401);
  const roles: { role: string; branch_id: string | null }[] = access.roles ?? [];
  const isSuper = roles.some((r) => r.role === "super_admin");
  const isAdmin = isSuper || roles.some((r) => r.role === "admin");
  const managerBranches = roles.filter((r) => r.role === "branch_manager").map((r) => r.branch_id);

  const b = await req.json().catch(() => ({}));
  const email = String(b.email ?? "").trim().toLowerCase();
  const fullName = String(b.full_name ?? "").trim().slice(0, 120);
  const role = String(b.role ?? "");
  const branchId = b.branch_id ? String(b.branch_id) : null;
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ ok: false, message: "Enter a valid email." }, 422);
  if (!fullName) return json({ ok: false, message: "Enter the person's name." }, 422);
  if (BRANCH_ROLES.includes(role) !== !!branchId) return json({ ok: false, message: BRANCH_ROLES.includes(role) ? "Choose a branch for this role." : "This role isn't tied to a branch." }, 422);

  const allowed = isSuper ? ["super_admin", "admin", "branch_manager", "staff", "finance"]
    : isAdmin ? ["branch_manager", "staff", "finance"]
    : managerBranches.includes(branchId) ? ["staff"] : [];
  if (!allowed.includes(role)) return json({ ok: false, message: "You can't assign that role." }, 403);

  // Existing account? Reuse it; otherwise send an invite email.
  let userId: string | null = (await admin.from("profiles").select("id").eq("email", email).maybeSingle()).data?.id ?? null;
  let invited = false;
  if (!userId) {
    const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
      data: { full_name: fullName }, redirectTo: `${Deno.env.get("SITE_URL") ?? ""}/admin/login`,
    });
    if (error || !data.user) return json({ ok: false, message: error?.message ?? "Couldn't send the invite." }, 502);
    userId = data.user.id; invited = true;
    await admin.from("profiles").update({ full_name: fullName }).eq("id", userId);
  }
  const { error: roleErr } = await admin.from("user_roles").insert({ user_id: userId, role, branch_id: branchId, created_by: access.user_id });
  if (roleErr) return json({ ok: false, message: roleErr.code === "23505" ? "They already have that role." : roleErr.message }, 409);
  await admin.from("audit_logs").insert({ actor_id: access.user_id, action: invited ? "staff_invited" : "staff_role_added", entity_type: "user_roles", entity_id: userId, new_data: { email, role, branch_id: branchId } });
  return json({ ok: true, invited, message: invited ? `Invitation sent to ${email}.` : `${email} already has an account — role added.` });
});
