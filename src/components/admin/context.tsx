import { createContext, useContext } from "react";
import { ShieldAlert } from "lucide-react";
import type { Access, Perms } from "@/lib/admin/auth";
import { EmptyState } from "./primitives";

export const AdminContext = createContext<{ access: Access; perms: Perms } | null>(null);
export function useAdmin() {
  const c = useContext(AdminContext);
  if (!c) throw new Error("useAdmin outside admin shell");
  return c;
}
/** Hides a page from roles that can't use it. RLS still protects the data itself. */
export function RequirePerm({ allow, children }: { allow: (p: Perms) => boolean; children: React.ReactNode }) {
  const { perms } = useAdmin();
  if (!allow(perms)) return <EmptyState icon={ShieldAlert} title="You don't have access to this section" description="Ask a Super Admin if you need access." />;
  return <>{children}</>;
}
