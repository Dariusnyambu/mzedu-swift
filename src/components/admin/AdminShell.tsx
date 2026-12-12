import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  LayoutDashboard, CalendarCheck, Package, Users, Wallet, Building2, Route as RouteIcon, BadgeDollarSign,
  UserCog, Bell, Search, LogOut, ExternalLink, CheckCheck, ChevronsUpDown,
} from "lucide-react";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader,
  SidebarInset, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarRail, SidebarTrigger,
} from "@/components/ui/sidebar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { supabase } from "@/lib/supabase";
import { ROLE_LABEL, type Access, type Perms } from "@/lib/admin/auth";
import { formatDateTime } from "@/lib/format";
import logoMark from "@/assets/logo-mark.png";
import { aInput } from "./primitives";
import { cn } from "@/lib/utils";

type NavItem = { to: string; label: string; icon: typeof Package; show: (p: Perms) => boolean };
const NAV: { group: string; items: NavItem[] }[] = [
  { group: "Operations", items: [
    { to: "/admin", label: "Overview", icon: LayoutDashboard, show: (p) => p.isStaff },
    { to: "/admin/bookings", label: "Bookings", icon: CalendarCheck, show: (p) => p.isStaff },
    { to: "/admin/parcels", label: "Parcels", icon: Package, show: (p) => p.isStaff },
    { to: "/admin/customers", label: "Customers", icon: Users, show: (p) => p.canSeeCustomers },
    { to: "/admin/payments", label: "Payments", icon: Wallet, show: (p) => p.canSeePayments },
  ] },
  { group: "Network", items: [
    { to: "/admin/branches", label: "Branches", icon: Building2, show: (p) => p.isAdmin },
    { to: "/admin/routes", label: "Routes", icon: RouteIcon, show: (p) => p.isAdmin },
    { to: "/admin/pricing", label: "Pricing", icon: BadgeDollarSign, show: (p) => p.isAdmin },
  ] },
  { group: "Team", items: [
    { to: "/admin/staff", label: "Staff & roles", icon: UserCog, show: (p) => p.canManageStaff },
  ] },
];

export function AdminShell({ access, perms, children }: { access: Access; perms: Perms; children: React.ReactNode }) {
  const loc = useLocation();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const role = access.roles[0];
  const initials = (access.full_name || access.email || "?").split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();

  function go(e: React.FormEvent) {
    e.preventDefault();
    const s = q.trim();
    if (!s) return;
    navigate({ to: /^MZS/i.test(s) ? "/admin/parcels" : "/admin/bookings", search: { q: s } });
    setQ("");
  }

  return (
    <SidebarProvider>
      <Sidebar collapsible="icon">
        <SidebarHeader>
          <Link to="/admin" className="flex items-center gap-2 px-1 py-1.5">
            <img src={logoMark} alt="" className="h-8 w-8 shrink-0" />
            <div className="leading-tight group-data-[collapsible=icon]:hidden">
              <div className="font-bold text-sm">Mzedu <span className="text-orange">Swift</span></div>
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Operations</div>
            </div>
          </Link>
        </SidebarHeader>
        <SidebarContent>
          {NAV.map((g) => {
            const items = g.items.filter((i) => i.show(perms));
            if (!items.length) return null;
            return (
              <SidebarGroup key={g.group}>
                <SidebarGroupLabel>{g.group}</SidebarGroupLabel>
                <SidebarGroupContent>
                  <SidebarMenu>
                    {items.map((i) => {
                      const active = i.to === "/admin" ? loc.pathname === "/admin" || loc.pathname === "/admin/" : loc.pathname.startsWith(i.to);
                      return (
                        <SidebarMenuItem key={i.to}>
                          <SidebarMenuButton asChild isActive={active} tooltip={i.label}>
                            <Link to={i.to}><i.icon /><span>{i.label}</span></Link>
                          </SidebarMenuButton>
                        </SidebarMenuItem>
                      );
                    })}
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            );
          })}
        </SidebarContent>
        <SidebarFooter>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <SidebarMenuButton size="lg" className="data-[state=open]:bg-sidebar-accent" aria-label="Account menu">
                <div className="h-8 w-8 rounded-lg bg-gradient-brand text-white flex items-center justify-center text-xs font-bold shrink-0">{initials}</div>
                <div className="grid flex-1 text-left text-sm leading-tight min-w-0">
                  <span className="truncate font-semibold">{access.full_name || access.email}</span>
                  <span className="truncate text-xs text-muted-foreground">{role ? ROLE_LABEL[role.role] : ""}{role?.branch ? ` · ${role.branch}` : ""}</span>
                </div>
                <ChevronsUpDown className="ml-auto h-4 w-4" />
              </SidebarMenuButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="top" align="start" className="w-60">
              <DropdownMenuLabel className="font-normal">
                <div className="font-semibold">{access.full_name}</div>
                <div className="text-xs text-muted-foreground truncate">{access.email}</div>
                <div className="mt-1 flex flex-wrap gap-1">{access.roles.map((r, i) => <span key={i} className="text-[10px] rounded bg-muted px-1.5 py-0.5">{ROLE_LABEL[r.role]}{r.branch ? ` · ${r.branch}` : ""}</span>)}</div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild><a href="/" target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4" /> View website</a></DropdownMenuItem>
              <DropdownMenuItem onClick={async () => { await supabase.auth.signOut(); navigate({ to: "/admin/login" }); }}>
                <LogOut className="h-4 w-4" /> Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </SidebarFooter>
        <SidebarRail />
      </Sidebar>

      <SidebarInset className="min-w-0">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-background/90 backdrop-blur px-3 sm:px-5">
          <SidebarTrigger aria-label="Toggle sidebar" />
          <form onSubmit={go} className="relative flex-1 max-w-md">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tracking no., booking ref, name or phone…"
              aria-label="Global search" className={cn(aInput, "pl-8")} />
          </form>
          <div className="ml-auto"><NotificationsBell /></div>
        </header>
        <div className="p-4 sm:p-6 lg:p-8 max-w-[1600px] w-full mx-auto">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}

type Notice = { id: string; title: string; body: string; template: string; read_at: string | null; created_at: string; booking_id: string | null };

function NotificationsBell() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data = [] } = useQuery({
    queryKey: ["admin-notifications"], refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("notifications").select("id,title,body,template,read_at,created_at,booking_id")
        .eq("audience", "admin").order("created_at", { ascending: false }).limit(20);
      if (error) throw error;
      return data as Notice[];
    },
  });
  // True unread total (the list below only shows the latest 20).
  const { data: unreadTotal = 0 } = useQuery({
    queryKey: ["admin-notifications", "unread"], refetchInterval: 60_000,
    queryFn: async () => {
      const { count, error } = await supabase.from("notifications").select("id", { count: "exact", head: true }).eq("audience", "admin").is("read_at", null);
      if (error) throw error;
      return count ?? 0;
    },
  });
  const markRead = useMutation({
    mutationFn: async (ids: string[] | "all") => {
      const now = new Date().toISOString();
      const q = supabase.from("notifications").update({ read_at: now });
      const { error } = ids === "all" ? await q.eq("audience", "admin").is("read_at", null) : await q.in("id", ids);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-notifications"] }),
  });
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button className="relative h-9 w-9 rounded-lg hover:bg-muted flex items-center justify-center" aria-label={`Notifications${unreadTotal ? `, ${unreadTotal} unread` : ""}`}>
          <Bell className="h-5 w-5" />
          {unreadTotal ? <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] rounded-full bg-orange text-white text-[10px] font-bold flex items-center justify-center px-1">{unreadTotal > 99 ? "99+" : unreadTotal}</span> : null}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[22rem] p-0">
        <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
          <div className="font-semibold text-sm">Notifications</div>
          {unreadTotal ? <button className="text-xs text-orange inline-flex items-center gap-1" onClick={() => markRead.mutate("all")}><CheckCheck className="h-3.5 w-3.5" /> Mark all read</button> : null}
        </div>
        <div className="max-h-96 overflow-y-auto divide-y divide-border">
          {!data.length ? <div className="p-6 text-center text-sm text-muted-foreground">No notifications yet.</div> : data.map((n) => (
            <button key={n.id} className={cn("w-full text-left px-4 py-3 hover:bg-muted/50", !n.read_at && "bg-orange/5")}
              onClick={() => { if (!n.read_at) markRead.mutate([n.id]); if (n.booking_id) navigate({ to: "/admin/bookings", search: { id: n.booking_id } }); }}>
              <div className="flex items-start gap-2">
                {!n.read_at ? <span className="mt-1.5 h-2 w-2 rounded-full bg-orange shrink-0" /> : <span className="w-2 shrink-0" />}
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate">{n.title}</div>
                  {n.body ? <div className="text-xs text-muted-foreground line-clamp-2">{n.body}</div> : null}
                  <div className="text-[11px] text-muted-foreground mt-0.5">{formatDateTime(n.created_at)}</div>
                </div>
              </div>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
