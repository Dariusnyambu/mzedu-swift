import { createFileRoute, Outlet, useChildMatches, useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo } from "react";
import { ShieldAlert } from "lucide-react";
import { useAccess, useSession, permissions } from "@/lib/admin/auth";
import { supabase, supabaseConfigured } from "@/lib/supabase";
import { AdminShell } from "@/components/admin/AdminShell";
import { AdminContext } from "@/components/admin/context";
import { Spinner } from "@/components/site/ui";

export const Route = createFileRoute("/admin")({
  head: () => ({ meta: [{ title: "Mzedu Swift Admin" }, { name: "robots", content: "noindex, nofollow" }] }),
  component: AdminRoot,
});

function FullScreen({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen flex items-center justify-center p-6 bg-muted/30">{children}</div>;
}

function AdminRoot() {
  const { pathname } = useLocation();
  const children = useChildMatches();
  if (pathname.replace(/\/$/, "") === "/admin/login") {
    // During sign-out the URL changes a frame before the old page unmounts; render nothing until
    // the login route itself has matched, so no dashboard page renders without its context.
    return children.some((m) => m.routeId === "/admin/login") ? <Outlet /> : null;
  }
  return <Guarded />;
}

function Guarded() {
  const session = useSession();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const access = useAccess(!!session);
  const perms = useMemo(() => permissions(access.data), [access.data]);

  useEffect(() => {
    if (session === null) navigate({ to: "/admin/login", search: { redirect: pathname }, replace: true });
  }, [session, navigate, pathname]);

  if (!supabaseConfigured) return <FullScreen><p className="text-sm text-muted-foreground">Supabase isn&rsquo;t configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.</p></FullScreen>;
  if (session === undefined || session === null || access.isLoading) return <FullScreen><Spinner className="h-6 w-6 text-orange" /></FullScreen>;
  if (access.isError || !access.data || !perms.isStaff) {
    return (
      <FullScreen>
        <div className="max-w-sm text-center rounded-2xl border border-border bg-card p-8">
          <ShieldAlert className="h-10 w-10 mx-auto text-orange" />
          <h1 className="mt-3 text-lg font-bold">No staff access</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {access.data && !access.data.is_active ? "This account has been deactivated." : "This account isn't assigned a staff role. Ask a Super Admin to grant access."}
          </p>
          <button className="mt-5 text-sm font-semibold text-orange" onClick={async () => { await supabase.auth.signOut(); navigate({ to: "/admin/login" }); }}>Sign out</button>
        </div>
      </FullScreen>
    );
  }
  return (
    <AdminContext.Provider value={{ access: access.data, perms }}>
      <AdminShell access={access.data} perms={perms}><Outlet /></AdminShell>
    </AdminContext.Provider>
  );
}
