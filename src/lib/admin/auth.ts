import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Session } from "@supabase/supabase-js";
import { supabase, supabaseConfigured } from "../supabase";

export type Role = "super_admin" | "admin" | "branch_manager" | "staff" | "finance";
export interface Access {
  user_id: string; full_name: string; email: string | null; is_active: boolean;
  roles: { role: Role; branch_id: string | null; branch: string | null }[];
}

export const ROLE_LABEL: Record<Role, string> = {
  super_admin: "Super Admin", admin: "Admin", branch_manager: "Branch Manager", staff: "Staff", finance: "Finance",
};

/** Auth session, kept in sync with Supabase Auth. `undefined` = still loading. */
export function useSession() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const qc = useQueryClient();
  useEffect(() => {
    if (!supabaseConfigured) { setSession(null); return; }
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => { setSession(s); qc.invalidateQueries({ queryKey: ["access"] }); });
    return () => sub.subscription.unsubscribe();
  }, [qc]);
  return session;
}

export function useAccess(enabled: boolean) {
  return useQuery({
    queryKey: ["access"], enabled, staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("my_access");
      if (error) throw error;
      return data as Access | null;
    },
  });
}

/** UI-level permission helpers. The database enforces the same rules independently. */
export function permissions(a?: Access | null) {
  const has = (...r: Role[]) => !!a?.is_active && a.roles.some((x) => r.includes(x.role));
  return {
    isStaff: !!a?.is_active && a.roles.length > 0,
    isSuper: has("super_admin"),
    isAdmin: has("super_admin", "admin"),
    isFinance: has("super_admin", "admin", "finance"),
    isManager: has("branch_manager"),
    canReview: has("super_admin", "admin", "branch_manager"),
    canSeeCustomers: has("super_admin", "admin", "finance", "branch_manager"),
    canSeePayments: has("super_admin", "admin", "finance", "branch_manager"),
    canManageStaff: has("super_admin", "admin", "branch_manager"),
    branchIds: a?.roles.filter((r) => r.branch_id).map((r) => r.branch_id!) ?? [],
    primaryRole: a?.roles[0]?.role,
  };
}
export type Perms = ReturnType<typeof permissions>;
